# The work loop

Every ShotNode video — CLI, MCP or desktop — is produced by the same loop:
propose → create → assets → clips → **check** → preview → **approve** → render → verify.
Learn it once and every surface makes sense.

```
propose        plain-words storylines; the human picks one
create         shotnode init / shotnode_create_project — descriptive unique name
assets         add-asset / shotnode_add_asset — copy + probe, use the returned src
clips          add_clip / add_text / apply_patch — build the timeline
check          the validation gate; fix every error, zero tolerance
preview        frame PNGs at scene midpoints and every text window
approve        the human looks at the frames; passing checks never justifies rendering
render         MP4 with a fixed quality preset
verify         the returned summary must match the timeline math
```

## 1. Propose 2–3 storylines

Before touching files, offer the human two or three storylines in plain words: beats, text,
media, duration. Let them pick. This is the cheapest place to change the video.

## 2. Create the project

Name it after the deliverable — `launch_teaser_v1`, never `Untitled`, never blank. Pass
geometry now: `--width 1080 --height 1920` for vertical social. Naming and geometry rules:
[Project format v1](../PROJECT_FORMAT.md).

## 3. Add assets

`shotnode add-asset <project> <file>` copies the file into `assets/` and ffprobes it. Use the
returned project-relative `src` (`assets/intro.mp4`) in clips — never absolute paths. The
probe's `durationSeconds` tells you how long the clip can be. Details:
[Media and assets](media.md).

## 4. Build the timeline

- Append visual clips with `shotnode_add_clip` (or `shotnode add` via patch): omitting `start`
  auto-places the clip at the chain position, respecting the previous clip's transition overlap.
  Prefer this over hand-computing starts.
- Text with `shotnode_add_text` — centered with fades by default.
- Batch or surgical edits with `shotnode_apply_patch` (move, copy, replace a style field).

Every clip needs a stable unique `id`; references use ids, never positions. The one rule that
breaks most builds is visual-track contiguity — with a `transitionOut` of D seconds on clip A,
the next clip starts at `A.start + A.duration − D`. Full math: [Transitions in practice](transitions.md).

## 5. Check

```bash
shotnode check my_project --json
```

`ok: false` blocks render — there is no override, by design. Fix every error and re-check after
every structural change. Every error code with its fix: [The check gate](../reference/validation.md).

## 6. Preview — this is how you see the video

```bash
shotnode preview my_project --at 0.5,2.0,4.0
```

Pick scene midpoints plus the start of every text window. Read the PNGs: text placement,
contrast, transition midpoints. One deterministic frame per call is also available over MCP
(`shotnode_preview_frame`). The desktop editor renders a whole filmstrip in one pass.

## 7. Give the frames to the human and wait

Show the PNGs with the storyline summary. **Passing checks alone never justifies rendering** —
the approval gate is the product's safety contract, not ceremony.

## 8. Render

```bash
shotnode render my_project --quality good     # draft while iterating; delivery for the final file
```

## 9. Verify the summary

The render returns an ffprobe-verified summary. Confirm before claiming done:

- `summary.video.codec === "h264"`
- `summary.durationSeconds ≈ your timeline math` (if ffprobe disagrees with the project math,
  stop and fix the project — do not ship it)
- `summary.video.width/height` match the project resolution

Report the absolute output path.

## Common patterns

- **Iterating:** draft renders are fast; switch to `good` for review copies and `delivery` only
  for the final file. [Quality presets](../reference/render-engine.md).
- **Retimes and swaps:** patch, don't rebuild — `move` a clip, `replace` a src, re-check.
  [Patch protocol](../reference/patch-protocol.md).
- **Stale text:** text PNGs cache under `frames/.text-cache/`; if a text change does not appear,
  delete that directory and re-render. [Text tool](../reference/text-tool.md).

## Related pages

- Start here: [Make your first video](../quickstart.md)
- The catalog of named patterns: [Transitions](../reference/transitions.md) · [Recipes](recipes.md)
