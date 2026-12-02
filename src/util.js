// ShotNode Studio — shared utilities (zero-dependency, Node 22+)
// Copyright 2026 ShotNode contributors. Apache-2.0.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export function newId(prefix = 'c') {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true });
}

export async function readJson(file) {
  const text = await fsp.readFile(file, 'utf8');
  return JSON.parse(text);
}

export async function writeJson(file, value) {
  await ensureDir(path.dirname(file));
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
  await fsp.writeFile(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  await fsp.rename(tmp, file);
}

export function exists(p) {
  try { fs.statSync(p); return true; } catch { return false; }
}

export function isFile(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

/**
 * Run an external binary without a shell. Resolves with
 * { code, stdout, stderr } and never throws on non-zero exit.
 */
export function run(bin, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...(opts.env || {}) },
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (d) => { stdout += d; });
    child.stderr?.on('data', (d) => { stderr += d; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}

/**
 * Human-facing error carrying a `Fix:` hint, mirroring ShotNode Studio's
 * CLI failure contract: "✗ message" then "Fix: hint", exit non-zero.
 */
export class FixableError extends Error {
  constructor(message, fix) {
    super(message);
    this.fix = fix;
  }
}

export function fail(message, fix) {
  throw new FixableError(message, fix);
}
