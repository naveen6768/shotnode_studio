---
name: shotnode-mcp
description: Drive ShotNode Studio from ZCode, Claude, Cursor or any MCP client — the 12 shotnode_* tools, the create→asset→clip→check→preview→render tool loop, and recovery from refused patches.
---

# ShotNode MCP

The local MCP server runs with `shotnode mcp` (or `node <studio-checkout>/bin/shotnode.js mcp`;
stdio, newline-delimited JSON-RPC 2.0, protocol 2025-06-18 — also negotiates 2024-11-05 /
2025-03-26). Everything is local; no telemetry.
Client setup for any agent: `docs/MCP_CLIENTS.md`; ZCode: `docs/ZCODE_MCP_SETUP.md`.

## Tools

| Tool | Notes |
|---|---|
| `shotnode_create_project` | unique descriptive `name`; pass `width/height` for vertical |
| `shotnode_list_projects` | registry |
| `shotnode_get_project` | current `project.json` — always re-read after a refusal |
| `shotnode_add_asset` | copies into `assets/`, **returns the `src` to use in clips** + ffprobe info (duration, streams) |
| `shotnode_apply_patch` | RFC 6901 subset; atomically validated; refused patches change nothing |
| `shotnode_add_clip` | `trackKind` visual/overlay/audio; visual clips auto-place at the chain position when `start` is omitted |
| `shotnode_add_text` | centered text overlay with fades by default |
| `shotnode_check_project` | `{ok, errors, warnings, stats}` — zero errors before render |
| `shotnode_preview_frame` | one PNG per call at timeline second `at` |
| `shotnode_render_project` | `quality` draft/good/delivery; returns ffprobe-verified summary |
| `shotnode_inspect_project` | resolved timeline (computed starts/ends), stats, warnings |
| `shotnode_probe_media` | ffprobe any file without adding it |

## Tool loop

1. `shotnode_create_project` — name it after the deliverable (`launch_teaser_v1`).
2. `shotnode_add_asset` for every media file; use each response's `asset` as the clip `src`;
   the probe's `durationSeconds` tells you how long the clip can be.
3. Build the timeline with `shotnode_add_clip` / `shotnode_add_text`; use
   `shotnode_apply_patch` for batch/reposition edits (e.g. `move`, `copy`).
4. `shotnode_check_project`; fix errors; warnings are reported to the human.
5. `shotnode_preview_frame` at 2–4 key times; the response carries the PNG path — show it.
6. After human approval `shotnode_render_project`; check `summary.video.codec === "h264"`,
   `summary.durationSeconds ≈ timeline math`, then report the absolute `output` path.

## Recovery

- A refused `shotnode_apply_patch` returns `isError` with the exact validator errors; the
  project is unchanged. Re-read with `shotnode_get_project`, recompute zero-based indices, retry.
- `shotnode_add_clip` on the visual track without `start` auto-places after the last clip
  (respecting the previous clip's transitionOut overlap) — prefer it over hand-computing starts.
- Text invisible after a render → delete the project's `frames/.text-cache/` and re-render;
  if Pillow is missing, run `tools/setup_text_tool.sh`.
- Unknown tool → JSON-RPC error `-32602`; check spelling against `tools/list`.
