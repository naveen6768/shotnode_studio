#!/usr/bin/env node
// ShotNode Studio — motion graphics produced END TO END through the MCP protocol.
//
// This is a faithful "as the client does it" run: it spawns the installed
// `shotnode mcp` server over stdio, then drives the full tool loop —
// create_project → add_asset ×4 → add_clip ×4 → add_text ×6 → apply_patch
// (audio track) → check_project → preview_frame ×4 → render_project — on a
// real deliverable: a 15.2s vertical (1080x1920) launch teaser with animated
// gradient scenes, transition choreography, text beats, logo overlay and an
// audio bed. Copyright 2026 ShotNode contributors. Apache-2.0.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const STUDIO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT_NAME = process.env.MOTION_PROJECT || 'motionshoot_v1';
const PROJECTS_ROOT = process.env.SHOTNODE_PROJECTS_ROOT || path.join(os.homedir(), 'ShotNodeProjects');
const PROJECT_DIR = path.join(PROJECTS_ROOT, PROJECT_NAME);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'shotnode-motion-'));

function fileURLToPath(u) { return new URL(u).pathname; }

// ---------- minimal MCP client ----------
const child = spawn(process.env.SHOTNODE_MCP_BIN || 'shotnode', ['mcp'], {
  env: {
    ...process.env,
    SHOTNODE_PROJECTS_ROOT: PROJECTS_ROOT,
    SHOTNODE_PYLIBS: path.join(os.homedir(), '.shotnode', 'pylibs'),
  },
  stdio: ['pipe', 'pipe', 'inherit'],
});
let buffer = '';
let id = 0;
const pending = new Map();
child.stdout.on('data', (d) => {
  buffer += d.toString();
  let i;
  while ((i = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, i).trim();
    buffer = buffer.slice(i + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  }
});

function call(tool, args) {
  const myId = ++id;
  return new Promise((resolve, reject) => {
    pending.set(myId, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: myId, method: 'tools/call', params: { name: tool, arguments: args } }) + '\n');
    setTimeout(() => { if (pending.has(myId)) { pending.delete(myId); reject(new Error(`timeout: ${tool}`)); } }, 300000);
  }).then((res) => {
    if (res.error) throw new Error(`${tool}: RPC error ${JSON.stringify(res.error)}`);
    const text = res.result.content[0].text;
    if (res.result.isError) throw new Error(`${tool} failed:\n${text}`);
    return JSON.parse(text);
  });
}

(async () => {
  // handshake
  const myId = ++id;
  const init = await new Promise((resolve) => {
    pending.set(myId, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: myId, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'shotnode-motion', version: '1.0' } } }) + '\n');
  });
  console.log(`MCP handshake: ${init.result.serverInfo.name} ${init.result.serverInfo.version} (protocol ${init.result.protocolVersion})`);
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

  // ---------- 1. synthetic motion assets (animated gradients = real motion) ----------
  const gen = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'pipe' });
  const mkGrad = (file, c0, c1, dur) => gen([
    '-f', 'lavfi', '-i', `gradients=size=1080x1920:rate=30:speed=0.04:c0=${c0}:c1=${c1}:duration=${dur}`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26', '-pix_fmt', 'yuv420p', file,
  ]);
  mkGrad(path.join(TMP, 'bg1.mp4'), '0x0B1220', '0x0E7490', 4.5);
  mkGrad(path.join(TMP, 'bg2.mp4'), '0x1E1B4B', '0x2563EB', 4.0);
  mkGrad(path.join(TMP, 'bg3.mp4'), '0x0E2A3A', '0x22D3EE', 4.0);
  mkGrad(path.join(TMP, 'bg4.mp4'), '0x0B1220', '0x134E4A', 4.5);
  gen(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=15.2', '-f', 'lavfi', '-i', 'sine=frequency=329.63:duration=15.2',
    '-filter_complex', '[0:a][1:a]amix=inputs=2:normalize=0,volume=0.5',
    '-c:a', 'aac', path.join(TMP, 'pad.m4a')]);
  console.log('assets generated: 4 animated-gradient scenes + audio pad');

  // ---------- 2. project + assets via MCP ----------
  fs.rmSync(PROJECT_DIR, { recursive: true, force: true });
  await call('shotnode_create_project', { name: PROJECT_NAME, width: 1080, height: 1920, fps: 30 });
  console.log(`project created: ${PROJECT_DIR}`);
  for (const f of ['bg1.mp4', 'bg2.mp4', 'bg3.mp4', 'bg4.mp4', 'pad.m4a']) {
    const r = await call('shotnode_add_asset', { project: PROJECT_NAME, sourcePath: path.join(TMP, f) });
    console.log(`add_asset ${f} → ${r.asset} (probe ${r.probe.durationSeconds}s)`);
  }
  const logo = await call('shotnode_add_asset', { project: PROJECT_NAME, sourcePath: path.join(STUDIO_ROOT, 'branding', 'shotnode-logo-icon.png') });
  console.log(`add_asset logo → ${logo.asset}`);

  // ---------- 3. visual chain (contiguity auto-computed by add_clip) ----------
  const scenes = [
    { src: 'assets/bg1.mp4', duration: 4.5, transitionOut: { type: 'slideleft', duration: 0.6 } },
    { src: 'assets/bg2.mp4', duration: 4.0, transitionOut: { type: 'fadeblack', duration: 0.6 } },
    { src: 'assets/bg3.mp4', duration: 4.0, transitionOut: { type: 'fadeblack', duration: 0.6 } },
    { src: 'assets/bg4.mp4', duration: 4.5 },
  ];
  let expected = 0;
  for (const s of scenes) {
    const r = await call('shotnode_add_clip', { project: PROJECT_NAME, trackKind: 'visual', clip: { type: 'video', ...s } });
    console.log(`add_clip ${s.src} → id=${r.clipId} start=${r.start}`);
    expected = r.start + s.duration;
  }
  console.log(`visual chain ends at ${expected}s`);

  // ---------- 4. text beats ----------
  const texts = [
    { text: 'ShotNode', start: 0.6, duration: 3.3, style: { position: 'center', fontSize: 170, fontColor: '#F1F5F9', fadeIn: 0.5, fadeOut: 0.5 } },
    { text: 'AI video editing,\nnow launching', start: 4.2, duration: 3.0, style: { position: 'center', fontSize: 86, fontColor: '#F1F5F9', fadeIn: 0.4, fadeOut: 0.4 } },
    { text: 'Now on desktop too', start: 7.8, duration: 2.8, style: { position: 'center', fontSize: 92, fontColor: '#F1F5F9', fadeIn: 0.4, fadeOut: 0.4 } },
    { text: 'ShotNode Studio', start: 10.9, duration: 2.7, style: { position: 'center', fontSize: 100, fontColor: '#F1F5F9', fadeIn: 0.4, fadeOut: 0.4 } },
    { text: 'Download tomorrow', start: 13.2, duration: 1.8, style: { position: 'center', fontSize: 104, fontColor: '#22D3EE', fadeIn: 0.4 } },
    { text: 'shotnode.pro', start: 0.2, duration: 14.8, style: { position: 'bottom', fontSize: 44, fontColor: '#94A3B8', box: true, boxColor: '#00000080', boxPad: 14, fadeIn: 0.3 } },
  ];
  for (const t of texts) {
    const r = await call('shotnode_add_text', { project: PROJECT_NAME, ...t });
    console.log(`add_text "${String(t.text).slice(0, 24)}" → id=${r.clipId} track=${r.trackId}`);
  }

  // logo overlay via add_clip (image on overlay track)
  const logoClip = await call('shotnode_add_clip', {
    project: PROJECT_NAME, trackKind: 'overlay',
    clip: { id: 'c_logo', type: 'image', src: logo.asset, start: 0.5, duration: 3.0, style: { position: 'top', scale: 0.16, offsetY: 40, fadeIn: 0.4, fadeOut: 0.4 } },
  });
  console.log(`logo overlay → id=${logoClip.clipId}`);

  // ---------- 5. audio bed via the patch protocol ----------
  const patched = await call('shotnode_apply_patch', {
    project: PROJECT_NAME,
    patch: [
      { op: 'add', path: '/tracks/-', value: { id: 't_audio', kind: 'audio', clips: [] } },
      { op: 'add', path: '/tracks/2/clips/-', value: { id: 'c_music', type: 'audio', src: 'assets/pad.m4a', start: 0, duration: 15.2, volume: 0.35, fadeOut: 2.0 } },
    ],
  });
  console.log(`apply_patch: audio track + bed (${patched.applied} ops, timeline ${patched.stats.durationSeconds}s)`);

  // ---------- 6. check → preview → render ----------
  const check = await call('shotnode_check_project', { project: PROJECT_NAME });
  if (!check.ok) throw new Error(`check failed: ${JSON.stringify(check.errors, null, 2)}`);
  console.log(`check ok: ${check.stats.durationSeconds}s, ${check.stats.clipCount} clips, ${check.stats.resolution}`);

  for (const at of [1.5, 4.2, 5.5, 9.5, 14.0]) {
    const f = await call('shotnode_preview_frame', { project: PROJECT_NAME, at });
    console.log(`preview frame @${at}s → ${path.basename(f.frame.file)}`);
  }

  const render = await call('shotnode_render_project', { project: PROJECT_NAME, quality: 'good' });
  console.log('\n=== RENDER COMPLETE ===');
  console.log(JSON.stringify(render.summary, null, 2));
  console.log(`output: ${render.output}`);

  fs.rmSync(TMP, { recursive: true, force: true });
  child.kill();
  console.log('\nMOTION GRAPHICS VIA MCP: SUCCESS');
})().catch((err) => {
  console.error(`✗ ${err.message}`);
  child.kill();
  process.exit(1);
});
