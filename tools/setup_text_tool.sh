#!/usr/bin/env bash
# ShotNode Studio — set up the deterministic text renderer (Python + Pillow).
#
# Text overlays are rasterized to transparent PNGs by tools/text_to_png.py and
# composited by FFmpeg, so ShotNode Studio does not depend on an ffmpeg build
# with freetype/drawtext (missing from the Homebrew ffmpeg 9.x formula).
#
# Pillow is installed wheel-only into ~/.shotnode/pylibs (no pip, no venv) so
# this works even where pip is broken (e.g. the truststore crash on recent
# macOS). Copyright 2026 ShotNode contributors. Apache-2.0.
set -euo pipefail

PYLIBS="${SHOTNODE_PYLIBS:-$HOME/.shotnode/pylibs}"
PYTHON_BIN="${SHOTNODE_PYTHON_BIN:-${SHOTNODE_PYTHON:-python3}}"
ARCH="$(uname -m)"

if PYTHONPATH="$PYLIBS" "$PYTHON_BIN" -c "from PIL import Image" >/dev/null 2>&1; then
  echo "✓ text tool already ready: $PYLIBS"
  exit 0
fi

command -v "$PYTHON_BIN" >/dev/null 2>&1 || { echo "✗ python3 not found on PATH"; exit 1; }
command -v curl >/dev/null 2>&1 || { echo "✗ curl not found"; exit 1; }

PYTAG="$("$PYTHON_BIN" -c 'import sys; print(f"cp{sys.version_info.major}{sys.version_info.minor}")')"

case "$(uname -s):$ARCH" in
  Darwin:arm64) PLATFORMS=("macosx_11_0_arm64" "macosx_11_0_universal2") ;;
  Darwin:x86_64) PLATFORMS=("macosx_10_13_x86_64" "macosx_11_0_universal2") ;;
  Linux:x86_64) PLATFORMS=("manylinux_2_28_x86_64" "manylinux_2_17_x86_64") ;;
  Linux:aarch64) PLATFORMS=("manylinux_2_28_aarch64" "manylinux_2_17_aarch64") ;;
  *) echo "✗ unsupported platform: $(uname -s) / $ARCH" >&2; exit 1 ;;
esac

WHEEL_URL=""
for PLAT in "${PLATFORMS[@]}"; do
  URL="$("$PYTHON_BIN" - "$PYTAG" "$PLAT" <<'PYEOF'
import json, sys, urllib.request
pytag, plat = sys.argv[1], sys.argv[2]
data = json.load(urllib.request.urlopen("https://pypi.org/pypi/pillow/json"))

def vkey(v):
    out = []
    for part in v.split("."):
        num = "".join(ch for ch in part if ch.isdigit())
        out.append(int(num) if num else 0)
    return out

best = ""
bestv = None
marker = f"-{pytag}-{pytag}-"
for rel, files in data["releases"].items():
    for f in files:
        n = f["filename"]
        if f.get("yanked") or not n.endswith(".whl"):
            continue
        if marker not in n or plat not in n:
            continue
        k = vkey(rel)
        if bestv is None or k > bestv:
            bestv, best = k, f["url"]
print(best)
PYEOF
)"
  if [ -n "$URL" ]; then WHEEL_URL="$URL"; break; fi
done

[ -n "$WHEEL_URL" ] || { echo "✗ no Pillow wheel found for $PYTAG / $ARCH"; exit 1; }

TMP="$(mktemp -d /tmp/shotnode-pillow.XXXXXX)"
trap 'rm -rf "$TMP"' EXIT
echo "↓ Pillow wheel: $WHEEL_URL"
curl -fsSL -o "$TMP/pillow.whl" "$WHEEL_URL"

mkdir -p "$TMP/unpacked" "$PYLIBS"
unzip -o -q "$TMP/pillow.whl" -d "$TMP/unpacked"
PYTHONPATH="$TMP/unpacked" "$PYTHON_BIN" -c "from PIL import Image; print('✓ Pillow', Image.__version__, 'verified')"
# Replace only Pillow's package, preserving other libraries in the target directory.
rm -rf "$PYLIBS/PIL"
cp -R "$TMP/unpacked/." "$PYLIBS/"
echo "✓ Text tool ready at $PYLIBS"
