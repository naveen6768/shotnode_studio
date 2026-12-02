// ShotNode Studio — deterministic text rasterizer (Python + Pillow, wheel-only).
// Copyright 2026 ShotNode contributors. Apache-2.0.
//
// Text overlays are rendered to tightly-cropped transparent RGBA PNGs and
// composited by FFmpeg like any image overlay. This removes any dependency on
// an ffmpeg build with freetype/drawtext (notably missing from Homebrew's
// ffmpeg 9.x formula) and eliminates filter-escaping issues entirely.
//
// Setup: bash tools/setup_text_tool.sh  (installs Pillow into ~/.shotnode/pylibs)

import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { run, isFile, ensureDir, FixableError } from './util.js';

const TEXT_TOOL_ASAR = fileURLToPath(new URL('../tools/text_to_png.py', import.meta.url));
// When packaged, the module path lives inside app.asar — python3 cannot read
// asar archives, so remap to electron-builder's unpacked copy.
const TEXT_TOOL = TEXT_TOOL_ASAR.includes('app.asar')
  ? (() => {
      const unpacked = TEXT_TOOL_ASAR.replace('app.asar', 'app.asar.unpacked');
      return isFile(unpacked) ? unpacked : TEXT_TOOL_ASAR;
    })()
  : TEXT_TOOL_ASAR;

export function pyLibsDir() {
  return process.env.SHOTNODE_PYLIBS || path.join(os.homedir(), '.shotnode', 'pylibs');
}

function pythonBin() {
  return process.env.SHOTNODE_PYTHON || 'python3';
}

/** Verify the text tool is usable. Returns { ok, detail, fix? }. */
export async function checkTextTool() {
  const env = { PYTHONPATH: pyLibsDir() };
  const res = await run(pythonBin(), ['-c', 'from PIL import Image; print(Image.__version__)'], { env });
  if (res.code === 0) {
    return { ok: true, detail: `Pillow ${res.stdout.trim()} via ${pythonBin()} (PYTHONPATH=${pyLibsDir()})` };
  }
  return {
    ok: false,
    detail: 'Pillow not importable — text overlays cannot render',
    fix: 'run: bash tools/setup_text_tool.sh',
  };
}

/**
 * Render a text clip to a cached transparent PNG.
 * spec: { text, font, fontSize, fontColor, maxWidth, lineSpacing, align, box, boxColor, boxPad, canvasWidth }
 * Returns the absolute PNG path.
 */
export async function renderTextPng(projectDir, spec) {
  const key = crypto.createHash('sha1').update(JSON.stringify(spec)).digest('hex').slice(0, 16);
  const cacheDir = path.join(projectDir, 'frames', '.text-cache');
  await ensureDir(cacheDir);
  const outFile = path.join(cacheDir, `text-${key}.png`);
  if (isFile(outFile)) return outFile;

  const textFile = path.join(cacheDir, `text-${key}.txt`);
  const { writeFile } = await import('node:fs/promises');
  await writeFile(textFile, String(spec.text ?? ''), 'utf8');

  const tool = await checkTextTool();
  if (!tool.ok) {
    throw new FixableError(tool.detail, tool.fix);
  }

  const args = [
    TEXT_TOOL,
    '--text-file', textFile,
    '--font', String(spec.font),
    '--size', String(spec.fontSize),
    '--color', String(spec.fontColor),
    '--max-width', String(spec.maxWidth || 0),
    '--line-spacing', String(spec.lineSpacing || 0),
    '--align', String(spec.align || 'left'),
    '--out', outFile,
  ];
  if (spec.box) {
    args.push('--box', String(spec.boxColor || '#000000B3'), '--box-pad', String(spec.boxPad ?? 24));
  }
  const res = await run(pythonBin(), args, { env: { PYTHONPATH: pyLibsDir() } });
  if (res.code !== 0 || !isFile(outFile)) {
    throw new FixableError(
      `text rasterizer failed (exit ${res.code})`,
      `stderr: ${res.stderr.slice(-800) || '(empty)'} — verify with: python3 tools/text_to_png.py --help`,
    );
  }
  return outFile;
}
