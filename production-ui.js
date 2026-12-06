/* Production UI. Project/preset data is local, never sent to a server. */
const PROD_KEYS = {
  auto: 'ves68-autosave',
  presets: 'ves68-presets',
  history: 'ves68-export-history',
  matching: 'ves68-match',
};
function stored(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function store(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
function askText(label) {
  return new Promise((resolve) => {
    const dialog = el('dialog', 'cue-editor text-input-dialog');
    const title = el('h3', '', label);
    const input = el('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.placeholder = 'Enter a name';
    const actions = el('div', 'text-input-actions');
    const cancel = button(actions, 'Cancel', () => finish(null));
    const save = button(actions, 'Save', () => finish(input.value.trim() || null));
    save.classList.add('primary');
    dialog.append(title, input, actions);
    document.body.append(dialog);
    let settled = false;
    function finish(value) {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      resolve(value);
    }
    dialog.addEventListener(
      'cancel',
      (event) => {
        event.preventDefault();
        finish(null);
      },
      { once: true },
    );
    dialog.showModal();
    input.focus();
  });
}
function projectData(src = d) {
  const p = structuredClone(src);
  for (const k of [
    'meta',
    'output',
    'testOutput',
    'encoder',
    'recommendedQuality',
    'watermarkOffset',
    'watermarkDuration',
  ])
    delete p[k];
  return p;
}
function projectManifest(src = d) {
  return { format: 'encoder-studio-project', schema: 1, project: projectData(src) };
}
let autoTimer,
  autosaveLast = '',
  restoringProject = false,
  queueJobs = [],
  batchLabel = '';
function autoSave() {
  if (restoringProject || !d.video || busy) return;
  try {
    const m = projectManifest();
    let text = JSON.stringify(m);
    if (text !== autosaveLast) {
      try {
        localStorage.setItem(PROD_KEYS.auto, text);
      } catch {}
      autosaveLast = text;
      api.autoSave(m).catch((e) => {
        autosaveLast = '';
        status('Auto-save failed: ' + e.message);
      });
    }
  } catch (e) {
    status('Auto-save failed: ' + e.message);
  }
}
function scheduleAutoSave() {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(autoSave, 500);
}
function recordExport(job, state, result, error) {
  try {
    let h = stored(PROD_KEYS.history, []);
    h.unshift({
      at: new Date().toISOString(),
      state,
      source: job.video,
      output: job.output || null,
      verification: job.verification,
      mode: job.mode,
      encoder: result?.encoder || job.encoder || 'CPU / fallback',
      bytes: result?.size ?? null,
      report: result?.report ?? null,
      error: error ? String(error).slice(-20000) : null,
    });
    store(PROD_KEYS.history, h.slice(0, 200));
  } catch (e) {
    console.warn('History not saved', e);
  }
}
async function hydrateFonts(p) {
  const styles = [
    p.sub,
    p.text,
    ...Object.keys(p.extra).map((k) => p[k]),
    ...p.cues.map((c) => c.style),
    ...p.tracks.flatMap((t) => [t.style, ...t.cues.map((c) => c.style)]),
  ].filter(Boolean);
  let fonts = new Map();
  for (const l of styles) {
    if (!l.fontPath) {
      delete l.previewFont;
      continue;
    }
    let f = fonts.get(l.fontPath);
    if (!f) {
      f = await api.font(l.fontPath);
      let face = new FontFace(
        f.alias,
        Uint8Array.from(atob(f.data), (x) => x.charCodeAt(0)),
      );
      await face.load();
      document.fonts.add(face);
      fonts.set(l.fontPath, f);
    }
    l.previewFont = f.alias;
    l.font = f.family;
  }
}
function metadata(m) {
  let v = m.streams.find((x) => x.codec_type === 'video' && !x.disposition?.attached_pic);
  if (!v) throw Error('No video stream');
  let duration = Number(v.duration || m.format.duration),
    bytes = Number(m.format.size);
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(bytes) || bytes <= 0)
    throw Error('Invalid video metadata');
  return {
    w: v.width,
    h: v.height,
    duration,
    bytes,
    audioRate: m.streams
      .filter((x) => x.codec_type === 'audio')
      .reduce((a, x) => a + Number(x.bit_rate || 192000), 0),
  };
}
async function loadProject(p) {
  if (!p || busy) return false;
  restoringProject = true;
  try {
    let meta = p.video ? metadata(await api.probe(p.video)) : null;
    await hydrateFonts(p);
    let url = p.video ? await api.media(p.video) : '';
    pause();
    for (const k of Object.keys(d.extra)) delete d[k];
    Object.assign(d, p, {
      meta,
      output: '',
      encoder: null,
      recommendedQuality: 18,
      time: Math.max(0, Math.min(p.time || 0, meta?.duration || 0)),
    });
    tab = 'sub';
    pendingSeek = null;
    lastCue = null;
    wantedKey = null;
    paintedKey = null;
    mediaOK = false;
    editHistory = [snapshot()];
    future = [];
    if (meta) {
      $('filename').textContent = base(d.video);
      $('meta').textContent = `${meta.w} × ${meta.h} · ${(meta.bytes / 1e6).toFixed(1)} MB`;
      $('seek').max = meta.duration;
      const t = d.time;
      video.addEventListener(
        'loadedmetadata',
        () => {
          if (mediaOK || video.readyState >= 1) {
            try {
              video.currentTime = t;
            } catch {}
          }
        },
        { once: true },
      );
      video.src = url;
      video.load();
      $('empty').textContent = 'Loading project video…';
      $('empty').style.display = 'grid';
    } else {
      video.removeAttribute('src');
      video.load();
      $('filename').textContent = 'No video selected';
      $('meta').textContent = '—';
      $('empty').textContent = 'Open a video to get started';
      $('empty').style.display = 'grid';
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    }
    syncTime();
    inspector();
    layers();
    layout();
    updateHistoryButtons();
    schedule();
    status('Project restored');
    return true;
  } finally {
    restoringProject = false;
    scheduleAutoSave();
  }
}
function presetManifest(kind) {
  let p = projectData();
  p.video = '';
  p.time = 0;
  p.cues = [];
  p.tracks = [];
  if (kind === 'watermark') {
    p.sub = style(0.5, 0.91, 48);
    p.mode = 'source';
    p.verification = 'fast';
    p.codec = 'hevc';
    p.nameMode = 'default';
    p.target = 500;
    p.gpu = true;
    p.autoQuality = true;
  }
  return { format: 'encoder-studio-project', schema: 1, project: p };
}
async function applyPreset(item) {
  let p = await api.projectRestore(item.data);
  if (!p) return;
  await hydrateFonts(p);
  commitHistory();
  for (const k of Object.keys(d.extra)) delete d[k];
  d.extra = p.extra;
  d.logo = p.logo;
  d.text = p.text;
  for (const k of Object.keys(p.extra)) d[k] = p[k];
  if (item.kind === 'global') {
    d.sub = p.sub;
    d.sub.enabled = d.cues.length > 0 && p.sub.enabled;
    for (const k of ['mode', 'verification', 'codec', 'target', 'gpu', 'autoQuality', 'nameMode'])
      d[k] = p[k];
    d.output = '';
  }
  tab = 'logo';
  inspector();
  layers();
  guides();
  schedule();
  commitHistory();
  status('Preset applied: ' + item.name);
}
async function addBatchFiles() {
  let files = await api.batchPick();
  for (const file of files) {
    try {
      const p = projectData(),
        m = metadata(await api.probe(file));
      let ratio = d.meta ? m.h / d.meta.h : 1;
      p.video = file;
      p.time = 0;
      p.cues = [];
      p.tracks = [];
      for (const k of ['sub', 'text', ...Object.keys(p.extra).filter((k) => p.extra[k] === 'text')])
        p[k].size = Math.max(8, Math.round(p[k].size * ratio));
      let match = await api.matchSrt(file);
      if (match) {
        p.cues = await api.read(match);
        p.sub.enabled = p.cues.length > 0;
      } else p.sub.enabled = false;
      queueJobs.push({ id: crypto.randomUUID(), project: p, meta: m, match, state: 'Ready' });
    } catch (e) {
      queueJobs.push({
        id: crypto.randomUUID(),
        project: { video: file },
        state: 'Failed to add',
        error: e.message,
      });
    }
  }
}
async function runBatch() {
  if (busy) return;
  let pending = queueJobs.filter(
    (j) => ['Ready', 'Failed', 'Cancelled'].includes(j.state) && j.meta,
  );
  if (!pending.length) throw Error('No ready queue jobs');
  let folder = await api.batchFolder();
  if (!folder) return;
  lockExport(true);
  stopping = false;
  try {
    for (let i = 0; i < pending.length; i++) {
      if (stopping) break;
      const j = pending[i],
        job = { ...structuredClone(j.project), meta: j.meta, time: 0 };
      j.state = 'Encoding';
      batchLabel = `Batch ${i + 1}/${pending.length} · ${base(job.video)} · `;
      try {
        job.output = await api.batchOutput(folder, job.video, job.nameMode);
        j.output = job.output;
        $('cancel').disabled = false;
        status(batchLabel + 'Analyzing…');
        let plan = await api.smartPlan(job);
        if (stopping) throw Error('Cancelled');
        job.encoder = job.gpu ? plan.encoders[0] || null : null;
        job.recommendedQuality = plan.quality;
        window.encodingDashboard.reset(job);
        let r = await api.export(job);
        window.encodingDashboard.finish(r);
        j.state = 'Completed';
        j.report = r.report;
        j.error = null;
        recordExport(job, 'Completed', r);
      } catch (e) {
        j.state = stopping ? 'Cancelled' : 'Failed';
        window.encodingDashboard.stop(stopping);
        j.error = e.message;
        recordExport(job, j.state, null, e.message);
        if (stopping) break;
      }
    }
    status(
      stopping
        ? 'Batch cancelled · remaining jobs preserved'
        : `Batch finished · ${pending.filter((j) => j.state === 'Completed').length}/${pending.length} completed`,
    );
  } finally {
    batchLabel = '';
    stopping = false;
    lockExport(false);
    openProduction('queue');
  }
}
function openProduction(initial = 'project') {
  if (busy) return;
  let existing = $('productionDialog');
  if (existing) {
    existing.close();
    existing.remove();
  }
  let dialog = el('dialog', 'cue-editor production-dialog');
  dialog.id = 'productionDialog';
  document.body.append(dialog);
  let head = el('div', 'cue-head');
  head.append(el('h2', '', 'Production workspace'));
  button(head, 'Close', () => dialog.close());
  dialog.append(head);
  let tabs = el('div', 'cue-actions');
  dialog.append(tabs);
  let body = el('div', 'production-body'),
    note = el('p', 'help', '');
  dialog.append(body, note);
  let selected = initial;
  const safe = (fn) => async () => {
    try {
      note.textContent = '';
      await fn();
    } catch (e) {
      note.textContent = e.message;
      status(e.message);
    }
  };
  const btn = (p, label, fn) => button(p, label, safe(fn));
  for (const [id, title] of [
    ['project', 'Projects'],
    ['presets', 'Presets'],
    ['queue', 'Batch queue'],
    ['history', 'Export history'],
  ])
    btn(tabs, title, () => {
      selected = id;
      draw();
    });
  function draw() {
    body.replaceChildren();
    if (selected === 'project') {
      body.append(
        el(
          'p',
          'help',
          'Projects store editing settings, SRT cues, layers and references to original files. Keep those media/font files available.',
        ),
      );
      btn(body, 'Save project…', async () => {
        let p = await api.projectSave(d);
        if (p) {
          draw();
          note.textContent = 'Saved ' + p;
        }
      });
      btn(body, 'Open project…', async () => {
        let p = await api.projectOpen();
        if (p) {
          await loadProject(p);
          dialog.close();
        }
      });
      btn(body, 'Restore last auto-save', async () => {
        let m = (await api.autoLoad()) || stored(PROD_KEYS.auto, null);
        if (!m) throw Error('No auto-save yet');
        let p = await api.projectRestore(m);
        if (p) {
          await loadProject(p);
          dialog.close();
        }
      });
      btn(body, 'Auto-save now', () => {
        autoSave();
        note.textContent = 'Auto-save requested; last project is stored locally.';
      });
      btn(body, 'Match SRT to current video', async () => {
        if (!d.video) throw Error('Open a video first');
        let f = await api.matchSrt(d.video);
        if (!f) throw Error('No same-name SRT in source folder');
        if (d.cues.length && !confirm('Replace current primary subtitle cues?')) return;
        commitHistory();
        d.cues = await api.read(f);
        d.sub.enabled = d.cues.length > 0;
        inspector();
        layers();
        guides();
        schedule();
        commitHistory();
        note.textContent = 'Matched ' + base(f);
      });
      let f = el('label', 'toggle'),
        c = el('input');
      c.type = 'checkbox';
      c.checked = stored(PROD_KEYS.matching, true);
      c.onchange = () => store(PROD_KEYS.matching, c.checked);
      f.append(c, document.createTextNode('Auto-match same-name SRT when opening a new video'));
      body.append(f);
      drawRecentProjects(body, note, draw);
    } else if (selected === 'presets') {
      body.append(
        el(
          'p',
          'help',
          'Watermark presets contain every image/text layer and timing setting. Global presets additionally store primary subtitle style and encoding options (not subtitle text).',
        ),
      );
      for (const [kind, label] of [
        ['watermark', 'Save watermark preset'],
        ['global', 'Save global preset'],
      ])
        btn(body, label, async () => {
          let name = await askText('Preset name');
          if (!name?.trim()) return;
          let p = stored(PROD_KEYS.presets, []);
          p.push({ id: crypto.randomUUID(), name: name.trim(), kind, data: presetManifest(kind) });
          store(PROD_KEYS.presets, p);
          draw();
        });
      for (const item of stored(PROD_KEYS.presets, [])) {
        let row = el('div', 'prod-row');
        row.append(el('strong', '', item.name + ' · ' + item.kind));
        btn(row, 'Apply', () => applyPreset(item));
        btn(row, 'Delete', () => {
          store(
            PROD_KEYS.presets,
            stored(PROD_KEYS.presets, []).filter((x) => x.id !== item.id),
          );
          draw();
        });
        body.append(row);
      }
    } else if (selected === 'queue') {
      body.append(
        el(
          'p',
          'help',
          'Add videos to apply current watermark and export settings; each video matches its own same-name SRT. Existing subtitle tracks are not copied to different videos. Current-project jobs preserve every track and edit. Outputs use unique names; Custom name mode uses the default batch suffix.',
        ),
      );
      btn(body, '＋ Add video files…', async () => {
        await addBatchFiles();
        draw();
      });
      btn(body, '＋ Add current edited project', () => {
        if (!d.meta) throw Error('Open video first');
        queueJobs.push({
          id: crypto.randomUUID(),
          project: projectData(),
          meta: structuredClone(d.meta),
          match: 'Current edited cues',
          state: 'Ready',
        });
        draw();
      });
      btn(body, 'Start / retry pending jobs…', runBatch);
      btn(body, 'Clear completed', () => {
        queueJobs = queueJobs.filter((j) => j.state !== 'Completed');
        draw();
      });
      for (const j of queueJobs) {
        let row = el('div', 'prod-row');
        let summary = el('div', '');
        summary.append(
          el('strong', '', base(j.project.video) + ' · ' + j.state),
          el(
            'p',
            'help',
            j.error || j.report || (j.match ? 'SRT: ' + base(j.match) : 'No matching SRT'),
          ),
        );
        row.append(summary);
        btn(row, 'Remove', () => {
          queueJobs = queueJobs.filter((x) => x.id !== j.id);
          draw();
        });
        body.append(row);
      }
    } else {
      let h = stored(PROD_KEYS.history, []);
      btn(body, 'Save history / error log…', async () => {
        let p = await api.saveLog(h);
        if (p) note.textContent = 'Saved ' + p;
      });
      if (!h.length) body.append(el('p', 'help', 'No exports recorded yet.'));
      for (const j of h) {
        let row = el('div', 'prod-row');
        let summary = el('div', '');
        summary.append(
          el('strong', '', j.state + ' · ' + base(j.source || '')),
          el('p', 'help', new Date(j.at).toLocaleString() + ' · ' + j.verification),
          el('p', 'help', j.error || j.report || ''),
        );
        if (j.output) summary.append(el('p', 'help', j.output));
        row.append(summary);
        body.append(row);
      }
    }
  }
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  draw();
  dialog.showModal();
}
