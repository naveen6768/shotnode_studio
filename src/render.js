// ShotNode Studio — deterministic FFmpeg render engine.
// Copyright 2026 ShotNode contributors. Apache-2.0.
//
// Compiles a validated ShotNode project into a single FFmpeg filter graph:
//   visual track  -> scale/pad/normalize chain, joined with xfade/concat
//   overlay track -> image overlays (enable windows) + drawtext (textfiles)
//   audio         -> trimmed/delayed sources mixed with amix (normalize=0)
//
// Determinism contract: same project + same assets + same FFmpeg build
// => same output. Inputs are seeked/trimmed explicitly, `-bitexact` is set,
// encoder parameters are fixed per quality preset, and random sources are
// forbidden by the validator.

import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fail, run, isFile, ensureDir } from './util.js';
import { resolveAssetPath, rendersDir, framesDir } from './project.js';
import { resolveFont, defaultFont } from './fonts.js';
import { renderTextPng } from './text.js';

export const QUALITY_PRESETS = {
  draft: { crf: 30, preset: 'ultrafast' },
  good: { crf: 20, preset: 'medium' },
  delivery: { crf: 16, preset: 'slow' },
};

const XFADE_NAMES = new Set([
  'fade', 'fadeblack', 'fadewhite', 'wipeleft', 'wiperight', 'wipeup', 'wipedown',
  'slideleft', 'slideright', 'slideup', 'slidedown', 'circleopen', 'circleclose',
  'radial', 'smoothleft', 'smoothright', 'smoothup', 'smoothdown', 'pixelize',
  'diagtl', 'diagtr', 'diagbl', 'diagbr', 'hblur', 'zoomin', 'squeezev', 'squeezeh',
]);

/** Quote an option value for an FFmpeg filtergraph (single-quote style). */
function q(v) {
  return `'${String(v).replace(/'/g, `'\\''`)}'`;
}

function escExpr(expr) {
  return q(expr);
}

function padClipChain(inIdx, doc, stream = 'v') {
  const { width: W, height: H } = doc.resolution;
  const bg = doc.background || '#000000';
  const fps = doc.fps;
  return (
    `[${inIdx}:${stream}]` +
    `scale=${W}:${H}:force_original_aspect_ratio=decrease,` +
    `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${bg},` +
    `setsar=1,fps=${fps},format=yuv420p`
  );
}

function textPosExpressions(style, kind) {
  // kind: 'text' uses text_w/text_h; 'image' uses overlay_w/overlay_h in overlay filter
  const main = kind === 'image'
    ? { w: 'main_w', h: 'main_h', ow: 'overlay_w', oh: 'overlay_h' }
    : { w: 'main_w', h: 'main_h', ow: 'text_w', oh: 'text_h' };
  const mx = Number(style?.offsetX) || 0;
  const my = Number(style?.offsetY) || 0;
  const customX = style?.x;
  const customY = style?.y;
  const pos = String(style?.position || 'center').toLowerCase();
  const M = 80; // margin for top/bottom presets
  let x;
  let y;
  switch (pos) {
    case 'center': x = `(${main.w}-${main.ow})/2`; y = `(${main.h}-${main.oh})/2`; break;
    case 'top': x = `(${main.w}-${main.ow})/2`; y = `${M}`; break;
    case 'bottom': x = `(${main.w}-${main.ow})/2`; y = `${main.h}-${main.oh}-${M}`; break;
    case 'top-left': case 'left': x = `${M}`; y = `${M}`; break;
    case 'top-right': case 'right': x = `${main.w}-${main.ow}-${M}`; y = `${M}`; break;
    case 'bottom-left': x = `${M}`; y = `${main.h}-${main.oh}-${M}`; break;
    case 'bottom-right': x = `${main.w}-${main.ow}-${M}`; y = `${main.h}-${main.oh}-${M}`; break;
    default:
      x = customX ? String(customX) : `(${main.w}-${main.ow})/2`;
      y = customY ? String(customY) : `(${main.h}-${main.oh})/2`;
  }
  if (customX) x = String(customX);
  if (customY) y = String(customY);
  return {
    x: mx ? `(${x})+${mx}` : x,
    y: my ? `(${y})+${my}` : y,
  };
}

/**
 * Compile the validated project into FFmpeg arguments.
 * Returns { inputArgs, filter, totalDuration }.
 */
export async function buildGraph(doc, validated, { projectDir, forPreview = false, previewFps } = {}) {
  const n = validated.normalized;
  const W = doc.resolution.width;
  const H = doc.resolution.height;
  const FPS = doc.fps;
  const BG = doc.background || '#000000';
  const TOTAL = Math.max(validated.stats.durationSeconds, 0.04);

  const inputArgs = [];
  const filters = [];
  let inputCount = 0;
  inputIndexByVisualClip.clear();

  const addVideoInput = (src, { ss = 0, dur } = {}) => {
    const idx = inputCount++;
    const abs = resolveAssetPath({ dir: projectDir }, src);
    inputArgs.push('-ss', String(ss), '-t', String(dur), '-i', abs);
    return idx;
  };
  const addImageInput = (src, dur) => {
    const idx = inputCount++;
    const abs = resolveAssetPath({ dir: projectDir }, src);
    inputArgs.push('-loop', '1', '-framerate', String(FPS), '-t', String(dur), '-i', abs);
    return idx;
  };
  // Overlay images must be time-shifted to their window start: the overlay
  // filter pairs frames by timestamp, and eof_action=pass would otherwise
  // skip overlays whose window opens after the (0-based) image stream ends.
  const addOverlayImageInput = (src, dur, startAt) => {
    const idx = inputCount++;
    const abs = resolveAssetPath({ dir: projectDir }, src);
    inputArgs.push('-itsoffset', String(startAt), '-loop', '1', '-framerate', String(FPS), '-t', String(dur), '-i', abs);
    return idx;
  };
  const addAudioInput = (src) => {
    const idx = inputCount++;
    inputArgs.push('-i', resolveAssetPath({ dir: projectDir }, src));
    return idx;
  };
  const addLavfi = (desc) => {
    const idx = inputCount++;
    inputArgs.push('-f', 'lavfi', '-i', desc);
    return idx;
  };

  // ---------- visual base chain ----------
  const vis = n.tracks.find((t) => t.kind === 'visual');
  let baseLabel = null;
  let running = 0;

  if (vis && vis.clips.length > 0) {
    // leading black gap if the first clip starts after 0
    const firstStart = Number(vis.clips[0].start) || 0;
    let chainInLabels = [];
    if (firstStart > 0) {
      const blk = addLavfi(`color=c=${BG}:s=${W}x${H}:r=${FPS}:d=${firstStart}`);
      filters.push(`[${blk}:v]format=yuv420p,setsar=1[blk]`);
      chainInLabels.push('[blk]');
      running = firstStart;
    }

    vis.clips.forEach((clip, i) => {
      const dur = Number(clip.duration);
      let idx;
      if (clip.type === 'video') {
        idx = addVideoInput(clip.src, { ss: Number(clip.sourceOffset) || 0, dur });
        if (clip.id) {
          inputIndexByVisualClip.set(clip.id, {
            idx,
            abs: resolveAssetPath({ dir: projectDir }, clip.src),
          });
        }
      } else {
        idx = addImageInput(clip.src, dur);
      }
      const vLabel = `v${i}`;
      filters.push(`${padClipChain(idx, doc)}[${vLabel}]`);

      if (i === 0) {
        chainInLabels.push(`[${vLabel}]`);
        running += dur;
        return;
      }
      const prev = vis.clips[i - 1];
      const tr = prev.transitionOut;
      if (tr && XFADE_NAMES.has(tr.type)) {
        const td = Number(tr.duration ?? 0.5);
        const offset = running - td;
        const outLabel = `x${i}`;
        filters.push(`${chainInLabels.pop() || `[v${i - 1}]`}[${vLabel}]` +
          `xfade=transition=${tr.type}:duration=${td}:offset=${offset.toFixed(6)}[${outLabel}]`);
        chainInLabels.push(`[${outLabel}]`);
        running = running + dur - td;
      } else {
        const outLabel = `cc${i}`;
        filters.push(`${chainInLabels.pop() || `[v${i - 1}]`}[${vLabel}]` +
          `concat=n=2:v=1:a=0[${outLabel}]`);
        chainInLabels.push(`[${outLabel}]`);
        running += dur;
      }
    });
    baseLabel = chainInLabels[chainInLabels.length - 1];
  } else {
    const blk = addLavfi(`color=c=${BG}:s=${W}x${H}:r=${FPS}:d=${TOTAL.toFixed(6)}`);
    filters.push(`[${blk}:v]format=yuv420p,setsar=1,fps=${FPS}[blkv]`);
    baseLabel = '[blkv]';
    running = TOTAL;
  }

  // freeze-frame pad when overlays/audio run past the visual chain end
  if (running < TOTAL - 1e-6) {
    const outLabel = 'vpad';
    filters.push(`${baseLabel}tpad=stop_mode=clone:stop_duration=${(TOTAL - running).toFixed(6)}[${outLabel}]`);
    baseLabel = `[${outLabel}]`;
  }

  // ---------- overlays (text + image), applied in timeline order ----------
  // Text clips are rasterized to transparent PNGs (see src/text.js) and
  // composited exactly like image overlays: one uniform overlay path.
  const overlays = [];
  for (const track of n.tracks) {
    if (track.kind !== 'overlay') continue;
    for (const clip of track.clips) overlays.push(clip);
  }
  overlays.sort((a, b) => (Number(a.start) || 0) - (Number(b.start) || 0));

  let prevLabel = baseLabel;
  let oi = 0;
  for (const clip of overlays) {
    const S = Number(clip.start) || 0;
    const E = S + (Number(clip.duration) || 0);
    const dur = Number(clip.duration);
    const style = clip.style || {};
    const outLabel = `ov${oi}`;
    const ovlLabel = `ovl${oi}`;

    let src;
    if (clip.type === 'text') {
      const font = resolveFont(style.font) || defaultFont();
      if (!font) {
        fail('no system font available for text rendering',
          'install a .ttf font or set style.font to an absolute font file path');
      }
      src = await renderTextPng(projectDir, {
        text: clip.text,
        font,
        fontSize: Math.round(Number(style.fontSize) || 120),
        fontColor: style.fontColor || style.color || '#FFFFFF',
        maxWidth: Number(style.maxWidth) || Math.max(W - 160, 100),
        lineSpacing: Number(style.lineSpacing) || 0,
        align: style.align || 'left',
        box: Boolean(style.box),
        boxColor: style.boxColor,
        boxPad: Number(style.boxPad) || 24,
        canvasWidth: W,
      });
    } else {
      src = resolveAssetPath({ dir: projectDir }, clip.src);
      if (!src || !isFile(src)) {
        fail(`overlay image not found: ${clip.src}`, 'add it with shotnode add-asset, or fix the src path');
      }
    }

    const scale = Math.min(Math.max(Number(style.scale) || 1, 0.01), 10);
    const idx = addOverlayImageInput(src, dur, S);
    const pos = textPosExpressions(style, 'image');
    const fades = [];
    const fi = Number(style.fadeIn ?? 0);
    const fo = Number(style.fadeOut ?? 0);
    if (fi > 0) fades.push(`fade=t=in:st=${S.toFixed(6)}:d=${fi}:alpha=1`);
    if (fo > 0) fades.push(`fade=t=out:st=${(E - fo).toFixed(6)}:d=${fo}:alpha=1`);
    filters.push(
      `[${idx}:v]format=rgba,scale=iw*${scale}:ih*${scale}` +
      (fades.length ? `,${fades.join(',')}` : '') +
      `[${ovlLabel}]`
    );
    filters.push(
      `${prevLabel}[${ovlLabel}]overlay=x=${escExpr(pos.x)}:y=${escExpr(pos.y)}` +
      `:enable=${escExpr(`between(t,${S},${E})`)}:eof_action=pass[${outLabel}]`
    );
    prevLabel = `[${outLabel}]`;
    oi++;
  }
  // previewFps: filmstrip mode — one graph pass emits an evenly sampled frame sequence
  filters.push(`${prevLabel}${previewFps ? `fps=${previewFps}` : 'null'}[vout]`);

  // ---------- audio ----------
  if (!forPreview) {
    const audioParts = [];
    let ai = 0;
    for (const track of n.tracks) {
      if (track.kind === 'visual') {
        for (const clip of track.clips) {
          if (clip.type !== 'video' || clip.useAudio === false) continue;
          const entry = inputIndexByVisualClip.get(clip.id);
          if (!entry) continue;
          // silent sources (no audio stream) contribute nothing — skip cleanly
          if (!(await sourceHasAudio(entry.abs))) continue;
          const idx = entry.idx;
          const dur = Number(clip.duration);
          const vol = Number(clip.volume ?? 1);
          const delay = Math.round((Number(clip.start) || 0) * 1000);
          const chain = [`[${idx}:a]atrim=0:${dur.toFixed(6)}`, 'asetpts=PTS-STARTPTS'];
          if (vol !== 1) chain.push(`volume=${vol}`);
          if (delay > 0) chain.push(`adelay=delays=${delay}:all=1`);
          filters.push(chain.join(',') + `[a${ai}]`);
          audioParts.push(`[a${ai}]`);
          ai++;
        }
      } else if (track.kind === 'audio') {
        for (const clip of track.clips) {
          const idx = addAudioInput(clip.src);
          const dur = Number(clip.duration);
          const vol = Number(clip.volume ?? 1);
          const fi = Number(clip.fadeIn ?? 0);
          const fo = Number(clip.fadeOut ?? 0);
          const delay = Math.round((Number(clip.start) || 0) * 1000);
          const chain = [`[${idx}:a]atrim=0:${dur.toFixed(6)}`, 'asetpts=PTS-STARTPTS'];
          if (vol !== 1) chain.push(`volume=${vol}`);
          if (fi > 0) chain.push(`afade=t=in:st=0:d=${fi}`);
          if (fo > 0) chain.push(`afade=t=out:st=${Math.max(dur - fo, 0).toFixed(6)}:d=${fo}`);
          if (delay > 0) chain.push(`adelay=delays=${delay}:all=1`);
          filters.push(chain.join(',') + `[a${ai}]`);
          audioParts.push(`[a${ai}]`);
          ai++;
        }
      }
    }

    let audioLabel;
    if (audioParts.length === 0) {
      const idx = addLavfi(`anullsrc=r=48000:cl=stereo`);
      filters.push(`[${idx}:a]atrim=0:${TOTAL.toFixed(6)},asetpts=PTS-STARTPTS[asil]`);
      audioLabel = '[asil]';
    } else if (audioParts.length === 1) {
      audioLabel = audioParts[0];
    } else {
      filters.push(audioParts.join('') + `amix=inputs=${audioParts.length}:duration=longest:normalize=0[amix]`);
      audioLabel = '[amix]';
    }
    filters.push(`${audioLabel}atrim=0:${TOTAL.toFixed(6)},asetpts=PTS-STARTPTS[aout]`);
  }

  const filter = filters.join(';');
  return { inputArgs, filter, totalDuration: TOTAL };
}

// input index lookup for visual clip audio (populated during buildGraph)
const inputIndexByVisualClip = new Map(); // clip.id -> { idx, abs }

// audio-stream presence per source (path+mtime), so silent sources render fine
const audioPresenceCache = new Map();
async function sourceHasAudio(abs) {
  let mtime = 0;
  try { mtime = fs.statSync(abs).mtimeMs; } catch { return false; }
  const key = `${abs}:${mtime}`;
  if (audioPresenceCache.has(key)) return audioPresenceCache.get(key);
  const res = await run('ffprobe', ['-v', 'error', '-select_streams', 'a',
    '-show_entries', 'stream=codec_type', '-of', 'json', abs]);
  let has = false;
  if (res.code === 0) {
    try { has = ((JSON.parse(res.stdout).streams) || []).length > 0; } catch { has = false; }
  }
  audioPresenceCache.set(key, has);
  return has;
}

/**
 * Render a validated project to an MP4. Returns { outPath, summary }.
 */
export async function renderProject(project, doc, validated, { out, quality = 'good', onProgress } = {}) {
  const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.good;
  await ensureDir(rendersDir(project));
  const outPath = out
    ? path.resolve(out)
    : path.join(rendersDir(project), `${doc.name || 'project'}-${quality}.mp4`);

  const { inputArgs, filter, totalDuration } = await buildGraph(doc, validated, { projectDir: project.dir });

  const coreArgs = [
    ...inputArgs,
    '-filter_complex', filter,
    '-map', '[vout]', '-map', '[aout]',
    '-c:v', 'libx264', '-preset', preset.preset, '-crf', String(preset.crf),
    '-r', String(doc.fps), '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k',
    '-movflags', '+faststart',
    '-t', totalDuration.toFixed(6),
    outPath,
  ];
  const res = typeof onProgress === 'function'
    ? await runFfmpegProgress(coreArgs, totalDuration, onProgress)
    : await run('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-bitexact', ...coreArgs]);
  if (res.code !== 0) {
    fail(`ffmpeg render failed (exit ${res.code})`, `ffmpeg stderr: ${res.stderr.slice(-2000) || '(empty)'}`);
  }
  if (!isFile(outPath)) {
    fail('ffmpeg reported success but the output file is missing', 'check disk space and the renders/ directory permissions');
  }
  const summary = await probeFile(outPath);
  return { outPath, summary, quality };
}

/**
 * Extract preview frames at the given timeline seconds.
 * Returns [{ at, file }].
 */
export async function previewFrames(project, doc, validated, times) {
  await ensureDir(framesDir(project));
  const { inputArgs, filter } = await buildGraph(doc, validated, { projectDir: project.dir, forPreview: true });
  const results = [];
  for (const at of times) {
    const t = Math.max(0, Math.min(Number(at) || 0, validated.stats.durationSeconds));
    const file = path.join(framesDir(project), `frame-${String(t).replace('.', '_')}.png`);
    const args = [
      '-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-bitexact',
      ...inputArgs,
      '-filter_complex', filter,
      '-map', '[vout]',
      '-ss', String(t),
      '-frames:v', '1', '-q:v', '2',
      file,
    ];
    const res = await run('ffmpeg', args);
    if (res.code !== 0 || !isFile(file)) {
      fail(`preview frame at t=${t} failed (exit ${res.code})`, `ffmpeg stderr: ${res.stderr.slice(-1500) || '(empty)'}`);
    }
    results.push({ at: t, file });
  }
  return results;
}

/**
 * Extract an evenly sampled preview filmstrip in ONE ffmpeg pass.
 * Returns [{ at, file }] ordered by timeline time.
 */
export async function previewSequence(project, doc, validated, { maxFrames = 48 } = {}) {
  const dur = validated.stats.durationSeconds;
  if (dur <= 0) return []; // empty project — nothing to preview yet
  const n = Math.max(6, Math.min(maxFrames, Math.round(dur * 2)));
  const previewFps = Math.max(0.5, n / dur);
  const outDir = path.join(framesDir(project), 'preview');
  await ensureDir(outDir);
  // clear previous strip
  for (const f of fs.readdirSync(outDir)) {
    if (f.startsWith('f_') && f.endsWith('.png')) {
      try { fs.unlinkSync(path.join(outDir, f)); } catch { /* best effort */ }
    }
  }
  const pattern = path.join(outDir, 'f_%03d.png');
  const { inputArgs, filter } = await buildGraph(doc, validated, { projectDir: project.dir, forPreview: true, previewFps });
  const args = [
    '-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-bitexact',
    ...inputArgs,
    '-filter_complex', filter,
    '-map', '[vout]',
    '-q:v', '3',
    pattern,
  ];
  const res = await run('ffmpeg', args);
  if (res.code !== 0) {
    fail(`preview strip failed (exit ${res.code})`, `ffmpeg stderr: ${res.stderr.slice(-1500) || '(empty)'}`);
  }
  const step = dur / n;
  const files = fs.readdirSync(outDir).filter((f) => /^f_\d+\.png$/.test(f)).sort();
  return files.map((f, i) => ({
    at: Math.round(i * step * 1000) / 1000,
    file: path.join(outDir, f),
  }));
}

/**
 * Run ffmpeg with `-progress pipe:1`, streaming out_time to onProgress(0..1).
 * Returns the same { code, stdout, stderr } shape as run().
 */
function runFfmpegProgress(args, totalSeconds, onProgress) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-bitexact', '-progress', 'pipe:1', '-nostats', ...args], {
      env: { ...process.env },
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (d) => {
      stdout += d;
      if (!onProgress) return;
      for (const m of d.toString().matchAll(/out_time_us=(\d+)/g)) {
        const t = Number(m[1]) / 1e6;
        onProgress(Math.max(0, Math.min(1, t / Math.max(totalSeconds, 0.001))));
      }
    });
    child.stderr?.on('data', (d) => { stderr += d; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}

/** ffprobe a media file into a compact summary object. */
export async function probeFile(file) {
  const res = await run('ffprobe', [
    '-v', 'error',
    '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames',
    '-show_entries', 'format=duration,size,bit_rate',
    '-of', 'json', file,
  ]);
  if (res.code !== 0) {
    fail(`ffprobe failed for ${file}`, `ffprobe stderr: ${res.stderr.slice(-1000) || '(empty)'}`);
  }
  const data = JSON.parse(res.stdout);
  const video = (data.streams || []).find((s) => s.codec_type === 'video');
  const audio = (data.streams || []).find((s) => s.codec_type === 'audio');
  return {
    file,
    durationSeconds: Number(data.format?.duration) || null,
    sizeBytes: Number(data.format?.size) || null,
    video: video ? { codec: video.codec_name, width: video.width, height: video.height, fps: video.r_frame_rate } : null,
    audio: audio ? { codec: audio.codec_name } : null,
  };
}
