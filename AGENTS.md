# ShotNode Studio — agent rules

ShotNode Studio is a Node 22+ project with FFmpeg as the only external tool. It is the
agent/desktop companion of the ShotNode mobile app (`../neo_cut_studio`).

- **CLI + MCP server stay stdlib-only** (`src/*.js`, zero npm runtime dependencies).
- **Desktop only**: the embedded Studio stack (`@hyperframes/*`, pinned 0.9.75) is the one
  user-approved runtime-dependency exception — it is the composition editor + render engine of
  the desktop shell. Do not add further runtime deps without explicit approval.
- FFmpeg/ffprobe must be on PATH. Text overlays need the Pillow wheel setup:
  `bash tools/setup_text_tool.sh` (installs into `~/.shotnode/pylibs`; do not use pip/venv —
  pip is broken on the current macOS via truststore, the wheel path is deliberate).
- Desktop app: `npm run app` (source), `npx electron . --screenshot out.png` for a headless UI
  capture (optional `--shot-view settings`, `--shot-chrome paper`, `--project <name>`,
  `--shot-legacy`), `npm run dist:dir` for the unpacked macOS .app. The Electron main process
  must keep reusing `src/*` and the MCP tool implementations — no duplicated engine logic in
  `electron/main.mjs`.
- Desktop shells two engines: legacy JSON projects open in the built-in editor
  (`studio/index.html`); `composition` projects open in the **embedded Studio** —
  `electron/studioHost.mjs` owns a foreground `hyperframes preview` child with
  `HYPERFRAMES_DESKTOP_PROJECT=1` (never `--background` from the shell; the CLI refuses it in
  host-app context by design). The studio UI is the Apache-2.0 upstream stack pinned in
  `package.json`; `electron/rebrand.mjs` swaps its visible branding to ShotNode, and upstream
  attribution stays in [NOTICE](NOTICE) — keep it intact, and never copy closed-app code into
  this repo.
- After changing `electron/*` or `studio/*`, re-capture a screenshot and **look at it** —
  layout regressions (flex/grid min-height chains) are visual.

## Verify before claiming done

- `bash test/e2e.sh` must pass (CLI end-to-end incl. render + ffprobe assertions).
- `node test/mcp_smoke.mjs` must pass (MCP handshake through `shotnode_render_project`).
- After changing `src/render.js` or `tools/text_to_png.py`, also rebuild the demo
  (`bash examples/demo/make_demo.sh`) and **look at extracted frames** — graph bugs are visual.

## Edit protocol (agents)

- Never hand-edit a registered `project.json` while an agent loop owns it; go through
  `shotnode apply` / `shotnode_add_clip` / `shotnode_apply_patch` so validation runs atomically.
- Every project gets a unique descriptive name (`<purpose>_v1`) — never `Untitled`, never blank.
- Always run `check` (or `shotnode_check_project`) before `render`; render refuses on errors.
- Preview frames are the review artifact: extract PNGs and let the human look before rendering.

## Skills

Canonical agent skills live in `.agents/skills/` (`shotnode`, `shotnode-cli`,
`shotnode-registry`, `shotnode-mcp`). Keep them in sync with CLI/MCP behavior in the same
change that changes behavior.

## Licensing

Apache-2.0. Keep the [LICENSE](LICENSE) and [NOTICE](NOTICE) intact when redistributing.
Ship ShotNode branding only — no third-party product names in user-facing text or docs.
