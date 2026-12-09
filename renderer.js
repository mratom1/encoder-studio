const $ = (id) => document.getElementById(id),
  api = window.studio;
let appVersion = 'Loading…';
function updateAppVersion(version) {
  if (typeof version !== 'string' || !version.trim()) return;
  appVersion = version;
  const headerVersion = $('appVersion');
  if (headerVersion) headerVersion.textContent = version;
  const aboutVersion = document.querySelector('.about-version');
  if (aboutVersion) aboutVersion.textContent = 'App Version ' + version;
}
api
  ?.getVersion?.()
  .then(updateAppVersion)
  .catch(() => updateAppVersion('Unavailable'));
const appearance = $('appearance');
const savedAppearance = localStorage.getItem('encoder-studio-appearance') || 'dark';
document.documentElement.dataset.appearance = savedAppearance;
if (appearance) {
  appearance.value = savedAppearance;
  appearance.addEventListener('change', () => {
    document.documentElement.dataset.appearance = appearance.value;
    localStorage.setItem('encoder-studio-appearance', appearance.value);
  });
}
const style = (x, y, size) => ({
  enabled: false,
  x,
  y,
  size,
  font: 'Noto Sans Myanmar',
  color: '#ffffff',
  stroke: 2,
  strokeColor: '#000000',
  shadow: 2,
  shadowColor: '#000000',
  opacity: 100,
  bold: false,
});
const d = {
  video: '',
  output: '',
  nameMode: 'default',
  meta: null,
  cues: [],
  sub: style(0.5, 0.91, 48),
  text: { ...style(0.8, 0.08, 36), value: '' },
  logo: { enabled: false, path: '', x: 0.9, y: 0.12, width: 0.15, opacity: 100, aspect: 1 },
  mode: 'source',
  verification: 'fast',
  target: 500,
  codec: 'hevc',
  gpu: true,
  autoQuality: true,
  encoder: null,
  recommendedQuality: 18,
  time: 0,
};
d.extra = {};
d.tracks = [];
var editHistory = [],
  future = [],
  historyMute = false,
  historyTimer;
d.logo.ratioLock = true;
d.logo.height = 0.15;
let tab = 'sub',
  timer,
  playing = false,
  playTimer,
  request = 0,
  showGuides = true,
  drag = null,
  busy = false;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  base = (p) => p.split(/[\\/]/).pop(),
  fmt = (v) => new Date(Math.max(0, v) * 1000).toISOString().slice(11, 19);
function el(tag, cls, text) {
  let e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function field(parent, label, input) {
  let f = el('div', 'field');
  f.append(el('label', '', label), input);
  parent.append(f);
  return f;
}
function input(parent, label, obj, key, type = 'text', min, max, step) {
  let e = el('input');
  e.type = type;
  if (min !== undefined) e.min = min;
  if (max !== undefined) e.max = max;
  if (step !== undefined) e.step = step;
  e.value = obj[key];
  e.addEventListener('focus', () => commitHistory());
  e.addEventListener('change', () => commitHistory());
  e.addEventListener('input', () => {
    if (['number', 'range'].includes(type)) {
      if (e.value === '' || !Number.isFinite(e.valueAsNumber)) return;
      obj[key] = clamp(e.valueAsNumber, Number(min ?? -Infinity), Number(max ?? Infinity));
    } else obj[key] = e.value;
    guides();
    schedule();
  });
  field(parent, label, e);
  return e;
}
function select(parent, label, obj, key, items) {
  let e = el('select');
  for (let [value, name] of items) {
    let o = el('option', '', name);
    o.value = value;
    e.append(o);
  }
  e.value = obj[key];
  e.onchange = () => {
    obj[key] = e.value;
    if (obj === d && key === 'nameMode') d.output = '';
    if (obj === d && key === 'verification') {
      if (e.value === 'lossless') {
        d.mode = 'lossless';
      } else if (d.mode === 'lossless') {
        d.mode = 'quality';
      }
    }
    if (obj === d && key === 'mode') {
      if (e.value === 'lossless') d.verification = 'lossless';
      else if (d.verification === 'lossless') d.verification = 'fast';
    }
    inspector();
    schedule();
  };
  field(parent, label, e);
}
function toggle(parent, label, obj, key) {
  let f = el('label', 'toggle'),
    e = el('input');
  e.type = 'checkbox';
  e.checked = obj[key];
  e.onchange = () => {
    if (key === 'ratioLock' && !e.checked && d.meta)
      obj.height = clamp((obj.width * d.meta.w) / d.meta.h / obj.aspect, 0.01, 1);
    obj[key] = e.checked;
    if (key === 'ratioLock') inspector();
    layers();
    guides();
    schedule();
  };
  f.append(e, document.createTextNode(label));
  parent.append(f);
}
function button(parent, label, fn) {
  let e = el('button', 'pick', label);
  e.onclick = fn;
  parent.append(e);
  return e;
}
function pair(parent) {
  let p = el('div', 'pair');
  parent.append(p);
  return p;
}
function layerStyle(p, l) {
  button(
    p,
    l.fontPath ? 'Font: ' + base(l.fontPath) : '＋ Choose font file (.ttf / .otf)',
    async () => {
      try {
        let file = await api.pick('font');
        if (!file || busy) return;
        let f = await api.font(file);
        let bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
        let face = new FontFace(f.alias, bytes);
        await face.load();
        if (busy) return;
        document.fonts.add(face);
        l.fontPath = file;
        l.font = f.family;
        l.previewFont = f.alias;
        inspector();
        guides();
        schedule(0);
      } catch (e) {
        status(e.message);
      }
    },
  );
  if (l.fontPath) {
    p.append(el('p', 'help', l.font + ' · selected file'));
    button(p, 'Use installed font instead', () => {
      delete l.fontPath;
      delete l.previewFont;
      inspector();
      guides();
      schedule();
    });
  } else input(p, 'Font family (installed system font)', l, 'font');
  input(p, 'Font size · source pixels', l, 'size', 'number', 8, 500, 1);
  toggle(p, 'Bold', l, 'bold');
  input(p, 'Opacity %', l, 'opacity', 'range', 0, 100, 1);
  let a = pair(p);
  input(a, 'Text color', l, 'color', 'color');
  input(a, 'Stroke color', l, 'strokeColor', 'color');
  a = pair(p);
  input(a, 'Stroke width', l, 'stroke', 'number', 0, 50, 1);
  input(a, 'Shadow offset', l, 'shadow', 'number', 0, 50, 1);
  input(p, 'Shadow color', l, 'shadowColor', 'color');
}
function position(p, l) {
  let a = pair(p);
  input(a, 'Center X (0–1)', l, 'x', 'number', 0, 1, 0.001);
  input(a, 'Center Y (0–1)', l, 'y', 'number', 0, 1, 0.001);
}
function inspector() {
  document
    .querySelectorAll('.tabs button')
    .forEach((e) => e.classList.toggle('active', e.dataset.tab === tab));
  let p = $('inspector');
  p.replaceChildren();
  if (tab === 'about') {
    p.append(el('div', 'about-panel'));
    const panel = p.lastElementChild;
    const icon = el('img', 'about-icon');
    icon.src = 'assets/icon.png';
    icon.alt = 'Encoder Studio';
    panel.append(icon);
    panel.append(el('h2', 'about-title', 'Encoder Studio'));
    panel.append(el('p', 'about-version', 'App Version ' + appVersion));
    const updateStatus = el(
      'p',
      'help update-status',
      'Checking GitHub Releases is optional and only runs when requested.',
    );
    panel.append(updateStatus);
    const updateButton = button(panel, 'Check for updates', async () => {
      updateButton.disabled = true;
      updateStatus.textContent = 'Checking GitHub Releases…';
      try {
        const result = await api.checkForUpdates();
        panel.querySelector('.update-release-button')?.remove();
        if (!result.ok) {
          updateStatus.textContent = result.message || 'Could not check GitHub Releases.';
        } else if (result.available) {
          updateStatus.textContent = `Version ${result.latest} is available.`;
          const open = button(panel, 'Open GitHub release', () => api.openExternal(result.url));
          open.classList.add('primary', 'update-release-button');
        } else {
          updateStatus.textContent = `You are up to date (${result.current}).`;
        }
      } catch (error) {
        updateStatus.textContent = 'Could not check GitHub Releases. Try again later.';
      } finally {
        updateButton.disabled = false;
      }
    });
    updateButton.classList.add('update-button');
    panel.append(
      el(
        'p',
        'help about-description',
        'Offline video encoding workspace for subtitles, watermarks and reliable GPU-assisted exports.',
      ),
    );
    panel.append(el('h3', 'about-donate-title', 'Support development'));
    panel.append(
      el('p', 'help', 'If Encoder Studio helps your workflow, you can donate through PayPal.'),
    );
    const qr = el('img', 'paypal-qr');
    qr.src = 'assets/paypal-qr.png';
    qr.alt = 'PayPal donation QR code';
    panel.append(qr);
    const account = el('div', 'paypal-account');
    account.append(el('code', '', 'mratom.mr68@gmail.com'));
    const copy = button(account, 'Copy', async () => {
      try {
        await navigator.clipboard.writeText('mratom.mr68@gmail.com');
        status('PayPal account copied');
      } catch {
        status('PayPal account: mratom.mr68@gmail.com');
      }
    });
    copy.classList.add('copy-button');
    panel.append(account);
    return;
  }
  let l = d[tab],
    kind = layerKind(tab);
  p.append(
    el(
      'h2',
      '',
      {
        sub: 'Subtitle styling',
        logo: 'Image watermark',
        text: 'Text overlay',
        export: 'Export settings',
      }[kind],
    ),
  );
  p.append(
    el(
      'p',
      'help',
      tab === 'export'
        ? 'Choose size control and verification separately. Fast export avoids the full SSIM pass.'
        : 'Move or resize layers directly on the preview. Fine-tune their appearance below.',
    ),
  );
  if (tab === 'sub') {
    button(p, 'Open subtitle editor · Add / Edit / Delete', () => openCueEditor());
    button(p, '＋ Add subtitle at playhead', () => openCueEditor());
    button(
      p,
      d.cues.length ? `${d.cues.length} subtitle cues · Change SRT` : '＋ Import SRT',
      async () => {
        let file = await api.pick('srt');
        if (!file || busy) return;
        try {
          const imported = await api.read(file);
          if (busy) return;
          if (!imported.length) throw Error('No valid SRT cues');
          d.cues = imported;
          d.sub.enabled = true;
          seek(d.cues[0].start);
          inspector();
          layers();
          guides();
          schedule();
        } catch (e) {
          status(e.message);
        }
      },
    );
    toggle(p, 'Show subtitles', l, 'enabled');
    layerStyle(p, l);
    position(p, l);
  }
  if (kind === 'logo') {
    button(p, '＋ Add another image watermark', () => addLayer('logo', true));
    button(p, l.path ? base(l.path) : '＋ Import PNG / GIF / APNG', async () => {
      let file = await api.pick('logo');
      if (!file || busy) return;
      try {
        let m = await api.probe(file),
          v = m.streams[0];
        if (busy) return;
        l.aspect = v.width / v.height;
        l.animated = /gif|apng/.test(m.format.format_name || '');
        l.animationDuration = Number(v.duration || m.format.duration) || 0;
        l.height = (l.width * (d.meta ? d.meta.w / d.meta.h : 16 / 9)) / l.aspect;
        l.path = file;
        l.enabled = true;
        inspector();
        layers();
        guides();
        schedule();
      } catch (e) {
        status(e.message);
      }
    });
    toggle(p, 'Show image watermark', l, 'enabled');
    input(p, 'Width · fraction of video', l, 'width', 'range', 0.01, 1, 0.005);
    toggle(p, 'Lock aspect ratio', l, 'ratioLock');
    if (l.ratioLock === false)
      input(p, 'Height · fraction of video', l, 'height', 'range', 0.01, 1, 0.005);
    input(p, 'Visibility / opacity (0–100%)', l, 'opacity', 'range', 0, 100, 1);
    position(p, l);
  }
  if (kind === 'text') {
    input(p, 'Watermark text', l, 'value');
    toggle(p, 'Show text watermark', l, 'enabled');
    layerStyle(p, l);
    position(p, l);
  }
  if (tab === 'export') {
    select(p, 'Codec', d, 'codec', [
      ['hevc', 'H.265 / HEVC'],
      ['h264', 'H.264 / AVC'],
    ]);
    select(p, 'Quality and size', d, 'mode', [
      ['source', 'No larger than source'],
      ['target', 'Custom size limit'],
      ['quality', 'Quality priority'],
      ['lossless', 'Lossless · exact frame match'],
    ]);
    select(p, 'Verification', d, 'verification', [
      ['fast', 'Fast export · metadata checks'],
      ['smart', 'Smart verification · sampled SSIM'],
      ['full', 'Full verification · all frames SSIM'],
      ['lossless', 'Lossless verification · pixel hashes'],
    ]);
    if (d.mode === 'target') input(p, 'Maximum MB', d, 'target', 'number', 1, 1000000, 1);
    toggle(p, 'Automatic GPU selection (NVIDIA / AMD / Intel)', d, 'gpu');
    toggle(p, 'Auto quality (source analysis)', d, 'autoQuality');
    button(p, 'Analyze source & detect GPU', analyzeSmart);
    button(p, 'Test encode · 10 seconds', testSmart);
    p.append(
      el(
        'p',
        'help',
        smartSummary ||
          'Run analysis for encoder and size estimate; test encode measures speed and estimates output time. Audio is exported as stereo AAC for broad playback compatibility.',
      ),
    );
    select(p, 'Save file name', d, 'nameMode', [
      ['default', 'Default · original name + _encoded'],
      ['original', 'Original file name'],
      ['custom', 'Custom file name'],
    ]);
    button(p, d.output ? base(d.output) : 'Choose save location / name', async () => {
      try {
        if (!d.meta) throw Error('Open a video first');
        let x = await chooseOutput();
        if (x && !busy) {
          d.output = x;
          inspector();
        }
      } catch (e) {
        status(e.message);
        alert(e.message);
      }
    });
    p.append(el('p', 'help', d.output || 'MP4 output. Existing files are never overwritten.'));
    p.append(
      el(
        'p',
        'help',
        d.mode === 'lossless'
          ? 'Exact decoded hashes; no file size cap.'
          : d.verification === 'smart'
            ? 'Smart: up to 24 distributed sampled frames, mean ≥ 0.99 / worst ≥ 0.97. Not a full-video guarantee.'
            : d.verification === 'full'
              ? 'Full SSIM: mean ≥ 0.99 / worst frame ≥ 0.97. Slow on long videos.'
              : 'Fast: checks resolution, duration, audio stream count and file size cap. No SSIM or frame hashes.',
      ),
    );
  }
  if (['logo', 'text'].includes(kind)) watermarkControls(p, l);
  if (l && tab !== 'export') {
    const lock = button(p, l.locked ? 'Unlock layer' : 'Lock layer', () => {
      l.locked = !l.locked;
      inspector();
      layers();
      guides();
      schedule();
    });
    if (l.locked)
      for (const e of p.querySelectorAll('input,select,button')) if (e !== lock) e.disabled = true;
    if (d.extra[tab])
      button(p, 'Remove this layer', () => {
        if (l.locked) return;
        delete d.extra[tab];
        delete d[tab];
        tab = 'sub';
        inspector();
        layers();
        guides();
        schedule();
      });
  }
}
function oldLayers() {
  let p = $('layers');
  p.replaceChildren();
  for (let [k, n] of [
    ['sub', 'CC · Subtitle'],
    ['logo', '▧ · Image'],
    ['text', 'T · Text'],
  ]) {
    let b = el(
      'button',
      'layer' + (tab === k ? ' active' : ''),
      n + ' · ' + (d[k].enabled ? 'On' : 'Off'),
    );
    b.onclick = () => {
      tab = k;
      inspector();
      layers();
      guides();
    };
    p.append(b);
  }
}
function layerKind(k) {
  return d.extra[k] || k;
}
function layerKeys() {
  return ['sub', 'logo', 'text', ...Object.keys(d.extra)];
}
function imageKeys() {
  return layerKeys().filter((k) => layerKind(k) === 'logo');
}
function textKeys() {
  return layerKeys().filter((k) => layerKind(k) === 'text');
}
function layout() {
  let v = $('viewport'),
    s = $('stage'),
    ratio = d.meta ? d.meta.w / d.meta.h : 16 / 9,
    w = Math.min(v.clientWidth, v.clientHeight * ratio);
  s.style.width = w + 'px';
  s.style.height = w / ratio + 'px';
  guides();
}
function cue() {
  return d.cues
    .filter((c) => c.start <= d.time && d.time < c.end)
    .map((c) => c.text)
    .join('\n');
}
function bounds(k) {
  let l = d[k],
    s = $('stage'),
    w = s.clientWidth,
    h = s.clientHeight;
  if (!d.meta) return [0, 0];
  if (layerKind(k) === 'logo')
    return [l.width * w, l.ratioLock === false ? l.height * h : (l.width * w) / l.aspect];
  let t = k === 'sub' ? cue() : l.value;
  if (!t) return [0, 0];
  let ctx = document.createElement('canvas').getContext('2d'),
    size = (l.size * w) / d.meta.w;
  ctx.font = `${l.bold ? 'bold ' : ''}${size}px "${l.previewFont || l.font}"`;
  let lines = t.split('\n');
  return [
    Math.max(...lines.map((x) => ctx.measureText(x).width)) + 12,
    lines.length * size * 1.35 + 8,
  ];
}
let snapOn = true,
  safeOn = true,
  before = false,
  snapX = null,
  snapY = null;
function guides() {
  let p = $('guides');
  p.replaceChildren();
  if (!d.meta || !showGuides || before) return;
  if (safeOn) {
    let e = el('div', 'safe-area');
    p.append(e);
  }
  for (let [axis, val] of [
    ['x', snapX],
    ['y', snapY],
  ])
    if (val !== null) {
      let e = el('div', 'snap-line ' + axis);
      e.style[axis === 'x' ? 'left' : 'top'] = val * 100 + '%';
      p.append(e);
    }
  for (let k of layerKeys()) {
    let l = d[k],
      kind = layerKind(k);
    if (
      !l.enabled ||
      (kind === 'logo' && !l.path) ||
      (k === 'sub' && !cue()) ||
      (kind === 'text' && !l.value)
    )
      continue;
    let [w, h] = bounds(k),
      e = el('div', 'guide' + (tab === k ? ' selected' : '') + (l.locked ? ' locked' : ''));
    e.style.left = l.x * 100 + '%';
    e.style.top = l.y * 100 + '%';
    e.style.width = w + 'px';
    e.style.height = h + 'px';
    e.append(
      el(
        'span',
        '',
        l.locked
          ? 'LOCKED · ' + kind.toUpperCase()
          : (Watermark.dynamic(l) ? 'START · ' : '') + kind.toUpperCase(),
      ),
    );
    let handle = el('i', 'handle');
    if (!l.locked) e.append(handle);
    e.onpointerdown = (ev) => {
      if (busy || l.locked) return;
      commitHistory();
      ev.preventDefault();
      pause();
      tab = k;
      inspector();
      layers();
      let rect = $('stage').getBoundingClientRect();
      drag = {
        k,
        resize: ev.target === handle,
        x: ev.clientX,
        y: ev.clientY,
        sx: l.x,
        sy: l.y,
        size: kind === 'logo' ? l.width : l.size,
        height: l.height,
        w: rect.width,
        h: rect.height,
        bw: Math.max(w, 15),
      };
    };
    p.append(e);
  }
}
function snap(v, extent, span, axis) {
  let half = extent / span / 2;
  let choices = [half, 0.05 + half, 0.5, 0.95 - half, 1 - half];
  let hit = choices.find((x) => Math.abs(x - v) * span < 9);
  if (axis === 'x') snapX = hit === undefined ? null : hit;
  else snapY = hit === undefined ? null : hit;
  return hit ?? v;
}
window.addEventListener('pointermove', (ev) => {
  if (busy || !drag) return;
  let a = drag,
    l = d[a.k],
    kind = layerKind(a.k),
    dx = ev.clientX - a.x,
    dy = ev.clientY - a.y;
  if (a.resize) {
    let factor = clamp(1 + (2 * dx) / a.bw, 0.05, 20);
    if (kind === 'logo') {
      l.width = clamp(a.size * factor, 0.01, 1);
      if (l.ratioLock === false) l.height = clamp(a.height + (2 * dy) / a.h, 0.01, 1);
    } else l.size = Math.round(clamp(a.size * factor, 8, 500));
  } else {
    let [bw, bh] = bounds(a.k),
      x = a.sx + dx / a.w,
      y = a.sy + dy / a.h;
    l.x = clamp(snapOn ? snap(x, bw, a.w, 'x') : x, 0, 1);
    l.y = clamp(snapOn ? snap(y, bh, a.h, 'y') : y, 0, 1);
  }
  guides();
  schedule(80);
});
window.addEventListener('pointerup', () => {
  if (drag) {
    drag = null;
    snapX = snapY = null;
    inspector();
    guides();
    schedule(0);
    commitHistory();
  }
});
$('stage').addEventListener(
  'wheel',
  (ev) => {
    if (busy || before || !d.meta || !d[tab] || !d[tab].enabled || d[tab].locked) return;
    ev.preventDefault();
    let l = d[tab],
      f = ev.deltaY < 0 ? 1.05 : 1 / 1.05;
    if (layerKind(tab) === 'logo') {
      l.width = clamp(l.width * f, 0.01, 1);
      if (l.ratioLock === false) l.height = clamp(l.height * f, 0.01, 1);
    } else l.size = Math.round(clamp(l.size * f, 8, 500));
    inspector();
    guides();
    schedule();
  },
  { passive: false },
);
function status(s) {
  $('status').textContent = s;
}
function syncTime() {
  $('seek').value = d.time;
  $('clock').textContent = fmt(d.time) + ' / ' + fmt(d.meta?.duration || 0);
}
const video = $('video'),
  canvas = $('overlay');
const imageCache = new Map();
let exact = false,
  mediaOK = false,
  logoImage = null,
  logoPath = '',
  paintPending = false,
  lastCue = null,
  drawVersion = 0,
  pendingSeek = null,
  wantedKey = null,
  paintedKey = null;
function schedule(ms = 0) {
  recordHistory();
  clearTimeout(timer);
  request++;
  if (!d.meta) return;
  wantedKey = null;
  exact = false;
  $('frame').hidden = true;
  if (mediaOK) $('previewstatus').textContent = 'Original video · native playback';
  else if (video.error) $('empty').style.display = 'grid';
  timer = setTimeout(() => render(request), ms);
}
async function render(id) {
  if (!d.meta) return;
  const value = JSON.stringify(SubTools.active(d, d.time));
  const key = JSON.stringify([
    d.video,
    d.meta.w,
    d.meta.h,
    value,
    layerKeys().map((k) => d[k]),
    watermarksDynamic() ? Math.floor(d.time * 30) / 30 : null,
  ]);
  if (key === wantedKey && (paintPending || key === paintedKey)) return;
  wantedKey = key;
  drawVersion++;
  if (paintPending) return;
  paintPending = true;
  try {
    let version;
    do {
      version = drawVersion;
      const reqAtStart = request,
        sourceAtStart = d.video,
        keyAtStart = wantedKey,
        w = d.meta.w,
        h = d.meta.h,
        c = document.createElement('canvas'),
        value = JSON.stringify(SubTools.active(d, d.time)),
        layers = [];
      const t = d.time,
        duration = d.meta.duration;
      const logos = imageKeys()
        .map((k) => ({ ...d[k] }))
        .filter((l) => !Watermark.dynamic(l));
      for (const l of SubTools.active(d, d.time))
        layers.push({ ...l, font: l.previewFont || l.font });
      for (const k of textKeys()) {
        const l = d[k];
        if (l.enabled && l.value && !Watermark.dynamic(l))
          layers.push({ ...l, font: l.previewFont || l.font });
      }
      await paint(c, { w, h, layers });
      for (const logo of logos) await drawWatermarkImage(c, logo, t);
      for (const k of ['logo', 'text', ...Object.keys(d.extra)]) {
        const l = d[k];
        if (!l.enabled || !Watermark.dynamic(l)) continue;
        const state = Watermark.at(l, t, duration);
        if (!state) continue;
        if (layerKind(k) === 'logo') await drawWatermarkImage(c, state, t);
        else if (state.value) {
          const scratch = document.createElement('canvas');
          await paint(scratch, {
            w,
            h,
            layers: [{ ...state, x: 0.5, y: 0.5, font: state.previewFont || state.font }],
          });
          const ctx = c.getContext('2d');
          ctx.save();
          ctx.translate(state.x * w, state.y * h);
          ctx.rotate((state.rotation * Math.PI) / 180);
          ctx.drawImage(scratch, -w / 2, -h / 2);
          ctx.restore();
        }
      }
      if (
        version === drawVersion ||
        (playing && reqAtStart === request && sourceAtStart === d.video && pendingSeek === null)
      ) {
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(c, 0, 0);
        lastCue = value;
        paintedKey = keyAtStart;
      }
    } while (version !== drawVersion);
  } catch (e) {
    wantedKey = null;
    status('Overlay preview: ' + e.message);
  } finally {
    paintPending = false;
  }
}
function pause() {
  video.pause();
  playing = false;
  $('play').textContent = '▶';
}
function onVideoTime() {
  if (busy || !d.meta || pendingSeek !== null || video.seeking) return;
  d.time = video.currentTime;
  syncTime();
  const value = JSON.stringify(SubTools.active(d, d.time));
  if (value !== lastCue || watermarksDynamic()) {
    guides();
    render(request);
  }
}
video.addEventListener('timeupdate', onVideoTime);
if (video.requestVideoFrameCallback) {
  const frameTick = () => {
    if (!video.paused) onVideoTime();
    video.requestVideoFrameCallback(frameTick);
  };
  video.requestVideoFrameCallback(frameTick);
}
video.addEventListener('seeked', () => {
  if (busy || video.seeking) return;
  pendingSeek = null;
  d.time = video.currentTime;
  syncTime();
  guides();
  render(request);
});
video.addEventListener('play', () => {
  playing = true;
  $('play').textContent = 'Ⅱ';
});
video.addEventListener('pause', () => {
  playing = false;
  $('play').textContent = '▶';
});
video.addEventListener('ended', pause);
video.addEventListener('loadeddata', () => {
  mediaOK = true;
  $('empty').style.display = 'none';
  $('previewstatus').textContent = 'Original video · native playback';
  render(request);
});
video.addEventListener('error', () => {
  mediaOK = false;
  pause();
  $('previewstatus').textContent = 'Unsupported playback codec · use Exact frame';
  $('empty').textContent = 'Native playback unsupported for this file';
  $('empty').style.display = 'grid';
});
$('play').onclick = async () => {
  if (!d.meta || busy) return;
  if (!mediaOK) {
    status('This codec cannot play directly in Chromium. Exact frame is available without audio.');
    return;
  }
  if (!video.paused) {
    pause();
    return;
  }
  exact = false;
  $('frame').hidden = true;
  if (video.ended) video.currentTime = 0;
  try {
    await video.play();
  } catch (e) {
    status(e.message);
  }
};
function seek(t) {
  if (busy || !d.meta) return;
  d.time = clamp(t, 0, d.meta.duration);
  if (mediaOK) {
    if (Math.abs(video.currentTime - d.time) > 0.0005 || video.seeking) {
      pendingSeek = d.time;
      video.currentTime = d.time;
    } else pendingSeek = null;
  }
  syncTime();
  guides();
  schedule(0);
}
$('seek').oninput = (e) => seek(Number(e.target.value));
$('back').onclick = () => seek(d.time - 5);
$('forward').onclick = () => seek(d.time + 5);
$('volume').oninput = (e) => {
  video.volume = Number(e.target.value);
  video.muted = false;
  $('mute').textContent = video.volume ? '🔊' : '🔇';
};
$('mute').onclick = () => {
  video.muted = !video.muted;
  $('mute').textContent = video.muted ? '🔇' : '🔊';
};
$('exact').onclick = async () => {
  if (!d.meta || busy || before) return;
  pause();
  clearTimeout(timer);
  const id = ++request;
  try {
    $('previewstatus').textContent = 'Rendering exact frame…';
    const src = await api.preview(d);
    if (busy || id !== request || !src) return;
    $('frame').src = src;
    $('frame').hidden = false;
    $('empty').style.display = 'none';
    exact = true;
    $('previewstatus').textContent = 'Exact export-engine frame · paused';
  } catch (e) {
    status(e.message);
  }
};
$('clean').onclick = () => {
  showGuides = !showGuides;
  $('clean').textContent = showGuides ? 'Hide guides' : 'Show guides';
  guides();
};
document.querySelectorAll('.tabs button').forEach(
  (b) =>
    (b.onclick = () => {
      tab = b.dataset.tab;
      inspector();
      layers();
      guides();
    }),
);
$('open').onclick = async () => {
  if (busy) return;
  let p = await api.pick('video');
  if (!p || busy) return;
  try {
    pause();
    let m = await api.probe(p),
      v = m.streams.find((x) => x.codec_type === 'video');
    if (busy) return;
    if (!v) throw Error('No video stream');
    d.video = p;
    d.meta = {
      w: v.width,
      h: v.height,
      duration: Number(v.duration || m.format.duration),
      bytes: Number(m.format.size),
      audioRate: m.streams
        .filter((x) => x.codec_type === 'audio')
        .reduce((a, x) => a + Number(x.bit_rate || 192000), 0),
    };
    if (!Number.isFinite(d.meta.duration) || d.meta.duration <= 0)
      throw Error('Invalid video duration');
    d.time = 0;
    pendingSeek = null;
    d.output = '';
    d.sub.size = Math.round(v.height * 0.045);
    d.text.size = Math.round(v.height * 0.035);
    $('filename').textContent = base(p);
    $('meta').textContent = `${v.width} × ${v.height} · ${(d.meta.bytes / 1e6).toFixed(1)} MB`;
    $('seek').max = d.meta.duration;
    syncTime();
    layout();
    inspector();
    mediaOK = false;
    pendingSeek = null;
    lastCue = null;
    wantedKey = null;
    paintedKey = null;
    $('empty').textContent = 'Loading original video…';
    $('empty').style.display = 'grid';
    video.src = await api.media(p);
    video.load();
    schedule(0);
    status('Video loaded');
  } catch (e) {
    status(e.message);
  }
};
var smartSummary = '';
let stopping = false;
$('cancel').disabled = true;
api.progress((v) => {
  if (stopping) return;
  window.encodingDashboard.update(v);
  // The dashboard owns the live percentage while encoding. Keep the footer
  // quiet so users never see two competing progress readouts.
  if (!busy)
    status(
      (typeof batchLabel === 'string' ? batchLabel : '') +
        v.label +
        ' · ' +
        v.percent.toFixed(1) +
        '%',
    );
  $('progress').value = v.percent;
});
$('cancel').onclick = async () => {
  if (!busy || stopping) return;
  stopping = true;
  $('cancel').disabled = true;
  status('Cancelling… waiting for processes to stop');
  try {
    await api.cancel();
  } catch (e) {
    status(e.message);
    stopping = false;
    $('cancel').disabled = false;
  }
};
async function chooseOutput() {
  return api.pick('output', { source: d.video, mode: d.nameMode });
}
function lockExport(on) {
  document.body.classList.toggle('is-encoding', on);
  busy = on;
  drag = null;
  document.querySelector('main').inert = on;
  document.querySelector('header').inert = on;
  document.querySelectorAll('dialog').forEach((e) => {
    if (on) e.close();
  });
  $('export').disabled = on;
  $('cancel').disabled = !on;
  $('stage').classList.toggle('export-locked', on);
  if (on) {
    $('progress').value = 0;
    pause();
    clearTimeout(timer);
    request++;
  } else {
    pendingSeek = null;
    if (mediaOK) d.time = video.currentTime;
    syncTime();
    guides();
    schedule(0);
  }
}
$('export').onclick = async () => {
  if (!d.meta || busy) return;
  lockExport(true);
  stopping = false;
  $('cancel').disabled = true;
  try {
    if (!d.output) {
      let p = await chooseOutput();
      if (!p) return;
      d.output = p;
      inspector();
    }
    $('cancel').disabled = false;
    await applySmart();
    if (stopping) return;
    const job = structuredClone(d);
    window.encodingDashboard.reset(job);
    status('Encoding locked · preparing all enabled layers');
    let r = await api.export(job);
    window.encodingDashboard.finish(r);
    recordExport(job, 'Completed', r);
    $('progress').value = 100;
    status(`Saved ${(r.size / 1e6).toFixed(2)} MB · ${r.report}`);
    window.encodingDashboard.clear();
    $('progress').value = 0;
    status('Ready to encode');
    alert('Export complete\n' + r.report);
  } catch (e) {
    window.encodingDashboard.stop(stopping);
    recordExport(d, stopping ? 'Cancelled' : 'Failed', null, e.message);
    if (stopping) {
      status('Cancelled · unfinished output removed');
      $('progress').value = 0;
    } else {
      status(e.message);
      alert(e.message);
    }
  } finally {
    stopping = false;
    lockExport(false);
  }
};
initAdvanced();
new ResizeObserver(layout).observe($('viewport'));
inspector();
layers();
layout();

async function applySmart() {
  let r = await api.smartPlan(d);
  d.encoder = d.gpu ? r.encoders[0] || null : null;
  d.recommendedQuality = r.quality;
  smartSummary = `Encoder: ${d.encoder || 'CPU'} · Auto quality: ${r.quality} · ${r.estimatedBytes ? 'size budget ~' + (r.estimatedBytes / 1e6).toFixed(1) + ' MB' : 'size unknown until test'} · stereo AAC audio`;
  return r;
}
async function analyzeSmart() {
  if (!d.meta || busy) return;
  lockExport(true);
  stopping = false;
  try {
    status('Analyzing source and testing GPU encoders…');
    await applySmart();
    status(smartSummary);
  } catch (e) {
    status(e.message);
  } finally {
    stopping = false;
    lockExport(false);
    inspector();
  }
}
async function testSmart() {
  if (!d.meta || busy) return;
  lockExport(true);
  stopping = false;
  try {
    $('cancel').disabled = true;
    let dest = await api.pick('output', { source: d.video, mode: 'custom' });
    if (!dest) return;
    d.testOutput = dest;
    $('cancel').disabled = false;
    await applySmart();
    if (stopping) return;
    $('cancel').disabled = false;
    status('Encoding test clip…');
    let r = await api.testEncode(structuredClone(d));
    smartSummary = `${r.encoder} · Test ${r.duration.toFixed(1)} s in ${r.seconds.toFixed(1)} s · Estimated size ${(r.estimatedBytes / 1e6).toFixed(1)} MB · Estimated encoding time ${fmt(r.estimatedSeconds)} (excludes verification and overlay preparation)`;
    status(smartSummary);
    alert(
      smartSummary +
        '\nSaved: ' +
        r.path +
        '\nInspect this sample for visual quality. Estimates are not guarantees.',
    );
  } catch (e) {
    status(e.message);
    if (!stopping) alert(e.message);
  } finally {
    delete d.testOutput;
    stopping = false;
    lockExport(false);
    inspector();
  }
}

function snapshot() {
  return JSON.stringify({
    extra: d.extra,
    cues: d.cues,
    tracks: d.tracks,
    layers: Object.fromEntries(layerKeys().map((k) => [k, d[k]])),
  });
}
function recordHistory() {
  if (historyMute || busy) return;
  clearTimeout(historyTimer);
  historyTimer = setTimeout(commitHistory, 220);
}
function commitHistory() {
  clearTimeout(historyTimer);
  const v = snapshot();
  if (editHistory[editHistory.length - 1] !== v) {
    editHistory.push(v);
    if (editHistory.length > 80) editHistory.shift();
    future = [];
  }
  updateHistoryButtons();
}
function updateHistoryButtons() {
  if ($('undo')) {
    $('undo').disabled = editHistory.length < 2;
    $('redo').disabled = !future.length;
  }
}
function restore(v) {
  historyMute = true;
  let x = JSON.parse(v);
  for (const k of Object.keys(d.extra)) delete d[k];
  d.extra = x.extra;
  d.cues = x.cues;
  d.tracks = x.tracks || [];
  Object.assign(d, x.layers);
  if (!d[tab] && tab !== 'export') tab = 'sub';
  inspector();
  layers();
  guides();
  schedule();
  historyMute = false;
  updateHistoryButtons();
  document.dispatchEvent(new Event('subtitle-history-restored'));
}
function undo() {
  if (busy) return;
  commitHistory();
  if (editHistory.length < 2) return;
  future.push(editHistory.pop());
  restore(editHistory.at(-1));
}
function redo() {
  if (busy || !future.length) return;
  let v = future.pop();
  editHistory.push(v);
  restore(v);
}
function layers() {
  let p = $('layers');
  p.replaceChildren();
  for (const k of layerKeys()) {
    let kind = layerKind(k),
      l = d[k],
      b = el(
        'button',
        'layer' + (tab === k ? ' active' : ''),
        (kind === 'sub'
          ? 'CC · Subtitle'
          : kind === 'logo'
            ? '▧ · ' + (l.path ? base(l.path) : 'Image')
            : 'T · ' + (l.value || 'Text')) + (l.locked ? ' · 🔒' : l.enabled ? ' · On' : ' · Off'),
      );
    b.onclick = () => {
      tab = k;
      inspector();
      layers();
      guides();
    };
    p.append(b);
  }
}
function addLayer(kind, pickNow = false) {
  if (busy) return;
  commitHistory();
  let k = 'layer_' + crypto.randomUUID();
  d.extra[k] = kind;
  d[k] =
    kind === 'logo'
      ? {
          enabled: false,
          path: '',
          x: 0.5,
          y: 0.5,
          width: 0.15,
          height: 0.15,
          aspect: 1,
          ratioLock: true,
          opacity: 100,
        }
      : {
          ...style(0.5, 0.5, d.meta ? Math.round(d.meta.h * 0.035) : 36),
          enabled: true,
          value: 'New text',
        };
  tab = k;
  inspector();
  layers();
  guides();
  schedule();
  if (pickNow && kind === 'logo') {
    const buttons = $('inspector').querySelectorAll('button.pick');
    buttons[1]?.click();
  }
}
function initAdvanced() {
  editHistory = [snapshot()];
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('addImage').onclick = () => addLayer('logo');
  $('addText').onclick = () => addLayer('text');
  $('snap').onclick = () => {
    snapOn = !snapOn;
    $('snap').classList.toggle('on', snapOn);
  };
  $('safe').onclick = () => {
    safeOn = !safeOn;
    $('safe').classList.toggle('on', safeOn);
    guides();
  };
  $('compare').onclick = () => {
    if (busy) return;
    before = !before;
    canvas.style.visibility = before ? 'hidden' : 'visible';
    $('frame').hidden = true;
    $('compare').textContent = before ? 'Show edited' : 'Show original';
    $('exact').disabled = before;
    guides();
  };
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await $('viewport').requestFullscreen();
    } catch (e) {
      status(e.message);
    }
  };
  document.addEventListener('fullscreenchange', layout);
  window.addEventListener('keydown', (e) => {
    if (
      busy ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) ||
      document.querySelector('dialog[open]')
    )
      return;
    if (e.ctrlKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  });
  updateHistoryButtons();
}

document
  .getElementById('emptyOpen')
  .addEventListener('click', () => document.getElementById('open').click());
