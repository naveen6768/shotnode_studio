# ShotNode Studio FAQ

Short answers to the questions people ask most about ShotNode Studio.

## Cost and privacy

**Is ShotNode Studio free?** Yes — Apache-2.0 open source, no account, no per-render fees, no
commercial-use thresholds.

**Does anything leave my machine?** No. Rendering is local FFmpeg; the MCP server is stdio;
there is no telemetry. The only network dependency in the roadmap (the mobile catalog
integration) is a design document, not shipped code — see
[Catalog integration](CATALOG_INTEGRATION.md).

## Agents and surfaces

**Which agents can drive it?** Any MCP client: Claude Desktop, Codex, Cursor, Grok, ZCode, or
any client that speaks stdio MCP. Config snippets for each: [Agent setup](MCP_CLIENTS.md).

**Do I need the desktop app?** No. The CLI and MCP server are the product for agents and
automation; the desktop app is the human-facing shell over the same engine.

**Do the CLI, MCP server and desktop share code?** Yes — literally the same `src/*` modules.
Desktop mutations go through the MCP tool implementations, so the three surfaces cannot drift
apart.

**Do I need the skills?** No, but they make agents dramatically better at the job — they carry
the project contract, the work loop, the transition catalog and recovery playbooks.
[Agent skills](agents/skills.md).

## Rendering

**Is rendering deterministic?** Yes. Same project, same assets, same FFmpeg build → same
output. Inputs are seeked/trimmed explicitly, encoder presets are fixed, and `-bitexact` is
set. Details and the failure modes that can break it: [Deterministic rendering](guides/determinism.md).

**What codecs does it output?** H.264 video (`yuv420p`, `+faststart`) and AAC audio at 192
kbit/s. Quality presets: `draft` (CRF 30, ultrafast), `good` (CRF 20, medium), `delivery`
(CRF 16, slow). See [Render engine](reference/render-engine.md).

**Does ffmpeg need freetype/drawtext?** No — text is rasterized to transparent PNGs by a
Pillow-based tool and composited like any image overlay, so any FFmpeg build works, including
Homebrew 9.x which lacks freetype. See [Text tool](reference/text-tool.md).

**Why does render refuse even though the video "looks fine"?** Render only runs on projects
that pass the check gate with zero errors. Run `shotnode check --json` and fix every error —
the messages carry `Fix:` hints. [The check gate](reference/validation.md).

## Projects

**Where do projects live?** `~/ShotNodeProjects/<name>` by default; relocate with
`SHOTNODE_PROJECTS_ROOT`. Every project is registered in `registry.json` so a bare name
resolves from any directory. [Environment & filesystem](reference/environment.md).

**Can I hand-edit `project.json`?** You can, but don't while an agent or the desktop owns it —
every surface edits through the validated patch protocol, which refuses bad patches atomically.
A hand edit that breaks the schema will be caught by `check`. [Patch protocol](reference/patch-protocol.md).

**What is the mobile twin?** ShotNode (the mobile editor) shares the project world model: the
Studio patch protocol mirrors the mobile editor's timeline patch applier, so agent-authored
projects translate to the app. The catalog integration plan goes further —
[Catalog integration](CATALOG_INTEGRATION.md).

## Formats

**What media can I use?** Anything FFmpeg decodes for video/audio; PNG/JPEG (and anything
FFmpeg reads) for images; transparent PNGs are best for overlay images since they composite
with alpha. [Media and assets](guides/media.md).

**Vertical vs landscape?** Anything from 16×16 to 7680×7680 at 1–120 fps. Social vertical is
`--width 1080 --height 1920`. [Vertical video](guides/vertical-video.md).

## Licensing

**License?** Apache-2.0. The desktop shell embeds the Apache-2.0 HyperFrames stack (pinned
0.9.75) for composition projects; attribution lives in [NOTICE](../NOTICE).

## Related pages

- Start here: [What is ShotNode Studio?](introduction.md) · [Make your first video](quickstart.md)
- Stuck: [Troubleshooting](help.md)
