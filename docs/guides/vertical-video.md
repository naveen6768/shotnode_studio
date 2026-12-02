# Vertical video (9:16 social)

Vertical is a first-class citizen: create the project with the right geometry and everything
else — scaling, padding, text positioning — follows.

## Sizing

```bash
shotnode init launch_teaser_v1 --width 1080 --height 1920
# or over MCP:
shotnode_create_project { "name": "launch_teaser_v1", "width": 1080, "height": 1920 }
```

Any resolution from 16×16 to 7680×7680 is valid; fps 1–120 with 24/30/60 as the sane choices.
1080×1920 at 30 fps is the standard social vertical.

## What the engine does with mismatched media

Every visual input is scaled down to fit (`force_original_aspect_ratio=decrease`) and centered
on the canvas with your background color — a landscape clip in a vertical project becomes
pillarboxed, not cropped:

```
scale=1080:1920:force_original_aspect_ratio=decrease,
pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#000000
```

If you want full-bleed vertical footage, source vertical media; the engine never crops.

## The caption band

Platform UI chrome on 9:16 (usernames, captions, action rails) covers roughly **15% from the
top and 20% from the bottom** of the frame. Design inside the middle band:

| Element | Placement |
|---|---|
| Kicker / header | `top` with `offsetY ≈ +320` (below the platform top chrome) |
| Captions | `bottom` with `offsetY ≈ −250` at 1920px height, **always with a box** |
| Titles / emphasis | `center` |

Caption preset adjusted for vertical:

```json
{"id":"c_cap","type":"text","text":"watch to the end","start":1.0,"duration":2.5,
 "style":{"position":"bottom","offsetY":-250,"fontSize":56,"box":true,"boxColor":"#000000B3","fadeIn":0.25,"fadeOut":0.25}}
```

Why a box: captions must stay legible over any footage — the plate is the contract.
[Text and captions](text-and-captions.md).

## The canonical vertical skeleton

The registry's launch-teaser skeleton maps directly onto vertical:

1. **Hook text** 0–2.5s (`center`, fontSize 140)
2. **Three product beats** 5–6s each, `slideleft` between
3. **Logo sting** (overlay image, `scale: 0.35`, center, fades 0.3)
4. **CTA card** as the last beat

Music bed with a 1.5s `fadeOut`. Full skeleton and the other two: [Recipes](recipes.md).

## Related pages

- Geometry rules in the schema: [Project format v1](../PROJECT_FORMAT.md)
- The working loop: [The work loop](work-loop.md)
