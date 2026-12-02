# Environment & filesystem

Every environment variable, filesystem location and registry behavior in one page.

## Environment variables

| Variable | Set by | Default | Effect |
|---|---|---|---|
| `SHOTNODE_PROJECTS_ROOT` | you | `~/ShotNodeProjects` | Where projects live and where `registry.json` sits. Honored by CLI, MCP and desktop |
| `SHOTNODE_PYLIBS` | `tools/setup_text_tool.sh` | `~/.shotnode/pylibs` | Pillow install dir used by the text tool (`PYTHONPATH`) |
| `SHOTNODE_PYTHON` | you | `python3` | Interpreter for the text tool |
| `SHOTNODE_PYTHON_BIN` | you | `python3` | Interpreter used by `setup_text_tool.sh` itself |
| `SHOTNODE_DESKTOP_DATA` | you/QA | — | Relocates the desktop app's userData dir (test/isolation hook) |
| `SHOTNODE_ALLOW_DEBUG` | QA | — | `1` permits `--remote-debugging-*` on packaged desktop builds (dev builds and `--dev` don't need it) |
| `SHOTNODE_MCP_BIN` | you | `shotnode` | Binary the motion-graphics example drives |
| `MOTION_PROJECT` | you | `motionshoot_v1` | Project name for the motion-graphics example |

Nothing phones home: no telemetry, no network calls in shipped code.

## Projects root layout

```
~/ShotNodeProjects/
├── registry.json
├── <project-name>/
│   ├── project.json      # the timeline document — the only source of truth
│   ├── assets/           # media copied in via add-asset
│   ├── renders/          # MP4 outputs
│   └── frames/           # preview PNGs, preview/ filmstrips, .text-cache/
```

## The registry

`registry.json` maps every created project name to its absolute path:

```json
{ "version": 1, "projects": { "launch_teaser_v1": { "path": "/Users/you/ShotNodeProjects/launch_teaser_v1", "registeredAt": "…" } } }
```

Lookup order for a project reference (bare name like `demo`):

1. Explicit path — a `project.json` file or a directory containing one (`~` expands).
2. The registry.
3. `<projectsRoot>/<name>/project.json`.

Corrupt or missing registry degrades gracefully: it's rebuilt from empty, and direct paths
always work. Writes are atomic (temp file + rename), so concurrent CLI/MCP/desktop processes
don't tear the file.

## Project directory rules

- Create projects only through `init` / `shotnode_create_project` (they make the three
  subdirectories and register the project).
- Add media only through `add-asset` / `shotnode_add_asset` (copy + probe).
- `frames/` is disposable working space — safe to delete; it regenerates.
- `renders/` is engine-managed output; `--out` can redirect a render anywhere.

## Desktop-specific paths

| Path | Purpose |
|---|---|
| `<userData>/` (default `~/Library/Application Support/shotnode-studio`) | Theme settings; relocate with `SHOTNODE_DESKTOP_DATA` |
| `<temp>/shotnode-studio-capture/` | Isolated profile used by headless `--screenshot` captures |
| `~/.cache` (managed Chrome for Rendering) | Downloaded on first embedded-Studio render |

Desktop verification hooks and guards: [ShotNode Studio Desktop](../desktop/studio-app.md).

## Related pages

- Doctor checks the environment: [CLI reference](cli.md) · [Troubleshooting](../help.md)
- The document in `project.json`: [Project format v1](../PROJECT_FORMAT.md)
