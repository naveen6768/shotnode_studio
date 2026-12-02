# ShotNode project format — quick reference

Full schema: `docs/PROJECT_FORMAT.md` in the Studio checkout. This is the working subset.

## Document skeleton

```json
{
  "format": "shotnode-project",
  "formatVersion": 1,
  "name": "unique_descriptive_name",
  "resolution": { "width": 1920, "height": 1080 },
  "fps": 30,
  "background": "#000000",
  "tracks": []
}
```

## Track kinds

- `visual` — max 1; video/image chain; defines the timeline.
- `overlay` — text/image composited over the base in `start` order.
- `audio` — audio clips mixed without normalization.

## Contiguity math (the rule agents get wrong most)

For visual clips A then B:

- A has `transitionOut {type, duration: D}` → B.start **must** be `A.start + A.duration − D`.
- A has no transitionOut (or `"cut"`) → B.start must be exactly `A.start + A.duration`.

A 0.3s-slack mismatch is already an error; the validator prints both sides. When auto-placing,
`shotnode_add_clip` without `start` computes this for you.

## Clip shapes

```json
{"id":"c1","type":"video","src":"assets/a.mp4","start":0,"duration":4,
 "sourceOffset":1.5,"useAudio":true,"volume":1,"transitionOut":{"type":"fadeblack","duration":0.5}}
{"id":"c2","type":"image","src":"assets/card.png","start":4,"duration":3}
{"id":"c3","type":"text","text":"Title","start":0.3,"duration":2,
 "style":{"position":"center","fontSize":140,"fadeIn":0.4,"fadeOut":0.5}}
{"id":"c4","type":"audio","src":"assets/music.m4a","start":0,"duration":6.5,"volume":0.35,"fadeOut":1.2}
```

## Patch protocol

RFC 6901 subset (`add/remove/replace/move/copy/test`), applied clone → patch → validate →
save. Useful pointers: `/tracks/-` (append track), `/tracks/0/clips/-` (append clip),
`/tracks/1/clips/3/style/fontSize` (edit one field). The mobile editor's timeline patch
applier uses the same shape, so patches are portable in spirit between the two products.
