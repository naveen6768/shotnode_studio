# CLI reference

The `shotnode` CLI — every command, flag, exit code and output shape. Run as `shotnode <command>`
(after `npm install -g github:naveen6768/shotnode_studio` / `npm link`) or `node <checkout>/bin/shotnode.js <command>`.

**Failure contract:** failures print `✗ <what>` and a `Fix: <how>` hint, and exit non-zero —
`2` = validation, `1` = runtime. Every command accepts `--json`.

```
USAGE: shotnode <command> [args]
```

## Commands

### `init <name> [--width N] [--height N] [--fps N] [--dir PATH]`

Create and register a project. Geometry defaults 1920×1080 @ 30fps; `--dir` places the project
outside the projects root (still registered). Name rules: letters, digits, dashes, underscores
only.

```bash
shotnode init launch_teaser_v1 --width 1080 --height 1920
```

```json
{ "project": "launch_teaser_v1", "dir": "...", "file": "...", "next": "add-asset media, then add clips or apply patches; always check before render" }
```

### `projects`

List registered projects (name ⇢ path + registration time). JSON shape:
`{ projectsRoot, count, projects: [{name, path, registeredAt}] }`.

### `inspect <project>`

Resolved timeline: computed stats, normalized tracks (with the contiguity-resolved starts),
assets, warnings, errors. Non-JSON output prints the stats block. Exit code 2 when the project
has errors — inspect doubles as a soft check. Great before writing patches.

### `check <project>`

The validation gate. JSON shape: the full validator result `{ ok, errors[], warnings[], stats,
normalized }`. Exit 0 on pass, **2 on errors**. Errors block render; warnings do not but must
be read. Every code: [The check gate](validation.md).

### `preview <project> --at 1.0,3.5`

Extract deterministic preview frame PNGs into `frames/` (comma-separated timeline seconds).
Refuses on check errors. JSON: `{ frames: [{at, file}] }`.

### `render <project> [--quality draft|good|delivery] [--out FILE]`

Render to MP4 (default `renders/<name>-<quality>.mp4`). Refuses on check errors. The JSON
result carries `{ output, quality, summary, warnings }` where `summary` is the ffprobe
verification. Presets: [Render engine](render-engine.md).

### `add-asset <project> <file>`

Copy media into `assets/` and probe it. JSON: `{ asset, absolutePath, probe }`. Use the
returned `asset` value as the clip `src`. [Media and assets](../guides/media.md).

### `apply <project> <patch.json>`

Apply a JSON Patch array from a file, validate, save atomically — an invalid patch changes
nothing on disk. JSON: `{ applied, stats, warnings }`. [Patch protocol](patch-protocol.md).

### `doctor`

Verify the environment: ffmpeg, ffprobe, default font, text tool (Pillow), projects root
writability. JSON: `{ ok, checks: [{name, ok, detail, fix?}] }`. Exit 1 when anything fails.

### `mcp`

Run the local MCP server on stdio. Protocol and tools: [MCP server](../MCP.md) ·
[MCP tool reference](mcp-tools.md).

### `version` / `help`

Print the version (also `--version`, `-v`) or the help text (also `--help`, `-h`). An unknown
command prints help and exits 1.

## Global behaviors

| Behavior | Detail |
|---|---|
| `--json` | Machine-readable output on every command |
| Exit codes | 0 ok · 1 runtime · 2 validation (also used by unknown commands) |
| `Fix:` hints | Every failure carries an actionable fix line |
| Project refs | A bare registered name, a path to a project dir, or a path to `project.json` |
| Output shapes | Stable keys — agents should parse JSON, not stdout prose |

## Agent loop (from the help text)

```
init → add assets → add clips / apply patches → check --json →
preview frames → (human approves) → render → verify the returned summary
```

## Related pages

- MCP equivalent of every command: [MCP tool reference](mcp-tools.md)
- Doctor checks and fixes: [Troubleshooting](../help.md)
