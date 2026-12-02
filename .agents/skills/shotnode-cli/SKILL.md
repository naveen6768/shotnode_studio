---
name: shotnode-cli
description: ShotNode Studio CLI — init, add-asset, apply patches, check, preview frames, render MP4s, doctor; read JSON output and recover from failures with the Fix: hints.
---

# ShotNode CLI

Run as `node <studio-checkout>/bin/shotnode.js <command>` (or `shotnode` after `npm link`).
Requires Node 22+, FFmpeg/ffprobe on PATH. Every command accepts `--json`; failures print
`✗ <what>` then `Fix: <how>` and exit non-zero (2 = validation, 1 = runtime).

## Commands by job

| Job | Commands |
|---|---|
| Start | `init <name> [--width W --height H --fps N] [--dir PATH]`, `add-asset <project> <file>` |
| Read | `inspect <project> --json`, `projects --json`, `check <project> --json` |
| Edit | `apply <project> <patch.json>` (JSON Patch array file, validated atomically) |
| Look | `preview <project> --at 1.0,3.8` → PNG paths in `frames/` |
| Ship | `render <project> [--quality draft\|good\|delivery] [--out FILE]` |
| Operate | `doctor --json`, `version`, `mcp` |

`check --json` returns `{ ok, errors[], warnings[], stats }`; `ok:false` blocks render. Stats
carry `durationSeconds`, `clipCount`, `assets`, `resolution`, `fps`.

## The loop

1. `doctor --json` once per session; fix `.ok:false` rows before anything else.
2. Write/edit the timeline (`apply` for batch JSON Patch edits, `apply` returns applied count).
3. `check --json` after every structural change; clear all errors.
4. `preview --at` scene midpoints + every text window; open the PNGs.
5. Human approves → `render --quality good`; compare `summary.durationSeconds` with the project
   math; report the absolute path.

## Editing via patches

Save a JSON Patch array to a file and `apply` it:

```json
[
  {"op":"add","path":"/tracks/0/clips/-","value":{"id":"c_outro","type":"video","src":"assets/outro.mp4","start":6.5,"duration":2.5}},
  {"op":"replace","path":"/tracks/1/clips/0/style/fontSize","value":96}
]
```

Refused patches print the validator's exact errors with the patch index — the project file is
never touched by a failed patch. Re-read `inspect --json`, recompute indices (zero-based), retry.

## Failure playbook

| Symptom | Fix |
|---|---|
| `project not found` | `projects --json`; pass a name or a path to `project.json` |
| `asset file not found` | `add-asset` the media first; clip `src` is project-relative |
| `visual clip starts at X but must start at Y` | contiguity: subtract the transitionOut duration when the previous clip has one |
| `unknown transition` | use the registry list; aliases `dissolve→fade`, `cut` = none |
| text missing in output but check passed | re-render — text PNGs cache under `frames/.text-cache/`; if stale, delete that dir |
| `Pillow is not installed` / textTool ✗ in doctor | `bash tools/setup_text_tool.sh` |
| ffmpeg exit ≠ 0 | the `Fix:` line carries the stderr tail; usually a bad src or an unsupported pixel path |
