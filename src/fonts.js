// ShotNode Studio — font resolution for deterministic drawtext rendering.
// Copyright 2026 ShotNode contributors. Apache-2.0.

import { isFile } from './util.js';

// Ordered candidates per platform. First existing file wins, so the same
// project renders with the same font class on the same OS deterministically.
const CANDIDATES = [
  // macOS
  '/System/Library/Fonts/SFNS.ttf',
  '/System/Library/Fonts/supplemental/Arial.ttf',
  '/System/Library/Fonts/Helvetica.ttc',
  '/System/Library/Fonts/Supplemental/Arial.ttf',
  // Linux (VM/CI)
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  // Windows (Git Bash / WSL paths are handled by callers passing absolute paths)
  'C:/Windows/Fonts/arial.ttf',
  'C:/Windows/Fonts/segoeui.ttf',
];

const FAMILY_MAP = {
  'sf': '/System/Library/Fonts/SFNS.ttf',
  'sf pro': '/System/Library/Fonts/SFNS.ttf',
  'system': '/System/Library/Fonts/SFNS.ttf',
  'arial': '/System/Library/Fonts/supplemental/Arial.ttf',
  'helvetica': '/System/Library/Fonts/Helvetica.ttc',
  'dejavu': '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  'dejavu sans': '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  'segoe': 'C:/Windows/Fonts/segoeui.ttf',
  'segoe ui': 'C:/Windows/Fonts/segoeui.ttf',
};

export function defaultFont() {
  for (const p of CANDIDATES) {
    if (isFile(p)) return p;
  }
  return null;
}

/**
 * Resolve a style.font value to an absolute font file path.
 * Accepts: absolute path to a ttf/otf/ttc, or a known family name.
 * Returns null when nothing resolvable (caller downgrades to default).
 */
export function resolveFont(styleFont) {
  if (!styleFont) return defaultFont();
  const asPath = String(styleFont);
  if (isFile(asPath)) return asPath;
  const mapped = FAMILY_MAP[String(styleFont).toLowerCase()];
  if (mapped && isFile(mapped)) return mapped;
  return null;
}
