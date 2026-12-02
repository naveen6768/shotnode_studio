// ShotNode Studio — project validator (the `check` gate).
// Copyright 2026 ShotNode contributors. Apache-2.0.
//
// Every mutation path (CLI apply, MCP apply_patch/add_*) must run this
// before saving. Renders are only allowed on projects that pass check.

import { isFile } from './util.js';
import { resolveAssetPath } from './project.js';
import { resolveFont } from './fonts.js';

export const TRANSITIONS = [
  'fade', 'fadeblack', 'fadewhite', 'wipeleft', 'wiperight', 'wipeup', 'wipedown',
  'slideleft', 'slideright', 'slideup', 'slidedown', 'circleopen', 'circleclose',
  'radial', 'smoothleft', 'smoothright', 'smoothup', 'smoothdown', 'pixelize',
  'diagtl', 'diagtr', 'diagbl', 'diagbr', 'hblur', 'zoomin', 'squeezev', 'squeezeh',
];

export const TRANSITION_ALIASES = {
  dissolve: 'fade',
  crossfade: 'fade',
  cut: null, // null = hard cut, no xfade
};

export const TRACK_KINDS = ['visual', 'overlay', 'audio'];
export const VISUAL_TYPES = ['video', 'image'];
export const OVERLAY_TYPES = ['text', 'image'];
export const AUDIO_TYPES = ['audio'];

function num(v) { return typeof v === 'number' && Number.isFinite(v); }

/**
 * Validate a project document. `projectDir` enables asset existence checks.
 * Returns { ok, errors, warnings, stats, normalized } where normalized
 * carries computed timing info used by the renderer.
 */
export function validate(doc, { projectDir } = {}) {
  const errors = [];
  const warnings = [];
  const where = (p, why, fix) => errors.push({ code: 'invalid', path: p, message: why, fix });

  const resolution = doc.resolution || {};
  const width = Number(resolution.width);
  const height = Number(resolution.height);
  const fps = Number(doc.fps);
  if (!Number.isInteger(width) || width < 16 || width > 7680) {
    where('/resolution/width', `width ${resolution.width} is not an integer in [16, 7680]`,
      'use e.g. 1920x1080 for landscape or 1080x1920 for vertical');
  }
  if (!Number.isInteger(height) || height < 16 || height > 7680) {
    where('/resolution/height', `height ${resolution.height} is not an integer in [16, 7680]`,
      'use e.g. 1920x1080 for landscape or 1080x1920 for vertical');
  }
  if (!Number.isInteger(fps) || fps < 1 || fps > 120) {
    where('/fps', `fps ${doc.fps} is not an integer in [1, 120]`, 'use 24, 30 or 60');
  }
  if (doc.background !== undefined && !/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$|^black$|^white$/.test(String(doc.background))) {
    where('/background', `background "${doc.background}" is not #RRGGBB, #RRGGBBAA, black or white`,
      'example: "#101014"');
  }
  if (!Array.isArray(doc.tracks)) {
    where('/tracks', 'tracks must be an array', 'start from: [{ "id": "t_visual", "kind": "visual", "clips": [] }]');
  }

  const tracks = Array.isArray(doc.tracks) ? doc.tracks : [];
  const visualTracks = tracks.filter((t) => t && t.kind === 'visual');
  if (visualTracks.length > 1) {
    where('/tracks', `found ${visualTracks.length} visual tracks`,
      'ShotNode v1 composites exactly one base visual track; put everything else on overlay tracks');
  }

  const clipIds = new Set();
  const normalized = { tracks: [], totalDuration: 0, clipCount: 0, assets: [] };

  for (let ti = 0; ti < tracks.length; ti++) {
    const track = tracks[ti];
    const tp = `/tracks/${ti}`;
    if (!track || typeof track !== 'object') { where(tp, 'track must be an object'); continue; }
    if (!TRACK_KINDS.includes(track.kind)) {
      where(`${tp}/kind`, `unknown track kind "${track.kind}"`, `use one of: ${TRACK_KINDS.join(', ')}`);
      continue;
    }
    if (!track.id || typeof track.id !== 'string') {
      where(`${tp}/id`, 'track.id must be a non-empty string', 'e.g. "t_visual"');
    }
    if (!Array.isArray(track.clips)) {
      where(`${tp}/clips`, 'track.clips must be an array', 'start with []');
      continue;
    }

    const nTrack = { id: track.id || `t${ti}`, kind: track.kind, clips: [] };
    let prev = null; // { start, duration, transitionOut }

    for (let ci = 0; ci < track.clips.length; ci++) {
      const clip = track.clips[ci];
      const cp = `${tp}/clips/${ci}`;
      if (!clip || typeof clip !== 'object') { where(cp, 'clip must be an object'); continue; }
      normalized.clipCount++;

      const cid = clip.id;
      if (!cid || typeof cid !== 'string') {
        where(`${cp}/id`, 'clip.id must be a non-empty string', 'stable ids keep the project editable; e.g. "c_intro"');
      } else if (clipIds.has(cid)) {
        where(`${cp}/id`, `duplicate clip id "${cid}"`, 'clip ids must be unique across the whole project');
      } else {
        clipIds.add(cid);
      }

      const start = Number(clip.start);
      const duration = Number(clip.duration);
      if (!num(start) || start < 0) {
        where(`${cp}/start`, `start ${clip.start} must be a number >= 0`, 'e.g. 0');
      }
      if (!num(duration) || duration <= 0) {
        where(`${cp}/duration`, `duration ${clip.duration} must be a number > 0`, 'e.g. 3.5');
      }

      // type + asset checks
      const type = clip.type;
      if (track.kind === 'visual') {
        if (!VISUAL_TYPES.includes(type)) {
          where(`${cp}/type`, `visual clips must be ${VISUAL_TYPES.join(' or ')}, got "${type}"`,
            'move text to an overlay track');
        }
      } else if (track.kind === 'overlay') {
        if (!OVERLAY_TYPES.includes(type)) {
          where(`${cp}/type`, `overlay clips must be ${OVERLAY_TYPES.join(' or ')}, got "${type}"`,
            'video clips belong on the visual track');
        }
      } else if (track.kind === 'audio') {
        if (!AUDIO_TYPES.includes(type)) {
          where(`${cp}/type`, `audio clips must be "${AUDIO_TYPES[0]}", got "${type}"`);
        }
      }

      let absSrc = null;
      if (type === 'video' || type === 'image' || type === 'audio') {
        if (!clip.src) {
          where(`${cp}/src`, `${type} clip is missing "src"`, 'e.g. "assets/intro.mp4"');
        } else {
          absSrc = resolveAssetPath({ dir: projectDir }, clip.src);
          if (projectDir && !isFile(absSrc)) {
            where(`${cp}/src`, `asset file not found: ${clip.src}`,
              'add it first: shotnode add-asset <project> <file>, or fix the path (relative paths resolve from the project dir)');
          }
        }
        if (absSrc) normalized.assets.push(clip.src);
      }
      if (type === 'text' && (typeof clip.text !== 'string' || clip.text.trim() === '')) {
        where(`${cp}/text`, 'text clip needs non-empty "text"');
      }

      // transitions (visual track only)
      if (track.kind === 'visual' && clip.transitionOut !== undefined && clip.transitionOut !== null) {
        const tr = clip.transitionOut;
        const tpath = `${cp}/transitionOut`;
        if (typeof tr === 'string') {
          // allow shorthand "fade" → { type: "fade" }
          clip.transitionOut = { type: tr, duration: 0.5 };
        }
        const trType = clip.transitionOut.type;
        if (trType === 'cut') {
          clip.transitionOut = null; // hard cut
        } else if (!TRANSITIONS.includes(trType) && !(trType in TRANSITION_ALIASES)) {
          where(tpath, `unknown transition "${trType}"`,
            `supported: ${TRANSITIONS.join(', ')} (aliases: dissolve→fade, crossfade→fade, cut)`);
        } else if (trType in TRANSITION_ALIASES) {
          clip.transitionOut.type = TRANSITION_ALIASES[trType];
          if (TRANSITION_ALIASES[trType] === null) clip.transitionOut = null;
        }
        if (clip.transitionOut) {
          const td = Number(clip.transitionOut.duration ?? 0.5);
          if (!num(td) || td <= 0 || td > 5) {
            where(`${tpath}/duration`, `transition duration ${clip.transitionOut.duration} must be in (0, 5]`, 'e.g. 0.5');
          }
        }
      }

      // volume sanity
      if (num(clip.volume) && (clip.volume < 0 || clip.volume > 2)) {
        where(`${cp}/volume`, `volume ${clip.volume} outside [0, 2]`, '1 = source loudness; 0 = muted');
      }

      // text style sanity
      if (type === 'text' && clip.style && num(clip.style.fontSize) && (clip.style.fontSize < 4 || clip.style.fontSize > 1000)) {
        where(`${cp}/style/fontSize`, `fontSize ${clip.style.fontSize} outside [4, 1000]`);
      }
      if (type === 'text' && clip.style && clip.style.font) {
        const resolved = resolveFont(clip.style.font);
        if (!resolved) {
          warnings.push({
            code: 'font_fallback',
            path: `${cp}/style/font`,
            message: `font "${clip.style.font}" not resolvable on this machine; using the default font`,
            fix: 'pass an absolute path to a .ttf/.otf/.ttc, or drop style.font to use the platform default',
          });
        }
      }

      // contiguity on the visual track (transitions consume overlap)
      if (track.kind === 'visual' && num(start) && num(duration)) {
        if (prev) {
          const trDur = prev.transitionOut ? Number(prev.transitionOut.duration ?? 0.5) : 0;
          const expected = prev.start + prev.duration - trDur;
          if (Math.abs(start - expected) > 1e-6) {
            where(`${cp}/start`, `visual clip starts at ${start} but must start at ${expected} to stay contiguous`,
              prev.transitionOut
                ? `with a ${trDur}s "${prev.transitionOut.type}" transitionOut on clip "${prev.id}", the next clip overlaps by the transition length: start = ${prev.start} + ${prev.duration} - ${trDur}`
                : `hard cut: next clip starts exactly at ${prev.start} + ${prev.duration}`);
          }
        }
        prev = { id: cid || `${tp}`, start, duration, transitionOut: clip.transitionOut || null };
        const end = start + duration;
        if (end > normalized.totalDuration) normalized.totalDuration = end;
      } else if ((track.kind === 'overlay' || track.kind === 'audio') && num(start) && num(duration)) {
        const end = start + duration;
        if (end > normalized.totalDuration) normalized.totalDuration = end;
      }

      nTrack.clips.push({
        ...clip,
        start: num(start) ? start : 0,
        duration: num(duration) ? duration : 0,
        transitionOut: clip.transitionOut ?? null,
      });
    }

    normalized.tracks.push(nTrack);
  }

  // visual track must define the timeline when present
  const vis = normalized.tracks.find((t) => t.kind === 'visual');
  if (vis && vis.clips.length === 0 && normalized.clipCount > 0) {
    warnings.push({
      code: 'empty_visual_track',
      path: '/tracks',
      message: 'the visual track has no clips; nothing will render',
      fix: 'add a video or image clip, or remove the empty visual track',
    });
  }
  if (!vis) {
    warnings.push({
      code: 'no_visual_track',
      path: '/tracks',
      message: 'no visual track: render will produce black video for the computed duration',
      fix: 'add a visual track with clips for real content',
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      durationSeconds: Math.round(normalized.totalDuration * 1000) / 1000,
      clipCount: normalized.clipCount,
      trackCount: tracks.length,
      assets: normalized.assets,
      resolution: `${width}x${height}`,
      fps,
    },
    normalized,
  };
}
