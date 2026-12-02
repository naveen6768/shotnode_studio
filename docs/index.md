# ShotNode Studio documentation

Full documentation for ShotNode Studio — the agent-first video framework that turns a
described video into a declarative JSON project and renders it to a deterministic MP4.

> An agent-facing index of every page lives at [llms.txt](llms.txt), mirroring the
> convention the HyperFrames documentation popularized.

## Start here

| Page | What it covers |
|---|---|
| [What is ShotNode Studio?](introduction.md) | The product in one page: agent-built, editable, deterministic |
| [Make your first video](quickstart.md) | Three paths: CLI, your AI agent over MCP, the desktop app |
| [FAQ](faq.md) | Cost, agents, engines, determinism, mobile twin, licensing |

## Make a video (guides)

| Page | What it covers |
|---|---|
| [The work loop](guides/work-loop.md) | The production loop every path follows: propose → create → assets → clips → check → preview → approve → render |
| [Vertical video](guides/vertical-video.md) | 9:16 social videos: sizing, caption bands, platform chrome |
| [Recipes](guides/recipes.md) | Timeline skeletons: launch teaser, explainer, social loop |
| [Transitions in practice](guides/transitions.md) | Choosing from the 27-transition catalog; overlap math |
| [Text and captions](guides/text-and-captions.md) | Text overlays, the five presets, fonts, wrapping |
| [Audio](guides/audio.md) | Music beds, fades, video-source audio, the no-normalization mix |
| [Media and assets](guides/media.md) | add-asset, probing, project-relative paths, supported types |
| [Deterministic rendering](guides/determinism.md) | Why the same project always yields the same MP4 — and what can break it |

## Use it with your agent

| Page | What it covers |
|---|---|
| [Agent setup (Claude, Codex, Cursor, Grok, ZCode)](MCP_CLIENTS.md) | Register the MCP server in any MCP client, verify end to end |
| [ZCode setup](ZCODE_MCP_SETUP.md) | ZCode-specific registration walkthrough |
| [MCP server protocol](MCP.md) | stdio transport, JSON-RPC surface, version negotiation |
| [MCP tool reference](reference/mcp-tools.md) | All 12 `shotnode_*` tools with complete schemas |
| [Agent skills](agents/skills.md) | The four shipped skills, what each teaches, how to install |

## Desktop app

| Page | What it covers |
|---|---|
| [ShotNode Studio Desktop](desktop/studio-app.md) | The two-engine shell: home, legacy JSON editor, embedded Studio, settings, verification hooks |

## Developers

| Page | What it covers |
|---|---|
| [Architecture](developers/architecture.md) | Module map, the shared engine, the two desktop engines |
| [Project format v1](PROJECT_FORMAT.md) | The complete `project.json` schema — the single source of truth |
| [Patch protocol](reference/patch-protocol.md) | The RFC 6901 subset every edit flows through |
| [The check gate](reference/validation.md) | Every validation error and warning, with fixes |
| [Render engine](reference/render-engine.md) | How the FFmpeg graph is compiled; quality presets; the audio graph |
| [CLI reference](reference/cli.md) | Every command, flag, exit code, JSON shape |
| [Transitions catalog](reference/transitions.md) | The 27 transitions + aliases, durations, rules |
| [Text tool](reference/text-tool.md) | The Pillow rasterizer bridge and font resolution |
| [Environment & filesystem](reference/environment.md) | Every env var, the projects root, the registry |
| [Testing](developers/testing.md) | e2e, MCP smoke, cross-agent probes; verify-before-done |
| [Contributing](developers/contributing.md) | Edit protocol, skills sync rule, licensing |
| [Deployment runbook](DEPLOYMENT.md) | Taking the CLI + MCP + skills + desktop to the general public |
| [Catalog integration (design)](CATALOG_INTEGRATION.md) | Mobile catalog ⇄ Studio integration plan |

## Help

| Page | What it covers |
|---|---|
| [Troubleshooting](help.md) | Fix problems by symptom: install, check failures, render failures, text, desktop |
