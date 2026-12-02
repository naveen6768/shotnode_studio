// ShotNode Studio Desktop — renderer UI logic.
// Copyright 2026 ShotNode contributors. Apache-2.0.
const D = window.shotnodeDesktop;

const state = {
  projects: [],
  cur: null,          // project name
  doc: null,
  dir: null,
  check: null,        // last validation report
  assets: [],
  frames: [],         // [{at, file}]
  sel: null,          // {ti, ci}
  lastStripAt: 0,
};

const $ = (id) => document.getElementById(id);
const fileUrl = (p) => `file://${encodeURI(p)}`;

function unwrap(res) {
  if (!res.ok) {
    const e = new Error(res.error.message);
    if (res.error.fix) e.fix = res.error.fix;
    throw e;
  }
  return res.data;
}

function toast(msg, isError = false, ms = 4200) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.toggle('error', isError);
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}

async function action(label, fn, opts = {}) {
  try {
    const r = await fn();
    if (!opts.silent) toast(`${label} ✓`);
    return r;
  } catch (e) {
    toast(`✗ ${e.message}${e.fix ? `\n\nFix: ${e.fix}` : ''}`, true, 9000);
    return null;
  }
}

// ---------- projects ----------
async function refreshProjects({ keepSelection = true } = {}) {
  state.projects = unwrap(await D.listProjects());
  const list = $('projectList');
  list.innerHTML = '';
  for (const p of [...state.projects].sort((a, b) => (b.modifiedAt || '').localeCompare(a.modifiedAt || ''))) {
    const li = document.createElement('li');
    li.innerHTML = `<b>${escapeHtml(p.name)}</b><span>${escapeHtml(p.resolution || '')} · ${p.fps ?? ''} fps</span>`;
    if (keepSelection && p.name === state.cur) li.classList.add('active');
    li.onclick = () => openProject(p.name);
    list.appendChild(li);
  }
  return state.projects;
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function openProject(name) {
  const data = unwrap(await D.openProject(name));
  state.cur = name;
  state.doc = data.doc;
  state.dir = data.dir;
  state.check = data.check;
  state.assets = data.assets;
  state.sel = null;
  state.frames = [];
  document.querySelectorAll('#projectList li').forEach((li) => li.classList.toggle('active', li.querySelector('b').textContent === name));
  renderAll();
  refreshStrip();
}

function renderAll() {
  const doc = state.doc;
  if (!doc) return;
  $('projTitle').textContent = doc.name;
  $('projMeta').textContent = `${doc.resolution.width}×${doc.resolution.height} · ${doc.fps} fps`;
  renderCheckChip(state.check);
  renderTimeline();
  renderInspector();
  renderCheckTab();
  renderAssetsTab();
}

function renderCheckChip(check) {
  const chip = $('checkChip');
  if (!check) { chip.className = 'chip idle'; chip.textContent = '—'; return; }
  const nw = check.warnings.length;
  if (check.ok) {
    chip.className = 'chip ok';
    chip.textContent = `✓ check ok${nw ? ` · ${nw} warning${nw > 1 ? 's' : ''}` : ''}`;
    chip.title = nw ? check.warnings.map((w) => `${w.path}: ${w.message}`).join('\n') : '';
  } else {
    chip.className = 'chip err';
    chip.textContent = `✗ ${check.errors.length} error${check.errors.length > 1 ? 's' : ''}${nw ? ` · ${nw} warning${nw > 1 ? 's' : ''}` : ''}`;
  }
}

// ---------- timeline ----------
function totalDuration() {
  return state.check?.stats?.durationSeconds || 0;
}

function renderTimeline() {
  const total = Math.max(totalDuration(), 1);
  const lanes = $('lanes');
  const ruler = $('ruler');
  lanes.innerHTML = '';

  const step = total <= 20 ? 1 : total <= 60 ? 5 : 10;
  ruler.innerHTML = '';
  for (let t = 0; t <= total + 0.001; t += step) {
    const tick = document.createElement('div');
    tick.className = 'tick';
    tick.style.left = `${(t / total) * 100}%`;
    tick.textContent = `${Math.round(t * 10) / 10}s`;
    ruler.appendChild(tick);
  }
  $('tlDuration').textContent = `${Math.round(total * 100) / 100}s · ${state.check?.stats?.clipCount ?? 0} clips`;

  const kinds = ['visual', 'overlay', 'audio'];
  const present = kinds.filter((k) => (state.doc.tracks || []).some((t) => t.kind === k));
  for (const kind of present) {
    const ti = state.doc.tracks.findIndex((t) => t.kind === kind);
    const track = state.doc.tracks[ti];
    const lane = document.createElement('div');
    lane.className = 'lane';
    lane.innerHTML = `<div class="lane-label">${escapeHtml(kind)} · ${escapeHtml(track.id || '')}</div><div class="lane-bg"></div>`;
    for (const [ci, clip] of (track.clips || []).entries()) {
      const el = document.createElement('div');
      const sel = state.sel && state.sel.ti === ti && state.sel.ci === ci;
      el.className = `clip c-${clip.type}${sel ? ' sel' : ''}`;
      el.style.left = `${((clip.start || 0) / total) * 100}%`;
      el.style.width = `${Math.max(((clip.duration || 0) / total) * 100, 1.2)}%`;
      const label = clip.type === 'text' ? String(clip.text || '').split('\n')[0] : (clip.src || '').split('/').pop();
      el.innerHTML = `<div class="t">${escapeHtml(label)}</div><div class="d">${clip.start}s → ${Math.round(((clip.start || 0) + (clip.duration || 0)) * 100) / 100}s</div>`;
      if (clip.transitionOut && clip.transitionOut.type) {
        el.innerHTML += `<div class="tr">⇢ ${escapeHtml(clip.transitionOut.type)} ${clip.transitionOut.duration}s</div>`;
      }
      el.onclick = () => { state.sel = { ti, ci }; renderTimeline(); renderInspector(); };
      lane.appendChild(el);
    }
    lanes.appendChild(lane);
  }
}

// ---------- inspector ----------
function renderInspector() {
  const pane = $('tab-clip');
  const doc = state.doc;
  if (!state.sel) {
    pane.innerHTML = `<h4>Clip</h4><p style="color:var(--text-dim)">Select a clip in the timeline to inspect it.</p>
      <h4>Add text</h4>${addTextFormHtml()}`;
    wireAddTextForm();
    return;
  }
  const { ti, ci } = state.sel;
  const clip = doc.tracks[ti]?.clips?.[ci];
  if (!clip) { state.sel = null; renderInspector(); return; }
  pane.innerHTML = `
    <h4>Clip · ${escapeHtml(clip.id || '')}</h4>
    <div class="insc-row"><label>Track</label><input disabled value="${escapeHtml(`${doc.tracks[ti].kind} (${ti})`)}"></div>
    <div class="insc-row"><label>Type</label><input disabled value="${escapeHtml(clip.type)}"></div>
    ${clip.type === 'text' ? `
      <div class="insc-row"><label>Text</label><textarea id="edText">${escapeHtml(clip.text)}</textarea></div>
      <div class="btnrow"><button id="btnSaveText" class="primary">Apply text</button><button id="btnDelete">Delete clip</button></div>
    ` : `
      <div class="insc-row"><label>Source</label><input disabled value="${escapeHtml(clip.src || '')}"></div>
      <div class="insc-row"><label>Timing</label><input disabled value="start ${clip.start}s · duration ${clip.duration}s"></div>
      ${clip.transitionOut ? `<div class="insc-row"><label>Transition out</label><input disabled value="${escapeHtml(`${clip.transitionOut.type} ${clip.transitionOut.duration}s`)}"></div>` : ''}
      <div class="btnrow"><button id="btnDelete" class="danger">Delete clip</button></div>
    `}
    <h4>Document</h4>
    <div class="clipjson">${escapeHtml(JSON.stringify(clip, null, 2))}</div>
  `;
  const del = $('btnDelete');
  if (del) del.onclick = () => action('Clip deleted', async () => {
    unwrap(await D.deleteClip(state.cur, ti, ci));
    state.sel = null;
    await reloadCurrent();
  });
  const save = $('btnSaveText');
  if (save) save.onclick = () => action('Text updated', async () => {
    unwrap(await D.updateText(state.cur, ti, ci, $('edText').value));
    await reloadCurrent();
  }, { silent: true });
}

function addTextFormHtml() {
  return `
    <div class="insc-row"><label>Text</label><textarea id="ntText" placeholder="Your caption"></textarea></div>
    <div class="insc-row"><label>Start (s)</label><input id="ntStart" type="number" value="0" min="0" step="0.1"></div>
    <div class="insc-row"><label>Duration (s)</label><input id="ntDur" type="number" value="2" min="0.1" step="0.1"></div>
    <div class="insc-row"><label>Size (px)</label><input id="ntSize" type="number" value="110" min="4" max="1000"></div>
    <div class="insc-row"><label>Position</label>
      <select id="ntPos">
        <option value="center" selected>center</option><option value="top">top</option><option value="bottom">bottom</option>
        <option value="top-left">top-left</option><option value="top-right">top-right</option>
        <option value="bottom-left">bottom-left</option><option value="bottom-right">bottom-right</option>
      </select>
    </div>
    <button id="btnAddText" class="primary" style="width:100%">Add text overlay</button>
  `;
}

function wireAddTextForm() {
  $('btnAddText').onclick = () => action('Text added', async () => {
    unwrap(await D.addText({
      project: state.cur,
      text: $('ntText').value,
      start: Number($('ntStart').value),
      duration: Number($('ntDur').value),
      style: { position: $('ntPos').value, fontSize: Number($('ntSize').value), fadeIn: 0.3, fadeOut: 0.3 },
    }));
    state.sel = null;
    await reloadCurrent();
  }, { silent: true });
}

function renderCheckTab() {
  const pane = $('tab-check');
  const c = state.check;
  if (!c) { pane.innerHTML = '<p style="color:var(--text-dim)">No report.</p>'; return; }
  let html = '';
  if (c.ok && c.warnings.length === 0) html += '<div class="okline">✓ check passed — render is allowed</div>';
  if (!c.ok) html += '<div class="okline" style="color:var(--err)">✗ fix these errors to enable rendering</div>';
  for (const e of c.errors) {
    html += `<div class="issue err"><b>${escapeHtml(e.path)}</b><br>${escapeHtml(e.message)}${e.fix ? `<div class="fix">Fix: ${escapeHtml(e.fix)}</div>` : ''}</div>`;
  }
  for (const w of c.warnings) {
    html += `<div class="issue warn"><b>${escapeHtml(w.path)}</b><br>${escapeHtml(w.message)}${w.fix ? `<div class="fix">Fix: ${escapeHtml(w.fix)}</div>` : ''}</div>`;
  }
  html += `<h4>Stats</h4><div class="clipjson">${escapeHtml(JSON.stringify(c.stats, null, 2))}</div>`;
  pane.innerHTML = html;
}

async function renderAssetsTab() {
  const pane = $('tab-assets');
  pane.innerHTML = `
    <button id="btnImport" class="primary" style="width:100%;margin-bottom:12px">Import media…</button>
    <div id="assetList"></div>
  `;
  const list = $('assetList');
  if (state.assets.length === 0) list.innerHTML = '<p style="color:var(--text-dim)">No assets yet. Import video, images or audio.</p>';
  for (const a of state.assets) {
    const div = document.createElement('div');
    div.className = 'asset';
    const isImg = /\.(png|jpe?g|gif)$/i.test(a.name);
    const isMedia = /\.(mp4|mov|webm|mkv|m4v)$/i.test(a.name);
    const isAudio = /\.(wav|mp3|m4a|aac|flac)$/i.test(a.name);
    div.innerHTML = `
      ${isImg ? `<img src="${fileUrl(a.path)}">` : ''}
      <div class="nm">${escapeHtml(a.name)}${a.probe ? `<div class="probe">${a.probe.durationSeconds}s${a.probe.video ? ` · ${a.probe.video.width}×${a.probe.video.height}` : ''}</div>` : ''}</div>
      <button data-act="add">Add</button>
    `;
    div.querySelector('[data-act="add"]').onclick = () => action(`${a.name} added to timeline`, async () => {
      const dur = Math.round((a.probe?.durationSeconds || 3) * 100) / 100;
      if (isMedia) {
        unwrap(await D.addClip(state.cur, 'visual', { type: 'video', src: `assets/${a.name}`, duration: dur }));
      } else if (isAudio) {
        unwrap(await D.addClip(state.cur, 'audio', { type: 'audio', src: `assets/${a.name}`, start: 0, duration: dur }));
      } else if (isImg) {
        unwrap(await D.addClip(state.cur, 'visual', { type: 'image', src: `assets/${a.name}`, duration: 3 }));
      } else {
        throw new Error(`unsupported asset type: ${a.name}`);
      }
      await reloadCurrent();
    }, { silent: true });
    list.appendChild(div);
  }
  $('btnImport').onclick = async () => {
    const r = await action('Imported', () => D.addAssetDialog(state.cur).then(unwrap), { silent: true });
    if (r && r.added.length) {
      for (const item of r.added) toast(`imported ${item.asset}${item.probe ? ` · ${item.probe.durationSeconds}s` : ''}`);
      await reloadCurrent();
    }
  };
}

// ---------- preview ----------
async function refreshStrip() {
  if (!state.cur) return;
  const strip = $('strip');
  // clear stale frame from any previously open project before extracting
  $('frameView').removeAttribute('src');
  $('frameView').style.visibility = 'hidden';
  $('frameAt').classList.add('hidden');
  strip.innerHTML = '<div class="strip-hint">extracting preview…</div>';
  try {
    const data = unwrap(await D.previewSequence(state.cur));
    state.frames = data.frames;
    if (data.frames.length === 0) {
      strip.innerHTML = '<div class="strip-hint">add clips to the timeline to see the preview</div>';
      $('emptyState').classList.remove('hidden');
      return;
    }
    strip.innerHTML = '';
    for (const [i, f] of data.frames.entries()) {
      const img = document.createElement('img');
      img.src = fileUrl(f.file);
      img.title = `${f.at}s`;
      img.onclick = () => showFrame(i);
      strip.appendChild(img);
    }
    showFrame(Math.floor(data.frames.length / 2));
    $('emptyState').classList.add('hidden');
  } catch (e) {
    strip.innerHTML = `<div class="strip-hint">preview unavailable — ${escapeHtml(e.message)}</div>`;
    $('emptyState').classList.add('hidden');
  }
}

function showFrame(i) {
  const f = state.frames[i];
  if (!f) return;
  $('frameView').src = fileUrl(f.file);
  $('frameView').style.visibility = 'visible';
  $('frameAt').textContent = `${f.at}s`;
  $('frameAt').classList.remove('hidden');
  document.querySelectorAll('#strip img').forEach((img, j) => img.classList.toggle('sel', j === i));
}

// ---------- render ----------
async function doRender() {
  const quality = $('quality').value;
  const btn = $('btnRender');
  btn.disabled = true;
  $('progressWrap').classList.remove('hidden');
  $('progressBar').style.width = '0%';
  $('progressLabel').textContent = '0%';
  try {
    const r = unwrap(await D.render(state.cur, quality));
    $('progressBar').style.width = '100%';
    $('progressLabel').textContent = 'done';
    $('lastRender').innerHTML = `<a id="lrLink">${escapeHtml(r.output.split('/').pop())}</a> · ${r.summary.durationSeconds}s`;
    $('lrLink').onclick = () => D.openPath(r.output);
    toast(`rendered ${r.summary.durationSeconds}s ${r.summary.video.width}×${r.summary.video.height} ${r.summary.video.codec}/${r.summary.audio?.codec || '—'}\n${r.output}`);
    if (r.warnings?.length) toast(`rendered — warnings: ${r.warnings.map((w) => w.message).join('; ')}`, false, 8000);
  } catch (e) {
    toast(`✗ ${e.message}${e.fix ? `\n\nFix: ${e.fix}` : ''}`, true, 9000);
  } finally {
    btn.disabled = false;
    setTimeout(() => $('progressWrap').classList.add('hidden'), 2500);
  }
}

// ---------- reload after mutations ----------
async function reloadCurrent() {
  if (!state.cur) return;
  const data = unwrap(await D.openProject(state.cur));
  state.doc = data.doc;
  state.check = data.check;
  state.assets = data.assets;
  renderAll();
  refreshStrip();
}

// ---------- wiring ----------
function switchTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.tabpane').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
}

window.addEventListener('DOMContentLoaded', async () => {
  $('appVersion').textContent = `v${unwrap(await D.version())} · desktop`;
  $('btnRender').onclick = doRender;
  $('btnNew').onclick = () => $('dlgNew').showModal();
  $('npCancel').onclick = () => $('dlgNew').close();
  $('npCreate').onclick = async () => {
    const name = $('npName').value.trim();
    if (!name) { toast('✗ give the project a descriptive name (never blank)', true); return; }
    const r = await action('Project created', () =>
      D.createProject({ name, orientation: $('npOrient').value, fps: Number($('npFps').value) }).then(unwrap), { silent: true });
    if (r) {
      $('dlgNew').close();
      $('npName').value = '';
      await refreshProjects();
      await openProject(name);
    }
  };
  document.querySelectorAll('.tab').forEach((t) => { t.onclick = () => switchTab(t.dataset.tab); });
  D.onProgress((p) => {
    if (p.kind === 'render') {
      $('progressBar').style.width = `${Math.round(p.frac * 100)}%`;
      $('progressLabel').textContent = `${Math.round(p.frac * 100)}%`;
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' || e.key === 'Delete') {
      if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      if (state.sel) {
        action('Clip deleted', async () => {
          unwrap(await D.deleteClip(state.cur, state.sel.ti, state.sel.ci));
          state.sel = null;
          await reloadCurrent();
        });
      }
    }
  });

  await refreshProjects({ keepSelection: false });
  const sorted = [...state.projects].sort((a, b) => (b.modifiedAt || '').localeCompare(a.modifiedAt || ''));
  if (sorted.length) await openProject(sorted[0].name);
});
