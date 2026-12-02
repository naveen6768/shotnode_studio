# ShotNode MCP server

`shotnode mcp` (or `node bin/shotnode.js mcp`) runs a local Model Context Protocol server on
**stdio** with newline-delimited JSON-RPC 2.0. All media work is local; nothing is uploaded and
no telemetry exists. Per-tool schemas: [MCP tool reference](reference/mcp-tools.md);
registration for any client: [MCP_CLIENTS.md](MCP_CLIENTS.md).

## Protocol

- **Transport:** stdio, one JSON object per line; the startup banner goes to stderr, stdout
  stays pure JSON-RPC.
- **Version negotiation:** the server supports `2024-11-05`, `2025-03-26` and `2025-06-18` —
  it echoes a requested version it supports, otherwise responds with `2025-06-18` (spec
  behavior; no version given → `2025-06-18`).
- **`initialize`** → `{ protocolVersion, capabilities: { tools: { listChanged: false } },
  serverInfo: { name: "shotnode-mcp", version } }`.
- **`tools/list`** → the 12 tools below (JSON Schema per tool).
- **`tools/call`** → `{ content: [{ type: "text", text: "<JSON>" }] }`; failures set
  `isError: true` with a `✗ message` + `Fix: hint` text.
- Notifications (`notifications/initialized`, `notifications/cancelled`,
  `notifications/progress`) are accepted and never answered. `ping` answers `{}`.

### Error codes

| Situation | Behavior |
|---|---|
| Malformed JSON line | JSON-RPC error `-32700` |
| Unknown method (request) | `-32601 method not found` |
| Unknown tool name | `-32602 unknown tool` |
| Tool raises (bad args, refused patch, missing file…) | Normal `tools/call` **result** with `isError: true` — agents read the message + `Fix:` and recover |
| Duplicate `initialize` | Answered like the first (lenient) |

The server does not implement `resources`/`prompts` — capabilities declare tools only, so
strict clients won't ask for them.

## Tools

| Tool | Purpose |
|---|---|
| `shotnode_create_project` | create + register a project (`name`, `width`, `height`, `fps`, `dir?`) |
| `shotnode_list_projects` | registry listing |
| `shotnode_get_project` | read `project.json` + dir |
| `shotnode_add_asset` | copy a media file into `assets/`, returns the project-relative `src` + ffprobe summary |
| `shotnode_apply_patch` | JSON Patch (RFC 6901 subset) → validate → save atomically |
| `shotnode_add_clip` | append a clip (auto-places visual clips at the chain position) |
| `shotnode_add_text` | text overlay with sane defaults (centered, fades) |
| `shotnode_check_project` | the validation gate — errors block render |
| `shotnode_preview_frame` | one deterministic PNG at a timeline second |
| `shotnode_render_project` | MP4 (draft/good/delivery) + ffprobe summary |
| `shotnode_inspect_project` | resolved timeline, stats, warnings |
| `shotnode_probe_media` | ffprobe any file without adding it |

Complete argument tables, result shapes and per-tool notes:
[MCP tool reference](reference/mcp-tools.md).

## The agent loop over MCP

1. `shotnode_create_project` (unique descriptive name — never `Untitled`).
2. `shotnode_add_asset` per media file (use the returned `src` values).
3. Build the timeline: `shotnode_add_clip` / `shotnode_add_text` / `shotnode_apply_patch`.
4. `shotnode_check_project` — fix every error before continuing.
5. `shotnode_preview_frame` at 2–4 key times and show the PNGs to the human.
6. After approval: `shotnode_render_project`; verify `summary.durationSeconds` and `sizeBytes`.

Invalid patches return `isError` with the exact validator errors and leave the project
unchanged — read the current state with `shotnode_get_project` / `shotnode_inspect_project`,
recompute indices, and re-apply.

## Environment

- `SHOTNODE_PROJECTS_ROOT` — where projects live (default `~/ShotNodeProjects`).
- `SHOTNODE_PYLIBS` / `SHOTNODE_PYTHON` — Pillow install dir / interpreter for text rendering.
- Requires FFmpeg/ffprobe on PATH; run `shotnode doctor` to verify.
- Full list: [Environment & filesystem](reference/environment.md).
