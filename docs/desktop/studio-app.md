# ShotNode Studio Desktop

ShotNode Studio Desktop is a two-engine Electron shell over the same engine the CLI and MCP
server run: a project **home**, a built-in **legacy JSON editor**, and the **embedded Studio**
for composition projects. Nothing is duplicated — desktop mutations go through the MCP tool
implementations in `src/mcp.js`.

```bash
npm run app                 # run from source
npx electron-builder --dir  # unpacked macOS .app into dist/ (npm run dist:dir)
```

## Home

The home screen lists every project under `~/ShotNodeProjects` as a card grid with kind chips
(`Studio composition` / `JSON engine`), meta (resolution · fps · age) and the generation prompt
(`topic`) for JSON-engine projects. Three start cards:

| Card | Creates | Opens in |
|---|---|---|
| **New composition** | HTML composition project | The embedded Studio editor |
| **New vertical** | 1080×1920 JSON project | The legacy editor |
| **Legacy JSON project** | 1920×1080 JSON project | The legacy editor |

Per-card actions: delete and reveal in Finder. Handover from other surfaces works too —
`open -b pro.shotnode.studio <project-dir>` opens a project (second-instance handover).

## Two engines, one document

**Legacy JSON projects** open in the built-in editor: project sidebar, three-lane timeline
(visual / overlay / audio), one-pass filmstrip preview, inspector (Clip / Check / Assets tabs),
Add-Text form, and **Render MP4 with live progress**. Every mutation goes through the same
validator and patch applier as the CLI and MCP — check status shows in the header.

**Composition projects** open in the **embedded Studio** — the Apache-2.0 upstream stack pinned
at 0.9.75 (see [NOTICE](../../NOTICE)). The app owns a foreground `hyperframes preview` child
process per open project (`electron/studioHost.mjs`, `HYPERFRAMES_DESKTOP_PROJECT=1`; the CLI
refuses `--background` in host-app context by design). First render downloads a managed Chrome
for Rendering into `~/.cache`.

`electron/rebrand.mjs` swaps the embedded stack's visible branding to ShotNode; upstream
attribution stays in NOTICE — keep it intact.

## Settings

- **Appearance** — chrome `paper` / `night` / `system` plus accent packs (green, sunset, ocean,
  mono).
- **Engine doctor** — the same checks as `shotnode doctor`: ffmpeg, ffprobe, text tool, render
  browser.
- **Agents** — the MCP/skills guide shown in-app (12 `shotnode_*` tools, same validator, same
  renderer).
- **About** — version, projects root, attribution.

## Verification hooks (CI/QA)

Headless UI capture without a display — the layout regression check agents rely on:

```bash
npx electron . --screenshot out.png                         # home
npx electron . --screenshot out.png --shot-view settings    # settings view
npx electron . --screenshot out.png --shot-legacy           # legacy editor
npx electron . --screenshot out.png --project demo          # open a project first
npx electron . --screenshot out.png --shot-chrome paper --shot-accent ocean
```

`--shot-delay <ms>` tunes the settle time (default 4500ms). Capture runs are exempt from the
single-instance lock and use an isolated profile, so they work beside a live app — **look at
the PNGs** after any `electron/*` or `studio/*` change; layout regressions are visual.

## Bootstrap guards

The app refuses to start in two mis-launch cases (both exit 3 with a clear message): launched
as Node (`ELECTRON_RUN_AS_NODE=1` — the embedded studio's own child sets that for its Node-mode
spawn), and remote debugging from a packaged build unless `SHOTNODE_ALLOW_DEBUG=1`. GUI
launches get `/opt/homebrew/bin` and `/usr/local/bin` prepended to PATH so ffmpeg/ffprobe and
python3 are reachable without a shell profile. Environment hooks:
[Environment & filesystem](../reference/environment.md).

## Related pages

- The engine underneath: [Architecture](../developers/architecture.md)
- The same loop in a terminal: [The work loop](../guides/work-loop.md)
