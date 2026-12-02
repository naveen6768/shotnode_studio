# Registering the ShotNode MCP server in ZCode

The MCP server is the same for every MCP client: `shotnode mcp` on stdio. For other clients
(Claude Desktop, Codex, Cursor, any stdio client) see [MCP_CLIENTS.md](MCP_CLIENTS.md).

## Server command

```bash
shotnode mcp                        # after npm link / npm install -g github:naveen6768/shotnode_studio
node <studio-checkout>/bin/shotnode.js mcp   # from a checkout
```

## ZCode configuration

Add to `~/.zcode/config.json` (user-wide) or the project's `.zcode/settings.json`:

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

If you run from a checkout instead of a global install, expand to:

```json
{
  "mcpServers": {
    "shotnode": {
      "command": "node",
      "args": ["/absolute/path/to/shotnode_studio/bin/shotnode.js", "mcp"]
    }
  }
}
```

Restart ZCode (or its MCP reload command) after editing. Verify with the MCP diagnostics skill
(`zcode-guide:diagnosing-mcp`) or by asking the agent to call `shotnode_list_projects`.

## Environment (optional)

```json
"env": {
  "SHOTNODE_PROJECTS_ROOT": "/absolute/path/to/projects",
  "SHOTNODE_PYLIBS": "/absolute/path/to/.shotnode/pylibs"
}
```

- `SHOTNODE_PROJECTS_ROOT` — where projects live (default `~/ShotNodeProjects`).
- `SHOTNODE_PYLIBS` / `SHOTNODE_PYTHON` — Pillow install dir / interpreter for text overlays.

## One-time text tool setup

```bash
bash <studio-checkout>/tools/setup_text_tool.sh
```

(Installs Pillow wheel-only into `~/.shotnode/pylibs`; verify with `shotnode doctor --json`.)

## Smoke-verify by hand (no client needed)

```bash
printf '%s\n%s\n%s\n' \
 '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}' \
 '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
 '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
 | node bin/shotnode.js mcp | tail -1 | python3 -c 'import json,sys; d=json.load(sys.stdin); print(len(d["result"]["tools"]), "tools")'
# → 12 tools
```
