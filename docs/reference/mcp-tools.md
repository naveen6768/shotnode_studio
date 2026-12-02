# MCP tool reference

The complete reference for the 12 `shotnode_*` tools served by `shotnode mcp` — protocol-level
behavior lives in [MCP server](../MCP.md); registration in [Agent setup](../MCP_CLIENTS.md).

## Result and error contract

Every successful `tools/call` returns one text content block containing pretty-printed JSON.
Every failure returns `isError: true` with `✗ <what>` plus a `Fix: <how>` hint — the same
failure contract as the CLI. Unknown tools return JSON-RPC error `-32602`; unknown methods
`-32601`; malformed JSON `-32700`.

## `shotnode_create_project`

Create a project (dirs + `project.json` + registry entry) and register it.

| Argument | Type | Required | Notes |
|---|---|---|---|
| `name` | string | ✔ | Unique descriptive name (`launch_teaser_v1`); letters/digits/dash/underscore only |
| `width` | integer | | Canvas width, default 1920 |
| `height` | integer | | Canvas height, default 1080 (1080×1920 for vertical) |
| `fps` | integer | | Default 30 |
| `dir` | string | | Explicit directory; default `~/ShotNodeProjects/<name>` |

Returns `{ project, dir, file, hint }`. Refuses to overwrite an existing project.

## `shotnode_list_projects`

No arguments. Returns `{ projectsRoot?, count, projects: [{name, path, registeredAt}] }`.

## `shotnode_get_project`

Read the project document.

| Argument | Type | Required |
|---|---|---|
| `project` | string (name or project.json path) | ✔ |

Returns `{ file, dir, doc }`. **Always re-read after a refused patch.**

## `shotnode_add_asset`

Copy a media file into `assets/` and probe it.

| Argument | Type | Required |
|---|---|---|
| `project` | string | ✔ |
| `sourcePath` | string (existing media file; `~` expands) | ✔ |

Returns `{ asset, absolutePath, probe }` — **use the returned `asset` as the clip `src`**. The
probe's `durationSeconds` caps the clip length. Non-media files copy fine (`probe: null`).

## `shotnode_apply_patch`

Apply a JSON Patch (RFC 6901 subset) to the document, validate, save atomically.

| Argument | Type | Required | Notes |
|---|---|---|---|
| `project` | string | ✔ | |
| `patch` | array of operations | ✔ | add/remove/replace/move/copy/test |

Returns `{ applied, stats, warnings }`. A refused patch returns `isError` with the exact
validator errors — **the on-disk project is unchanged**. Semantics: [Patch protocol](patch-protocol.md).

## `shotnode_add_clip`

Append a clip to the matching track, validate, save.

| Argument | Type | Required | Notes |
|---|---|---|---|
| `project` | string | ✔ | |
| `clip` | object | ✔ | `{ type, src\|text, start, duration, … }` |
| `trackKind` | `visual` \| `overlay` \| `audio` | | Default `visual` |
| `trackId` | string | | Explicit track id; otherwise the first track of that kind (created if missing) |

Returns `{ clipId, trackId, start, stats, warnings }`. Generated clip ids are stable and unique.
**Visual clips auto-place**: omit `start` and the clip lands at the chain position —
`prev.start + prev.duration − transitionDuration` — so you never hand-compute overlap.
[Transitions in practice](../guides/transitions.md).

## `shotnode_add_text`

Add a text overlay with sane defaults (centered, fontSize 120, white, 0.4s fades).

| Argument | Type | Required |
|---|---|---|
| `project` | string | ✔ |
| `text` | non-empty string | ✔ |
| `start` | number (timeline seconds) | ✔ |
| `duration` | number > 0 | ✔ |
| `style` | object (position/fontSize/fontColor/fadeIn/fadeOut/box/boxColor/offsetX/offsetY) | |

Equivalent to `shotnode_add_clip` with a text clip on an overlay track. Full style surface:
[Text and captions](../guides/text-and-captions.md).

## `shotnode_check_project`

Run the full validation gate.

| Argument | Type | Required |
|---|---|---|
| `project` | string | ✔ |

Returns the validator result `{ ok, errors, warnings, stats, normalized }`. **Zero errors before
render — no exceptions.** Codes: [The check gate](validation.md).

## `shotnode_preview_frame`

Extract one deterministic preview PNG at a timeline second.

| Argument | Type | Required |
|---|---|---|
| `project` | string | ✔ |
| `at` | number (timeline seconds, clamped to the timeline) | ✔ |

Returns `{ frame: {at, file}, framesDir }` — show the PNG to the human.

## `shotnode_render_project`

Render to MP4 via the deterministic FFmpeg graph.

| Argument | Type | Required | Notes |
|---|---|---|---|
| `project` | string | ✔ | |
| `quality` | `draft` \| `good` \| `delivery` | | Default `good` |
| `out` | string | | Explicit output path; default `renders/<name>-<quality>.mp4` |

Returns `{ output, quality, summary, warnings }`. **Verify before claiming done**:
`summary.video.codec === "h264"` and `summary.durationSeconds ≈` your timeline math.
Refused when check has errors; warnings ride along in the result.

## `shotnode_inspect_project`

Resolved timeline view without rendering.

| Argument | Type | Required |
|---|---|---|
| `project` | string | ✔ |

Returns `{ file, dir, stats, normalized, warnings, errors }` — computed starts/ends, assets,
the normalized document. Read this before writing patches that address positions.

## `shotnode_probe_media`

ffprobe any media file without adding it to a project.

| Argument | Type | Required |
|---|---|---|
| `file` | string (path; `~` expands) | ✔ |

Returns the compact probe `{ file, durationSeconds, sizeBytes, video, audio }`.

## Related pages

- Protocol/transport: [MCP server](../MCP.md) · Registration: [Agent setup](../MCP_CLIENTS.md)
- The loop these tools implement: [The work loop](../guides/work-loop.md)
