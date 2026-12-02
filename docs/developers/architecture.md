# Architecture

ShotNode Studio is a small, dependency-free engine (Node 22+ stdlib only) with three surfaces
on top. This page maps the modules and the two desktop engines.

## Module map

```
bin/shotnode.js        CLI entry
src/cli.js             command dispatcher — failure contract, --json, exit codes
src/project.js         project model: create/load/save, assets, registry listing
src/paths.js           filesystem layout + project registry (registry.json)
src/patch.js           RFC 6901 JSON Patch subset — the agent edit protocol
src/validate.js        the check gate (schema, contiguity, transitions, assets)
src/render.js          deterministic FFmpeg filtergraph compiler + previews + probe
src/text.js            text → PNG bridge (Pillow) with spec-keyed caching
src/fonts.js           font resolution (family map + platform candidates)
src/util.js            zero-dependency utilities (atomic JSON writes, run, FixableError)
src/mcp.js             local MCP server: 12 tools + shared TOOL_IMPLS
tools/text_to_png.py   the Pillow rasterizer
tools/setup_text_tool.sh  wheel-only Pillow bootstrap into ~/.shotnode/pylibs
```

**CLI + MCP stay stdlib-only** — zero npm runtime dependencies. The FFmpeg/ffprobe binaries are
the only external tools; Pillow (via the text tool) is the only optional one.

## One engine, three surfaces

The load-bearing design decision: **all mutations go through the same tool implementations**.

- The CLI dispatches to the same validators/patch applier/renderer the MCP server uses.
- `src/mcp.js` exports `TOOL_IMPLS`; the desktop main process **imports them directly**
  (`projects:check` → `TOOL_IMPLS.shotnode_check_project`, etc.), so desktop, agent and CLI
  edits are one document and one render — the surfaces cannot drift apart.

Every mutation path funnels through: `applyPatch` → `validate` → atomic save. Renders only run
on validated documents.

## The two desktop engines

```
electron/main.mjs        shell: guards, single instance, handover, IPC, theme, rebrand
electron/studioHost.mjs  owns the embedded Studio: foreground `hyperframes preview` child
                         (HYPERFRAMES_DESKTOP_PROJECT=1, ELECTRON_RUN_AS_NODE=1 spawn)
electron/preload.cjs     contextBridge — typed <domain>:<action> channels, refusal envelope
electron/theme.mjs       paper/night/system chrome + accents, persisted in userData
electron/rebrand.mjs     swaps visible branding of the embedded upstream stack to ShotNode
studio/shell/            home surface: start cards, project card grid, settings
studio/index.html        legacy editor: sidebar, timeline, filmstrip, inspector, render
```

- **Legacy JSON projects** (`format: shotnode-project`) open in `studio/index.html` — the same
  engine as the CLI/MCP, no duplication.
- **Composition projects** open in the embedded Studio — the Apache-2.0 upstream stack pinned
  at 0.9.75 (`@hyperframes/*` in `package.json`), the one user-approved runtime-dependency
  exception. Attribution: [NOTICE](../../NOTICE).

Shell patterns (bootstrap guards, single instance, `<domain>:<action>` bridge, refusal
envelope) follow the harvested desktop blueprint; details in
[ShotNode Studio Desktop](../desktop/studio-app.md).

## IPC surface

The preload bridge exposes typed channels, grouped by domain: `app:*` (version, info, theme,
doctor, quitToHome), `projects:*` (list/listAll/create/createComposition/open/delete),
`clips:*` (add/addText/delete/updateText), `assets:addDialog`, `preview:sequence`,
`render:start`, `shell:reveal/open`, `studio:open/close/status`. Errors cross the bridge as a
refusal envelope `{ ok: false, error: { message, fix? } }` instead of raw Chromium invoke
errors.

## The mobile twin

The patch protocol mirrors the ShotNode mobile editor's `EditorTimelinePatchApplier` — agents
describe edits as patch operations, and both products apply them with the same semantics. The
planned next step (shared catalog) is designed in
[Catalog integration](../CATALOG_INTEGRATION.md).

## Related pages

- How the renderer compiles: [Render engine](../reference/render-engine.md)
- Verify changes: [Testing](testing.md)
