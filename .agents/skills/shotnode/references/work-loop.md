# The ShotNode work loop (detailed)

0. **Doctor** — `shotnode doctor --json` once per session; gate on `.ok`. A missing `textTool`
   row means text overlays cannot render: run `tools/setup_text_tool.sh`.
1. **Propose** — 2–3 storylines in plain words: beats, on-screen text, media needs. Wait for
   the pick. Do not build assets the human has not approved.
2. **Create** — descriptive unique name (`<deliverable>_v1`). Vertical: `--width 1080
   --height 1920`.
3. **Assets** — `add-asset` everything the chosen storyline needs; record the returned `src`
   values and probe durations.
4. **Build** — clips via `add_clip`/`add_text`/patches. Visual chain first, then overlays,
   then audio. Stable ids that say what the clip is (`c_hook`, `c_product_beat_1`, `c_cta`).
5. **Check** — `check --json`; fix every error; re-run after each structural change. Zero
   errors is the gate; warnings are read and passed on to the human.
6. **Preview** — extract frames at scene midpoints and every text window; open the PNGs and
   verify: text placement and contrast, transition midpoints, watermark. This is the only way
   to see the video before it exists.
7. **Approve** — show the human the frames + storyline; wait. Passing checks alone never
   justifies rendering.
8. **Render** — `--quality good` while iterating; `delivery` for the final file. Verify the
   summary (`durationSeconds` vs the project math, `h264/aac`, resolution) and report the
   absolute output path.
9. **Revise** — change through patches only; re-enter the loop at step 5. Never hand-edit a
   project that an agent loop owns.

## Failure discipline

- A refused patch is information, not a failure to retry blindly: read the validator errors,
  re-read the document, recompute, re-apply.
- If a render's duration disagrees with the project math by more than ~0.2 s, stop: something
  is wrong in the timeline (usually contiguity) — do not ship it.
- If text looks stale or wrong after a text-tool change, delete `frames/.text-cache/` in the
  project and re-render.
