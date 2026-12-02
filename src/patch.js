// ShotNode Studio — JSON Patch subset applier (RFC 6901 pointers).
// Copyright 2026 ShotNode contributors. Apache-2.0.
//
// This is the desktop twin of the ShotNode mobile editor's timeline patch
// protocol (EditorTimelinePatchApplier): agents describe edits as patch
// operations, and projects only change through validated patch application.
//
// Supported ops: add | remove | replace | move | copy | test.
// Pointer escapes: "~1" = "/", "~0" = "~". Path "-" appends to an array.

import { fail } from './util.js';

function parsePointer(pointer) {
  if (typeof pointer !== 'string') fail('patch path must be a string');
  if (pointer === '') return []; // whole document
  if (!pointer.startsWith('/')) {
    fail(`invalid JSON pointer "${pointer}"`, 'paths must start with "/" (e.g. "/tracks/0/clips/-")');
  }
  const tokens = pointer
    .slice(1)
    .split('/')
    .map((t) => t.replace(/~1/g, '/').replace(/~0/g, '~'));
  return tokens;
}

function getAt(doc, tokens) {
  let node = doc;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (Array.isArray(node)) {
      if (t === '-') throw new Error(`pointer "-" is only valid for add, at ${tokens.slice(0, i).join('/')}`);
      const idx = Number(t);
      if (!Number.isInteger(idx) || idx < 0 || idx >= node.length) {
        throw new Error(`array index out of range at "${tokens.slice(0, i + 1).join('/')}" (len ${node.length})`);
      }
      node = node[idx];
    } else if (node && typeof node === 'object') {
      if (!(t in node)) throw new Error(`missing key "${tokens.slice(0, i + 1).join('/')}"`);
      node = node[t];
    } else {
      throw new Error(`cannot descend into scalar at "${tokens.slice(0, i).join('/')}"`);
    }
  }
  return node;
}

function getParent(doc, tokens) {
  if (tokens.length === 0) throw new Error('cannot use the document root here');
  return getAt(doc, tokens.slice(0, -1));
}

function setAt(doc, tokens, value, { append = false } = {}) {
  const parent = getParent(doc, tokens);
  const last = tokens[tokens.length - 1];
  if (Array.isArray(parent)) {
    if (append || last === '-') { parent.push(value); return; }
    const idx = Number(last);
    if (!Number.isInteger(idx) || idx < 0 || idx > parent.length) {
      throw new Error(`array index out of range for set at "/${tokens.join('/')}"`);
    }
    parent.splice(idx, 0, value);
    return;
  }
  if (parent && typeof parent === 'object') { parent[last] = value; return; }
  throw new Error(`cannot set "${tokens.join('/')}" on a scalar`);
}

function removeAt(doc, tokens) {
  const parent = getParent(doc, tokens);
  const last = tokens[tokens.length - 1];
  if (Array.isArray(parent)) {
    const idx = Number(last);
    if (!Number.isInteger(idx) || idx < 0 || idx >= parent.length) {
      throw new Error(`array index out of range for remove at "/${tokens.join('/')}"`);
    }
    const [removed] = parent.splice(idx, 1);
    return removed;
  }
  if (parent && typeof parent === 'object') {
    if (!(last in parent)) throw new Error(`missing key "${tokens.join('/')}" for remove`);
    const removed = parent[last];
    delete parent[last];
    return removed;
  }
  throw new Error(`cannot remove "${tokens.join('/')}" from a scalar`);
}

function deepClone(v) {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

export const SUPPORTED_OPS = ['add', 'remove', 'replace', 'move', 'copy', 'test'];

/**
 * Apply a JSON Patch array to `doc` (in place). Throws FixableError with a
 * precise message on the first invalid operation. Returns the mutated doc.
 */
export function applyPatch(doc, patch) {
  if (!Array.isArray(patch)) {
    fail('patch must be an array of operations',
      'example: [{ "op": "add", "path": "/tracks/-", "value": { "id": "t1", "kind": "visual", "clips": [] } }]');
  }
  for (let i = 0; i < patch.length; i++) {
    const op = patch[i];
    const where = `patch[${i}]`;
    if (!op || typeof op !== 'object' || typeof op.op !== 'string') {
      fail(`${where}: missing "op"`, `supported ops: ${SUPPORTED_OPS.join(', ')}`);
    }
    if (!SUPPORTED_OPS.includes(op.op)) {
      fail(`${where}: unsupported op "${op.op}"`, `supported ops: ${SUPPORTED_OPS.join(', ')}`);
    }
    const tokens = parsePointer(op.path);
    try {
      switch (op.op) {
        case 'add': {
          if (!('value' in op)) throw new Error('add requires "value"');
          const append = Array.isArray(getParent(doc, tokens)) && op.path.endsWith('/-');
          setAt(doc, tokens, deepClone(op.value), { append });
          break;
        }
        case 'replace': {
          if (!('value' in op)) throw new Error('replace requires "value"');
          getAt(doc, tokens); // must exist
          removeAt(doc, tokens);
          setAt(doc, tokens, deepClone(op.value));
          break;
        }
        case 'remove': {
          removeAt(doc, tokens);
          break;
        }
        case 'move': {
          const from = parsePointer(op.from);
          getAt(doc, from);
          const value = removeAt(doc, from);
          const append = Array.isArray(getParent(doc, tokens)) && op.path.endsWith('/-');
          setAt(doc, tokens, value, { append });
          break;
        }
        case 'copy': {
          const from = parsePointer(op.from);
          const value = deepClone(getAt(doc, from));
          const append = Array.isArray(getParent(doc, tokens)) && op.path.endsWith('/-');
          setAt(doc, tokens, value, { append });
          break;
        }
        case 'test': {
          const actual = getAt(doc, tokens);
          if (JSON.stringify(actual) !== JSON.stringify(op.value)) {
            throw new Error(`test failed at "${op.path}"`);
          }
          break;
        }
      }
    } catch (err) {
      fail(`${where} (${op.op} ${op.path}): ${err.message}`,
        'read the exact document with shotnode inspect --json, then recompute indices (paths are zero-based)');
    }
  }
  return doc;
}
