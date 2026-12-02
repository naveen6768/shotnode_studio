# Catalog integration — ShotNode mobile catalog ⇄ ShotNode Studio (CLI / MCP / Desktop)

Status: design (2026-11-21). Grounded in a code-level analysis of
`shotnode_backend` (catalog engine) and `neo_cut_studio` (mobile consumption + native
rendering). This is the integration plan for making the mobile catalog system a
first-class citizen of ShotNode Studio.

## 1. What already exists (verified)

### Backend (`shotnode_backend`, public, no auth for reads)
- One generic catalog engine: `catalog_items` + `catalog_item_versions`
  (`descriptor_json` per kind, `content_hash` = canonical-JSON sha256,
  `immutable_version`, per-kind `catalog_revision` stamp). ~30 kinds, including
  `sticker`, `text_bubble`, `effect`, `transition`, `filter`, `overlay`,
  `text_template`, `template`, `music`, `sfx`, `animation`.
- Public read endpoints (no auth): `GET /api/v1/catalog/<kind>`
  (`q`, `category_id`, `limit`, `cursor`; response `{items, next_cursor, has_more,
  catalog_revision, etag}`), `GET /api/v1/catalog/<kind>/categories`,
  `GET /api/v1/catalog/<kind>/{id}` (full descriptor). ETag/304 revalidation;
  `Cache-Control: public, max-age=60`.
- Media: plain static files at `{PUBLIC_API_BASE_URL}/static/<kind>/<path>`
  (immutable, content-addressed names). Sticker rows carry `media_url` +
  `media_sha256` + `media_type` (png|webp|gif); text-bubble details carry
  `pack_url` + `pack_sha256` (zip ≤ 4 MB containing `art.png` + `content.json`
  with `textRect`).

### Mobile (`neo_cut_studio`)
- Per-surface Kotlin `*RemoteCatalogSync` objects (no Retrofit): paged fetch +
  `If-None-Match`, AES-GCM page caches under `filesDir`, Room download ledger.
- **The native engine never fetches catalog data.** Kotlin resolves everything:
  - **Stickers** → download media (SHA-256 verified when provided) → generic
    `ADD_CLIP` on the sticker/overlay track with `overlayAssetPaths` → native
    `StickerLayer` blend (GIF/APNG animated decode supported).
  - **png_art text bubbles** → download pack zip, verify sha256, rasterize in
    Kotlin (`CaptionRasterizer`): stretch `art.png` so the pack's `textRect` lands
    on the padded text box, text color from alpha-weighted luminance, upload the
    RGBA raster to native; caption style carries `bubble_shape = "pack:<id>"`.
  - **Effects/transitions** → ids like `effect_blur_v1` / `effect_transition_*` /
    `ce_*` resolve through the **bundled** `EffectRegistry` (1,581 presets
    generated from `preset_data/`) to **shader programs bundled in the APK**
    (GLSL + LUTs via `ShaderProgramManifestEntry`). CMS rows only overlay
    metadata (title/thumb/categories). Catalog-only ids without a registered
    program are quarantined.
- Determinism contract on device: media sha256-verified, bytes never evicted,
  `catalog_revision` on every page, `content_hash` is identity (not integrity).

## 2. The integration thesis

Studio should consume **the same public catalog API with the same discipline as
mobile**, and resolve catalog items into the engine primitives Studio already has
(image overlays, text overlays, audio clips, xfade transitions) — exactly the way
mobile's Kotlin layer resolves items into primitives for its native engine.

Three layers:

1. **`src/catalog.js` — catalog client (mobile sync parity)**
   - Paged list/search/detail per kind against `SHOTNODE_API_BASE`
     (default `https://staging.shotnode.pro/api/v1`; catalog GETs are public —
     confirmed, no auth needed).
   - Page cache in `~/.shotnode/catalog/pages/<kind>/` with ETag revalidation and
     `catalog_revision` tracking; media store in
     `~/.shotnode/catalog/media/<kind>/<id>/<sha256>.<ext>`, sha256-verified where
     the descriptor provides it (`media_sha256`, `pack_sha256`), never evicted
     (mobile parity), JSONL download ledger.
2. **Resolution into engine primitives (per kind, with a parity map)**
   - `sticker` → overlay clip (image; gif → animated via ffmpeg input loop).
     **Full parity** — same raster path as mobile.
   - `text_bubble` → text overlay with **bubble-pack rendering**: port mobile's
     `PackBubbleRaster` to the Pillow text tool (stretch `art.png` so `textRect`
     lands on the text box, luminance-based text color, composite behind text) →
     single deterministic PNG overlay. **Full parity** — mobile also rasterizes
     client-side, so pixels can match.
   - `music` / `sfx` → audio clips (download + sha256). **Full parity.**
   - `transition` → map `engine_program_id` to the xfade set where an equivalent
     exists (`effect_transition_crossfade_v1`→`fade`, `dissolve`→`fade`,
     wipes/slides→`wipe*/slide*`); others flagged. **Partial parity**, explicit.
   - `effect` (GLSL shader programs) → subset map (`effect_blur_v1`→`gblur`,
     `effect_glitch_chromatic_v1`→`rgbashift`, `effect_zoom_*`→`zoompan`,
     flash→luma pulse); unsupported ids are **quarantined exactly like mobile**
     (KVE-D1) — `check` emits a parity warning, render still allowed only if the
     user accepts the substitution or removes the clip.
   - `filter`/`lut` → `lut3d` where the LUT payload is obtainable.
   - `text_template` / `template` → later phases (pack renderers).
3. **Project pinning (determinism)**
   - Clips reference catalog items as
     `"catalog": { "kind": "sticker", "id": "sticker_x", "version": 3,
       "contentHash": "…" }`.
   - `shotnode check` verifies each pinned item is satisfied by the local store
     (hash match) and writes/validates a `catalog.lock` file (resolved id →
     contentHash → media sha256) next to `project.json` — renders reproduce
     offline and are immune to catalog republishes, mirroring mobile's
     never-evicted bytes.

## 3. Surface plan

### CLI
```
shotnode catalog list <kind> [--q "…"] [--category id] [--json]
shotnode catalog search <kind> <query>          # server-side q search
shotnode catalog detail <kind> <id> --json      # full descriptor
shotnode catalog pull <kind> <id>               # download + verify media/pack
shotnode catalog map                            # studio-parity matrix (effect/transition kinds)
shotnode catalog verify <project>               # validate catalog.lock against store
```
`check` gains catalog validations: pinned item exists, hash matches store,
substituted effect ids emit `parity` warnings.

### MCP (agent-facing — the big win)
- `shotnode_catalog_search` {kind, query, category?} → items (id, title,
  thumbnail_url, meta) so an agent can *discover* the same stickers/bubbles/music
  a mobile user sees in the app.
- `shotnode_catalog_add` {project, kind, id, clipArgs?} → downloads, resolves,
  appends the correct clip type, validates, saves.
- `shotnode_catalog_map` {kind} → parity/substitution table for effects and
  transitions, so agents know what will look the same before they use it.
- Existing `shotnode_add_clip` accepts `catalog` references directly.

### Desktop
- New **Catalog tab** in the inspector: kind picker + search + category chips +
  thumbnail grid (thumbnails come from the API's `thumbnail_url`), one-click
  "Add to timeline" (mirrors the Assets flow), bubble/sticker previews rendered
  through the same resolver, parity badges on effect/transition items
  (full / approx / studio-substituted / mobile-only).
- `catalog.lock` surfaced in the Check tab when pins go stale.

## 4. Determinism & versioning rules

1. Media integrity = descriptor-provided sha256 (`media_sha256`, `pack_sha256`);
   `content_hash` only pins the descriptor identity (same rule as mobile).
2. A project pins `catalog_revision` per used kind at authoring time; `check`
   warns when upstream revision has moved and the pinned contentHash is no longer
   the published version (the render still uses the pinned local bytes).
3. Local stores never evict (mobile parity); garbage collection is manual
   (`shotnode catalog gc`).
4. Same SHA-256 + same engine inputs ⇒ same output: catalog clips are as
   deterministic as local assets.

## 5. Parity matrix (maintained in `src/catalog/parity.js`)

| kind | Studio support | Mechanism |
|---|---|---|
| sticker (png/webp) | full | overlay clip, sha256 media |
| sticker (gif) | full | animated overlay via ffmpeg loop |
| text_bubble (png_art pack) | full | Pillow port of mobile's bubble rasterizer |
| music / sfx | full | audio clip from media_url |
| transition (13 classic ids) | full/approx | xfade mapping table |
| transition (parametric geo/spin/mixfx) | none → Phase C | see endgame |
| effect (shader) | approx subset | per-program mapping table; rest quarantined |
| filter (LUT) | full where payload available | `lut3d` |
| text_template (packs) | Phase C | pack renderer port |
| template (project) | Phase C | import as starting project |

## 6. Phased delivery

- **Phase A (first):** catalog client + stickers + text bubbles + music/sfx.
  CLI commands, 3 MCP tools, desktop Catalog tab, `catalog.lock`, tests.
  *(Asset-like kinds — full parity, direct ports of proven mobile patterns.)*
- **Phase B:** transition/effect parity mapping + LUT filters + parity warnings
  in check.
- **Phase C:** text-template pack renderer; project-template import.
- **Phase D (endgame):** compile the mobile C++/GL effect programs for desktop
  (the `core/` shader stack is portable) so catalog effects/transitions render
  with true parity instead of substitutions — the resolver abstraction above
  means Phase D swaps the mechanism without changing the project format.

## 7. Risks

- Substituted GLSL effects look different from mobile → mitigated by explicit
  parity badges + quarantine, never silent substitution.
- Large media (sticker packs, music) on first pull → bounded by sha256 dedupe +
  per-project `catalog pull` (only what the project uses).
- Descriptor schema drift → page-cache dirs are versioned (mobile precedent) and
  `check` refuses unknown descriptor schema versions.
