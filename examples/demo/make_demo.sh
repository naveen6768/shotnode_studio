#!/usr/bin/env bash
# ShotNode Studio — build the demo project (fully local, synthetic media).
# Creates the "demo" project in ~/ShotNodeProjects (or $SHOTNODE_PROJECTS_ROOT),
# adds synthetic assets, builds the timeline via patches, checks and renders it.
# Copyright 2026 ShotNode contributors. Apache-2.0.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CLI() { node "$ROOT/bin/shotnode.js" "$@"; }
export SHOTNODE_PROJECTS_ROOT="${SHOTNODE_PROJECTS_ROOT:-$HOME/ShotNodeProjects}"

TMP="$(mktemp -d /tmp/shotnode-demo-media.XXXXXX)"
trap 'rm -rf "$TMP"' EXIT

ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=4" \
  -f lavfi -i "sine=frequency=440:duration=4" \
  -map 0:v -map 1:a -c:v libx264 -preset ultrafast -crf 28 -c:a aac -shortest \
  "$TMP/clipA.mp4"
ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "gradients=size=1280x720:duration=3:speed=0.05:c0=0x1B2A4A:c1=0x0E7490" \
  -f lavfi -i "sine=frequency=550:duration=3" \
  -map 0:v -map 1:a -c:v libx264 -preset ultrafast -crf 28 -c:a aac -shortest \
  "$TMP/clipB.mp4"
ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "sine=frequency=220:duration=6.5" -c:a aac "$TMP/music.m4a"

rm -rf "$SHOTNODE_PROJECTS_ROOT/demo"
CLI init demo --json >/dev/null
CLI add-asset demo "$TMP/clipA.mp4" >/dev/null
CLI add-asset demo "$TMP/clipB.mp4" >/dev/null
CLI add-asset demo "$TMP/music.m4a" >/dev/null

PATCH="$(mktemp /tmp/shotnode-demo-patch.XXXXXX.json)"
trap 'rm -f "$PATCH"' EXIT
cat > "$PATCH" <<'EOF'
[
 {"op":"add","path":"/tracks/-","value":{"id":"t_visual","kind":"visual","clips":[
   {"id":"c_a","type":"video","src":"assets/clipA.mp4","start":0,"duration":4,"transitionOut":{"type":"fadeblack","duration":0.5}},
   {"id":"c_b","type":"video","src":"assets/clipB.mp4","start":3.5,"duration":3}
 ]}},
 {"op":"add","path":"/tracks/-","value":{"id":"t_overlay","kind":"overlay","clips":[
   {"id":"c_title","type":"text","text":"ShotNode Studio","start":0.3,"duration":2.2,"style":{"position":"center","fontSize":140,"fadeIn":0.4,"fadeOut":0.5}},
   {"id":"c_sub","type":"text","text":"Agent-first video, rendered deterministically","start":3.8,"duration":2.5,"style":{"position":"bottom","fontSize":56,"box":true,"fadeIn":0.3,"fadeOut":0.3}}
 ]}},
 {"op":"add","path":"/tracks/-","value":{"id":"t_audio","kind":"audio","clips":[
   {"id":"c_music","type":"audio","src":"assets/music.m4a","start":0,"duration":6.5,"volume":0.35,"fadeOut":1.2}
 ]}}
]
EOF
CLI apply demo "$PATCH" >/dev/null
CLI check demo --json | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));if(!d.ok){console.error(JSON.stringify(d.errors));process.exit(1)}"
CLI render demo --quality good --json | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log('✓ demo rendered:', d.output, d.summary.video.width+'x'+d.summary.video.height, d.summary.durationSeconds+'s')"
CLI preview demo --at 1.2,4.9 --json >/dev/null
echo "✓ demo project ready — try: shotnode inspect demo"
