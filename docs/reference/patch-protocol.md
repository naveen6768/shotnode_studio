# Patch protocol

The patch protocol is the one edit path for ShotNode projects: a JSON Patch (RFC 6901 subset)
applied **clone → patch → validate → save**, so a bad patch is refused atomically and the file
on disk never corrupts. It is the desktop twin of the ShotNode mobile editor's timeline patch
applier.

## Operations

| Op | Requires | Behavior |
|---|---|---|
| `add` | `path`, `value` | Set or insert; `path` ending in `/-` appends to an array |
| `remove` | `path` | Delete an array element or object key |
| `replace` | `path`, `value` | Target must exist; removed then set |
| `move` | `from`, `path` | Remove from `from`, insert at `path` (`/-` appends) |
| `copy` | `from`, `path` | Deep-clone from `from`, insert at `path` |
| `test` | `path`, `value` | Assert the current value equals `value`; aborts the patch on mismatch |

## Pointers

- Paths are RFC 6901 JSON Pointers: `/tracks/0/clips/2/style/fontSize` (zero-based indices).
- `~1` escapes `/`, `~0` escapes `~`.
- `-` appends: `/tracks/0/clips/-` appends a clip to track 0; `/tracks/-` appends a track.
- The empty string addresses the whole document (rarely useful).

## The canonical examples

Append a visual clip and a title (quickstart's `patch.json`):

```json
[
  {"op":"add","path":"/tracks/0/clips/-","value":{"id":"c_intro","type":"video","src":"assets/intro.mp4","start":0,"duration":4}},
  {"op":"add","path":"/tracks/-","value":{"id":"t_overlay","kind":"overlay","clips":[]}},
  {"op":"add","path":"/tracks/1/clips/-","value":{"id":"c_title","type":"text","text":"My first video","start":0.3,"duration":2,
    "style":{"position":"center","fontSize":140,"fadeIn":0.4,"fadeOut":0.5}}}
]
```

Retiming a transition (both ops in one patch, so the intermediate state never hits disk):

```json
[
  {"op":"replace","path":"/tracks/0/clips/0/transitionOut","value":{"type":"slideleft","duration":0.5}},
  {"op":"replace","path":"/tracks/0/clips/1/start","value":3.5}
]
```

Guarded edit (test before replace):

```json
[
  {"op":"test","path":"/tracks/1/clips/0/text","value":"Ship it"},
  {"op":"replace","path":"/tracks/1/clips/0/text","value":"Ship it now"}
]
```

## Error semantics

- The first invalid operation aborts the whole patch; nothing is saved.
- Errors carry the patch index: `patch[1] (replace /tracks/0/clips/5/start): array index out of
  range … (len 2)`, plus the standing hint — *read the exact document with `shotnode inspect
  --json`, then recompute indices (paths are zero-based)*.
- After the patch applies, the **validator** runs on the patched document; invalid projects are
  refused with the full error list and nothing is saved. Codes: [The check gate](validation.md).

## Rules of engagement

- Prefer `shotnode_add_clip` / `shotnode_add_text` for appends (auto-placement computes overlap
  for you); use patches for batch, move, copy, and surgical field edits.
- Never hand-edit a registered `project.json` while an agent loop owns it — patches only.
- Reference clips by `id`, never by position, in prose and in tool choices; patches necessarily
  address positions, so `inspect` immediately before patching.

CLI usage: `shotnode apply <project> <patch.json>`. MCP usage: `shotnode_apply_patch`.
[CLI reference](cli.md) · [MCP tool reference](mcp-tools.md)

## Related pages

- The gate that runs after every patch: [The check gate](validation.md)
- The document patches address: [Project format v1](../PROJECT_FORMAT.md)
