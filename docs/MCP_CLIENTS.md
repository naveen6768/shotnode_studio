# Using the ShotNode MCP server from any agent

The ShotNode MCP server is a plain **stdio** MCP server: `shotnode mcp` speaks
newline-delimited JSON-RPC 2.0, protocol `2025-06-18` (also negotiates `2024-11-05` /
`2025-03-26`). It exposes 12 `shotnode_*` tools and works with every MCP client — Claude
Desktop, Codex, Cursor, ZCode, Grok, or any other stdio-capable client. All work is local;
nothing is uploaded, no telemetry.

## 1. Prerequisites (once)

```bash
# Node 22+ and FFmpeg/ffprobe on PATH (check: ffmpeg -version)
npm install -g github:naveen6768/shotnode_studio
bash "$(dirname "$(command -v shotnode)")/../lib/node_modules/shotnode-studio/tools/setup_text_tool.sh" 2>/dev/null \
  || bash tools/setup_text_tool.sh          # one-time Pillow install for text overlays
shotnode doctor --json                      # gate on ".ok": true
```

`doctor` checks ffmpeg, ffprobe, fonts, the text tool and the projects root. If `textTool`
fails, run `tools/setup_text_tool.sh` from the package directory.

## 2. Register with your client

All clients use the same server definition — **command** `shotnode`, **args** `["mcp"]` —
only the config file differs.

> **Zero-install (after the public npm release):** every snippet below also works without a
> global install by using `"command": "npx", "args": ["-y", "shotnode-studio", "mcp"]`
> instead of `"command": "shotnode", "args": ["mcp"]`. First run fetches the package; later
> runs reuse the cache.

<details><summary><b>Claude Desktop</b> (macOS / Windows)</summary>

Edit `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`,
Windows: `%APPDATA%\Claude\claude_desktop_config.json`), then restart Claude Desktop:

```json
{
  "mcpServers": {
    "shotnode": {
      "command": "shotnode",
      "args": ["mcp"]
    }
  }
}
```

GUI-launched apps may not inherit your shell PATH. If the tools report `ffmpeg ... not found`,
add the env block:

```json
"env": { "PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" }
```

</details>

<details><summary><b>Codex CLI</b></summary>

Add to `~/.codex/config.toml`:

```toml
[mcp_servers.shotnode]
command = "shotnode"
args = ["mcp"]
```

</details>

<details><summary><b>Cursor</b></summary>

Add to `~/.cursor/mcp.json` (global) or `<project>/.cursor/mcp.json`, then reload:

```json
{
  "mcpServers": {
    "shotnode": { "command": "shotnode", "args": ["mcp"] }
  }
}
```

</details>

<details><summary><b>ZCode</b></summary>

Add to `~/.zcode/config.json` (or the project's `.zcode/settings.json`) — see
[ZCODE_MCP_SETUP.md](ZCODE_MCP_SETUP.md) for the full walkthrough:

```json
{
  "mcpServers": {
    "shotnode": { "command": "shotnode", "args": ["mcp"] }
  }
}
```

</details>

<details><summary><b>Any other MCP client (incl. Grok)</b></summary>

Any client that supports stdio MCP servers accepts the same definition:

- **command**: `shotnode` (or `node /absolute/path/to/shotnode_studio/bin/shotnode.js`)
- **args**: `["mcp"]`
- **env** (optional): `SHOTNODE_PROJECTS_ROOT`, `SHOTNODE_PYLIBS`, `SHOTNODE_PYTHON`, `PATH`

Set the config file location per your client's documentation. The server answers `initialize`,
`ping`, `tools/list` and `tools/call`; unknown methods return JSON-RPC errors per spec, so
strict and lenient clients both work.

</details>

### Running from a checkout instead of a global install

Replace the command/args pair with:

```json
"command": "node",
"args": ["/absolute/path/to/shotnode_studio/bin/shotnode.js", "mcp"]
```

## 3. Verify end to end

Ask your agent to do exactly this; it exercises all 12 tools without any custom media:

1. `shotnode_list_projects` — handshake works, registry reachable.
2. `shotnode_probe_media` on any local video file — ffprobe works.
3. `shotnode_create_project` `{"name":"agent_smoke_v1"}` — creates + registers.
4. `shotnode_add_text` `{"project":"agent_smoke_v1","text":"Hello from <agent>","start":0,"duration":2}`
   — text overlay with defaults.
5. `shotnode_check_project` — must return `ok: true`.
6. `shotnode_preview_frame` `{"project":"agent_smoke_v1","at":1}` — returns a PNG path; open it.
7. `shotnode_render_project` `{"project":"agent_smoke_v1","quality":"draft"}` — returns an
   ffprobe-verified summary; confirm `summary.video.codec === "h264"` and
   `summary.durationSeconds ≈ 2`.

Everything is possible without step 2; text rendering needs the Pillow setup from step 1.

## 4. The canonical tool loop

```
create_project → add_asset (use returned src) → add_clip / add_text / apply_patch
→ check_project (fix all errors) → preview_frame (human looks) → render_project → verify summary
```

- Refused `shotnode_apply_patch` calls return `isError: true` with the exact validator errors;
  the project is unchanged on disk. Re-read with `shotnode_get_project`, recompute zero-based
  indices, retry.
- Visual clips auto-place at the chain position when `start` is omitted (`shotnode_add_clip`).
- Full protocol details: [MCP.md](MCP.md). Project schema: [PROJECT_FORMAT.md](PROJECT_FORMAT.md).
