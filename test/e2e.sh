#!/usr/bin/env bash
# ShotNode Studio — end-to-end CLI verification.
# Generates synthetic media locally (no network), builds a project via the
# patch protocol, validates, previews, renders, and verifies the output.
# Copyright 2026 ShotNode contributors. Apache-2.0.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CLI() { node "$ROOT/bin/shotnode.js" "$@"; }

WORK="$(mktemp -d /tmp/shotnode-e2e.XXXXXX)"
export SHOTNODE_PROJECTS_ROOT="$WORK/projects"
ASSETS="$WORK/media"
mkdir -p "$ASSETS"

pass() { echo "PASS: $1"; }
fail_exit() { echo "FAIL: $1"; exit 1; }
jsonq() { node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(eval('d.'+process.argv[1]))" "$1"; }

cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

echo "== ShotNode Studio E2E (work: $WORK) =="

# ---------- 0. doctor + text tool ----------
node "$ROOT/bin/shotnode.js" doctor --json | jsonq ok | grep -q true || fail_exit "doctor"
pass "doctor"
bash "$ROOT/tools/setup_text_tool.sh" >/dev/null 2>&1 || fail_exit "text tool setup"
pass "text tool (Pillow)"

# ---------- 1. synthetic assets (lavfi, fully local) ----------
ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=4" \
  -f lavfi -i "sine=frequency=440:duration=4" \
  -map 0:v -map 1:a -c:v libx264 -preset ultrafast -crf 28 -c:a aac -shortest \
  "$ASSETS/clipA.mp4"
ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "gradients=size=1280x720:duration=3:speed=0.05:c0=0x1B2A4A:c1=0x0E7490" \
  -f lavfi -i "sine=frequency=550:duration=3" \
  -map 0:v -map 1:a -c:v libx264 -preset ultrafast -crf 28 -c:a aac -shortest \
  "$ASSETS/clipB.mp4"
ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "gradients=size=640x360:duration=1:c0=0x101828:c1=0x0E7490" \
  -frames:v 1 "$ASSETS/overlay.png"
ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "sine=frequency=220:duration=6.5" -c:a aac "$ASSETS/music.m4a"
pass "synthetic assets generated"

# ---------- 2. init + add assets ----------
CLI init e2e_demo --json > "$WORK/init.json"
node -e "const d=require('$WORK/init.json'); if(!d.project) process.exit(1)"
pass "init"

CLI add-asset e2e_demo "$ASSETS/clipA.mp4" --json > "$WORK/a1.json"
CLI add-asset e2e_demo "$ASSETS/clipB.mp4" --json > "$WORK/a2.json"
CLI add-asset e2e_demo "$ASSETS/overlay.png" --json > "$WORK/a3.json"
CLI add-asset e2e_demo "$ASSETS/music.m4a" --json > "$WORK/a4.json"
node -e "
const fs=require('fs');
for (const f of ['a1','a2','a3','a4']) {
  const d=JSON.parse(fs.readFileSync('$WORK/'+f+'.json'));
  if (!d.asset.startsWith('assets/')) process.exit(1);
}
if (JSON.parse(fs.readFileSync('$WORK/a1.json')).probe.durationSeconds < 3.9) process.exit(1);
"
pass "add-asset + probe"

# ---------- 3. build the timeline via the patch protocol ----------
cat > "$WORK/patch.json" <<'EOF'
[
 {"op":"add","path":"/tracks/-","value":{"id":"t_visual","kind":"visual","clips":[
   {"id":"c_a","type":"video","src":"assets/clipA.mp4","start":0,"duration":4,"transitionOut":{"type":"fadeblack","duration":0.5}},
   {"id":"c_b","type":"video","src":"assets/clipB.mp4","start":3.5,"duration":3}
 ]}},
 {"op":"add","path":"/tracks/-","value":{"id":"t_overlay","kind":"overlay","clips":[
   {"id":"c_title","type":"text","text":"ShotNode Studio","start":0.3,"duration":2.2,"style":{"position":"center","fontSize":140,"fadeIn":0.4,"fadeOut":0.5}},
   {"id":"c_sub","type":"text","text":"Agent-first video, rendered deterministically","start":3.8,"duration":2.5,"style":{"position":"bottom","fontSize":56,"box":true,"fadeIn":0.3,"fadeOut":0.3}},
   {"id":"c_ovl","type":"image","src":"assets/overlay.png","start":4.6,"duration":1.6,"style":{"position":"top-right","scale":0.35,"fadeIn":0.3,"fadeOut":0.3}}
 ]}},
 {"op":"add","path":"/tracks/-","value":{"id":"t_audio","kind":"audio","clips":[
   {"id":"c_music","type":"audio","src":"assets/music.m4a","start":0,"duration":6.5,"volume":0.35,"fadeOut":1.2}
 ]}}
]
EOF
CLI apply e2e_demo "$WORK/patch.json" --json > "$WORK/apply.json"
node -e "const d=require('$WORK/apply.json'); if(d.applied!==3) process.exit(1)"
pass "apply patch (3 ops)"

# ---------- 3b. invalid patch must be refused and must not save ----------
echo '[{"op":"replace","path":"/resolution/width","value":0}]' > "$WORK/bad.json"
if CLI apply e2e_demo "$WORK/bad.json" --json > "$WORK/bad.out" 2>&1; then
  fail_exit "invalid patch was accepted"
fi
node -e "
const d=JSON.parse(require('fs').readFileSync(process.env.HOME+'/.nonexistent','utf8')).catch(()=>{});
" 2>/dev/null || true
CLI inspect e2e_demo --json > "$WORK/inspect.json"
node -e "const d=require('$WORK/inspect.json'); if(d.stats.resolution!=='1920x1080') process.exit(1)"
pass "invalid patch refused, project unchanged"

# ---------- 4. check gate ----------
CLI check e2e_demo --json > "$WORK/check.json"
node -e "const d=require('$WORK/check.json'); if(!d.ok) {console.error(JSON.stringify(d.errors,null,2)); process.exit(1)} if(d.stats.durationSeconds!==6.5) process.exit(1)"
pass "check (ok, duration 6.5)"

# ---------- 5. preview frames ----------
CLI preview e2e_demo --at 0.5,3.8,5.0 --json > "$WORK/preview.json"
node -e "
const d=require('$WORK/preview.json');
if (d.frames.length!==3) process.exit(1);
const fs=require('fs');
for (const f of d.frames) if (!fs.existsSync(f.file) || fs.statSync(f.file).size < 5000) process.exit(1);
"
pass "preview frames (3 PNGs, non-trivial size)"

# ---------- 6. render + verify ----------
CLI render e2e_demo --quality good --json > "$WORK/render.json"
OUT=$(node -e "console.log(require('$WORK/render.json').output)")
[ -s "$OUT" ] || fail_exit "render output missing"
ffprobe -v error -show_entries format=duration -of json "$OUT" > "$WORK/probe.json"
DUR=$(node -e "console.log(require('$WORK/probe.json').format.duration)")
node -e "
const dur=Number('$DUR');
if (Math.abs(dur-6.5)>0.2) { console.error('duration off: '+dur); process.exit(1); }
"
SUMMARY_CODEC=$(node -e "const d=require('$WORK/render.json');console.log(d.summary.video.codec+'/'+d.summary.audio.codec+' '+d.summary.video.width+'x'+d.summary.video.height)")
[ "$SUMMARY_CODEC" = "h264/aac 1920x1080" ] || fail_exit "unexpected summary: $SUMMARY_CODEC"
pass "render (6.5s h264/aac 1920x1080, ffprobe-verified)"

# ---------- 7. render quality preset ----------
CLI render e2e_demo --quality draft --json > "$WORK/render_draft.json"
pass "render draft preset"

# ---------- 8. projects registry ----------
CLI projects --json | jsonq count | grep -q 1 || fail_exit "projects registry"
pass "projects registry"

echo ""
echo "ALL E2E TESTS PASSED"
