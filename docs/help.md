# Troubleshooting

Fix ShotNode problems by what you see. Start every session with `shotnode doctor --json` —
most environment problems show up there with a `Fix:` line.

## Environment and install

| Symptom | Cause | Fix |
|---|---|---|
| `doctor` shows ffmpeg/ffprobe ✗ | Not on PATH | Install FFmpeg; GUI-launched apps may need `env.PATH` in the MCP client config ([Agent setup](MCP_CLIENTS.md)) |
| `textTool: Pillow not importable` | Text tool not set up | `bash tools/setup_text_tool.sh`; then re-run `doctor` |
| `projectsRoot` ✗ | Can't create/write `~/ShotNodeProjects` | Fix permissions or point `SHOTNODE_PROJECTS_ROOT` elsewhere |
| `shotnode: command not found` | Not installed globally | `npm install -g github:naveen6768/shotnode_studio` (or `npm link` in a checkout), or `node <checkout>/bin/shotnode.js` |
| Desktop app exits instantly with "cannot run as Node" | Launcher set `ELECTRON_RUN_AS_NODE=1` | Start the app normally (`npm run app`); don't reuse a Node-mode env |
| Desktop won't open remote debugging | Guard on packaged builds | Dev only: `SHOTNODE_ALLOW_DEBUG=1` or run from source / `--dev` |

## MCP / agent

| Symptom | Cause | Fix |
|---|---|---|
| Tools don't appear | Server not registered / client not reloaded | Follow [Agent setup](MCP_CLIENTS.md); restart the client; verify with the handshake smoke test |
| `unknown tool` `-32602` | Typo or old server version | Check spelling against `tools/list`; reinstall/restart |
| ffmpeg "not found" inside agent runs | Client GUI env lacks PATH | Add the `env.PATH` block from [Agent setup](MCP_CLIENTS.md) |
| Refused patch loops | Stale indices after an edit | Re-read with `shotnode_get_project`, recompute zero-based indices, retry |
| Text tool fails in agent sessions | `PYTHONPATH`/interpreter env lost | Set `SHOTNODE_PYLIBS` (+ `SHOTNODE_PYTHON`) in the client's `env` block |

## Check failures (exit 2)

| Symptom | Fix |
|---|---|
| `visual clip starts at X but must start at Y to stay contiguous` | Subtract the transitionOut duration when the previous clip has one — or use `shotnode_add_clip` without `start` and let it auto-place ([Transitions](guides/transitions.md)) |
| `unknown transition "…"` | Use the [catalog](reference/transitions.md); aliases `dissolve`→`fade`, `cut` = none |
| `asset file not found: assets/…` | `add-asset` the media first; clip `src` is project-relative |
| `duplicate clip id "…"` | Ids are unique project-wide; regenerate the id |
| `patch would produce an invalid project (not saved)` | The on-disk project is unchanged — fix the errors listed, re-apply ([Patch protocol](reference/patch-protocol.md)) |
| warnings like `font_fallback` | Non-blocking, but read them: pass an absolute font path or drop `style.font` |

## Render and preview failures

| Symptom | Cause | Fix |
|---|---|---|
| `ffmpeg render failed (exit N)` + stderr tail | Usually a bad src or unsupported pixel path | Read the tail in the `Fix:` line; validate the asset plays with `shotnode_probe_media` |
| `ffmpeg reported success but the output file is missing` | Disk/permissions | Check free space and `renders/` permissions |
| Text missing in output but check passed | Stale text cache | Delete the project's `frames/.text-cache/` and re-render ([Text tool](reference/text-tool.md)) |
| Text renders with the wrong font | `font_fallback` warning you skipped | Absolute `.ttf/.otf/.ttc` path or a [known family](reference/text-tool.md) |
| Overlay image never appears | Window opens after the base chain ends | Engine freeze-pads automatically; verify `start+duration` ≤ timeline and `check` passes |
| Preview looks wrong but render is fine | Stale `frames/` PNGs | Previews regenerate per call; delete `frames/` if in doubt |

## Desktop

| Symptom | Fix |
|---|---|
| Headless screenshot writes nothing | Fixed: capture runs isolate their profile and skip the single-instance lock; make sure you're on the current code, and check the terminal output for `screenshot written:` |
| Layout looks broken after an edit | Re-capture all three views and look — that's the gate; usually a flex/grid min-height chain |
| Embedded Studio first render slow | It downloads a managed Chrome for Rendering into `~/.cache` once |

## Still stuck

Run `shotnode doctor --json` and include it; include `shotnode check <project> --json` for
project problems. The failure contract means every error already carries a `Fix:` line — the
fastest path is usually to trust it.

## Related pages

- The gate most failures come from: [The check gate](reference/validation.md)
- The environment doctor checks: [Environment & filesystem](reference/environment.md)
