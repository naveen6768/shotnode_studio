#!/usr/bin/env python3
"""ShotNode Studio — deterministic text-to-PNG renderer.

Renders styled text into a tightly-cropped transparent RGBA PNG that the
FFmpeg graph composites like any image overlay. Deterministic: same inputs
+ same Pillow version => same pixels. No network, no randomness.

Copyright 2026 ShotNode contributors. Apache-2.0.
"""
import argparse
import sys


def parse_color(value: str):
    v = value.strip().lstrip("#")
    if v.lower() in ("black",):
        return (0, 0, 0, 255)
    if v.lower() in ("white",):
        return (255, 255, 255, 255)
    if len(v) == 6:
        return (int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16), 255)
    if len(v) == 8:
        return (int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16), int(v[6:8], 16))
    raise ValueError(f"unsupported color: {value!r} (use #RRGGBB or #RRGGBBAA)")


def wrap_line(draw, text, font, max_width):
    if not text:
        return [""]
    if max_width <= 0:
        return [text]
    words = text.split(" ")
    lines = []
    current = ""
    for word in words:
        candidate = word if not current else f"{current} {word}"
        if draw.textlength(candidate, font=font) <= max_width or not current:
            current = candidate
            # hard-break a single overlong word
            while draw.textlength(current, font=font) > max_width and len(current) > 1:
                cut = len(current)
                while cut > 1 and draw.textlength(current[:cut], font=font) > max_width:
                    cut -= 1
                lines.append(current[:cut])
                current = current[cut:]
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--text-file", required=True)
    ap.add_argument("--font", required=True)
    ap.add_argument("--size", type=int, required=True)
    ap.add_argument("--color", default="#FFFFFF")
    ap.add_argument("--max-width", type=int, default=0, help="canvas px; 0 = no wrap")
    ap.add_argument("--line-spacing", type=int, default=0)
    ap.add_argument("--align", default="left", choices=["left", "center", "right"])
    ap.add_argument("--box", default=None, help="box color #RRGGBBAA")
    ap.add_argument("--box-pad", type=int, default=24)
    ap.add_argument("--box-radius", type=int, default=0)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        print("✗ Pillow is not installed", file=sys.stderr)
        print("Fix: bash tools/setup_text_tool.sh", file=sys.stderr)
        return 3

    with open(args.text_file, "r", encoding="utf-8") as f:
        text = f.read()

    font = ImageFont.truetype(args.font, args.size)
    color = parse_color(args.color)

    probe = Image.new("RGBA", (8, 8))
    pdraw = ImageDraw.Draw(probe)

    max_width = args.max_width
    if args.box is not None and max_width > 0:
        max_width -= 2 * args.box_pad
        max_width = max(max_width, 10)

    lines = []
    for paragraph in text.split("\n"):
        lines.extend(wrap_line(pdraw, paragraph, font, max_width))
    wrapped = "\n".join(lines)

    bbox = pdraw.multiline_textbbox((0, 0), wrapped, font=font, spacing=args.line_spacing,
                                    align=args.align)
    text_w = max(bbox[2] - bbox[0], 1)
    text_h = max(bbox[3] - bbox[1], 1)

    pad_x = pad_y = 0
    box_color = None
    if args.box is not None:
        box_color = parse_color(args.box)
        pad_x = pad_y = args.box_pad

    W = text_w + 2 * pad_x
    H = text_h + 2 * pad_y
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if box_color is not None:
        draw.rounded_rectangle([0, 0, W - 1, H - 1], radius=args.box_radius, fill=box_color)

    # Draw shifted by the measured bbox origin so the ink exactly fills the
    # image regardless of font metrics (prevents clipped descenders).
    draw.multiline_text((pad_x - bbox[0], pad_y - bbox[1]), wrapped, font=font, fill=color,
                        spacing=args.line_spacing, align=args.align)

    img.save(args.out, "PNG")
    print(f"{args.out} {W}x{H}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
