const { app, BrowserWindow, ipcMain, dialog, shell, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const engine = require('./engine');
let win,
  rasterWin,
  rasterReady,
  previewProc,
  busy = false,
  cancelled = false;
const allowed = new Set();
const active = new Set();
const GITHUB_RELEASES_URL = 'https://api.github.com/repos/mratom1/encoder-studio/releases/latest';
const GITHUB_RELEASE_PAGE = 'https://github.com/mratom1/encoder-studio/releases';
ipcMain.handle('app-version', () => app.getVersion());
function stop(p) {
  if (p && p.exitCode === null && p.signalCode === null) {
    try {
      p.kill('SIGKILL');
    } catch {}
  }
}
function track(p) {
  active.add(p);
  p.once('close', () => active.delete(p));
  if (cancelled) stop(p);
}
function cancelExport() {
  if (!busy) return false;
  cancelled = true;
  for (const p of active) stop(p);
  return true;
}
app.setPath('userData', path.join(app.getPath('appData'), 'video-encoder-studio'));
app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: '#101116',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.on('closed', () => {
    stop(previewProc);
    cancelExport();
    app.quit();
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  rasterWin = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  rasterReady = rasterWin.loadFile(path.join(__dirname, 'raster.html'));
  rasterWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  rasterWin.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
});
app.on('window-all-closed', () => {
  stop(previewProc);
  cancelExport();
  app.quit();
});
function compareVersions(a, b) {
  const left = String(a)
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const right = String(b)
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((left[i] || 0) !== (right[i] || 0)) return (left[i] || 0) - (right[i] || 0);
  }
  return 0;
}
ipcMain.handle('check-for-updates', async () => {
  const current = require('./package.json').version;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const request = typeof net.fetch === 'function' ? net.fetch.bind(net) : fetch;
    const response = await request(GITHUB_RELEASES_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'EncoderStudio/' + current },
      signal: controller.signal,
    });
    if (response.status === 404)
      return {
        ok: false,
        current,
        reason: 'no-release',
        message: 'No public GitHub release has been published yet.',
      };
    if (!response.ok)
      return {
        ok: false,
        current,
        reason: 'github',
        message: `GitHub returned HTTP ${response.status}.`,
      };
    const release = await response.json();
    const tag = String(release.tag_name || '').replace(/^v/i, '');
    if (!tag) throw Error('Latest release has no version tag');
    return {
      ok: true,
      current,
      latest: tag,
      available: compareVersions(tag, current) > 0,
      name: release.name || `Encoder Studio ${tag}`,
      notes: release.body || '',
      url: release.html_url || GITHUB_RELEASE_PAGE,
      publishedAt: release.published_at || null,
      assets: Array.isArray(release.assets)
        ? release.assets.map((asset) => ({ name: asset.name, url: asset.browser_download_url }))
        : [],
    };
  } catch (error) {
    return {
      ok: false,
      current,
      reason: error?.name === 'AbortError' ? 'timeout' : 'network',
      message: 'GitHub could not be reached. Check your connection and try again.',
    };
  } finally {
    clearTimeout(timer);
  }
});
ipcMain.handle('open-external', async (_, url) => {
  if (
    typeof url !== 'string' ||
    !/^https:\/\/(github\.com|objects\.githubusercontent\.com)\//i.test(url)
  )
    throw Error('External link blocked');
  await shell.openExternal(url);
  return true;
});
ipcMain.handle('pick', async (_, kind, options) => {
  if (kind === 'output') {
    let defaultPath;
    if (options?.source) {
      check(options.source);
      defaultPath = require('./output-name').suggestedPath(options.source, options.mode);
    }
    let r = await dialog.showSaveDialog(win, {
      defaultPath,
      filters: [{ name: 'MP4', extensions: ['mp4'] }],
    });
    if (r.canceled) return null;
    let dest = r.filePath;
    if (!dest.toLowerCase().endsWith('.mp4')) dest += '.mp4';
    if (fs.existsSync(dest))
      throw Error('Choose a new file name or folder to avoid overwriting existing files');
    allowed.add(dest);
    return dest;
  }
  let extensions = {
    video: ['mp4', 'mkv', 'mov', 'avi', 'webm'],
    srt: ['srt'],
    logo: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'apng'],
    font: ['ttf', 'otf'],
  }[kind];
  if (!extensions) throw Error('Invalid type');
  let r = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: kind, extensions }],
  });
  if (r.canceled) return null;
  let p = r.filePaths[0];
  allowed.add(p);
  return p;
});
async function raster(job) {
  await rasterReady;
  return rasterWin.webContents.executeJavaScript('window.raster(' + JSON.stringify(job) + ')');
}
function check(p) {
  if (!allowed.has(p)) throw Error('Select the file first');
}
ipcMain.handle('probe', (_, p) => {
  check(p);
  return engine.probe(p);
});
ipcMain.handle('read', (_, p) => {
  check(p);
  if (!p.toLowerCase().endsWith('.srt')) throw Error('SRT only');
  return engine.parseSrt(fs.readFileSync(p, 'utf8'));
});
ipcMain.handle('font', (_, p) => {
  check(p);
  const b = fs.readFileSync(p);
  return {
    family: path.basename(p),
    alias: 'SelectedFont' + require('node:crypto').createHash('sha256').update(b).digest('hex'),
    data: b.toString('base64'),
  };
});
function validate(d) {
  check(d.video);
  for (const t of require('./subtitle-tools').tracks(d)) {
    if (t.style.fontPath) check(t.style.fontPath);
    for (const c of t.cues) if (c.style?.fontPath) check(c.style.fontPath);
  }
  for (const l of [d.sub, d.text, ...Object.keys(d.extra || {}).map((k) => d[k])])
    if (l.fontPath) check(l.fontPath);
  for (const l of [
    d.logo,
    ...Object.keys(d.extra || {})
      .filter((k) => d.extra[k] === 'logo')
      .map((k) => d[k]),
  ])
    if (l.enabled && l.path) check(l.path);
  for (let l of [d.sub, d.text, d.logo, ...Object.keys(d.extra || {}).map((k) => d[k])]) {
    if (!Number.isFinite(l.x) || !Number.isFinite(l.y)) throw Error('Invalid coordinates');
  }
  return d;
}
let generation = 0;
ipcMain.handle('preview', async (_, d) => {
  if (busy) return null;
  validate(d);
  let id = ++generation;
  previewProc?.kill();
  try {
    let b = await engine.preview(
      d,
      (p) => {
        if (id !== generation) p.kill();
        else previewProc = p;
      },
      raster,
    );
    return id === generation ? 'data:image/png;base64,' + b.toString('base64') : null;
  } catch (e) {
    if (id === generation) throw e;
    return null;
  }
});
ipcMain.handle('export', async (_, d) => {
  d = structuredClone(d);
  validate(d);
  check(d.output);
  if (busy) throw Error('Export already running');
  if (path.resolve(d.video) === path.resolve(d.output) || fs.existsSync(d.output))
    throw Error('Choose a new output file');
  busy = true;
  cancelled = false;
  ++generation;
  stop(previewProc);
  let gpu = null,
    lastGpu = 0,
    phase = '';
  try {
    // Keep GPU selection automatic even for callers that bypass the renderer's
    // smart-plan pass (API tests, older saved projects, or future frontends).
    // Detection is a short null encode and the engine still falls back to CPU
    // if the selected hardware encoder fails for this particular input.
    if (d.gpu && d.mode !== 'lossless' && !d.encoder) {
      const detected = await require('./smart').detect(d.codec, {
        onProcess: track,
        cancelled: () => cancelled,
      });
      d.encoder = detected[0] || null;
    }
    return await engine.encode(d, {
      raster,
      onProcess: track,
      cancelled: () => cancelled,
      progress: (v) => {
        if (cancelled || win.isDestroyed()) return;
        if (v.label !== phase) {
          phase = v.label;
          gpu = null;
          lastGpu = 0;
        }
        if (v.label.startsWith('Encoding ') && Date.now() - lastGpu > 1500) {
          lastGpu = Date.now();
          const current = phase;
          require('./telemetry')
            .readGpu(v.label.slice(9))
            .then((g) => {
              if (busy && !cancelled && phase === current) gpu = g;
            });
        }
        win.webContents.send('progress', { ...v, gpu });
      },
    });
  } finally {
    busy = false;
  }
});
ipcMain.handle('cancel', () => cancelExport());

ipcMain.handle('media', (_, p) => {
  check(p);
  return require('node:url').pathToFileURL(p).href;
});

ipcMain.handle('save-srt', async (_, cues) => {
  const contents = require('./srt-editor').serialize(cues);
  const r = await dialog.showSaveDialog(win, {
    defaultPath: 'subtitles-edited.srt',
    filters: [{ name: 'SubRip', extensions: ['srt'] }],
  });
  if (r.canceled) return null;
  await fs.promises.writeFile(r.filePath, contents, 'utf8');
  return r.filePath;
});

ipcMain.handle('smart-plan', async (_, d) => {
  validate(d);
  if (busy) throw Error('Busy');
  busy = true;
  cancelled = false;
  try {
    const h = { onProcess: track, cancelled: () => cancelled };
    const smart = require('./smart');
    const m = await engine.probe(d.video, h);
    return {
      ...smart.plan(d, m),
      encoders: d.gpu && d.mode !== 'lossless' ? await smart.detect(d.codec, h) : [],
    };
  } finally {
    busy = false;
  }
});
ipcMain.handle('test-encode', async (_, d) => {
  d = structuredClone(d);
  validate(d);
  check(d.testOutput);
  if (busy) throw Error('Busy');
  busy = true;
  cancelled = false;
  try {
    return await require('./smart').sample(d, {
      raster,
      onProcess: track,
      cancelled: () => cancelled,
    });
  } finally {
    busy = false;
  }
});

const production = require('./production');
const folders = new Set(),
  reserved = new Set();
async function authorizeProject(data) {
  let p = production.readManifest(data),
    paths = production.assets(p),
    missing = paths.filter((f) => !fs.existsSync(f) || !fs.statSync(f).isFile());
  if (missing.length) throw Error('Missing project assets:\n' + missing.join('\n'));
  let unapproved = paths.filter((f) => !allowed.has(f));
  if (unapproved.length) {
    let r = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['Allow referenced files', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: 'Open project and allow access to its referenced local files?',
      detail: unapproved.join('\n'),
    });
    if (r.response !== 0) return null;
  }
  paths.forEach((f) => allowed.add(f));
  return p;
}
ipcMain.handle('project-save', async (_, d) => {
  if (busy) throw Error('Busy');
  const m = production.manifest(d);
  for (const f of production.assets(m.project)) check(f);
  let r = await dialog.showSaveDialog(win, {
    defaultPath: 'project.ves.json',
    filters: [{ name: 'Encoder Studio project', extensions: ['json'] }],
  });
  if (r.canceled) return null;
  if (
    production
      .assets(m.project)
      .some((f) => path.resolve(f).toLowerCase() === path.resolve(r.filePath).toLowerCase())
  )
    throw Error('Cannot overwrite a source asset');
  await fs.promises.writeFile(r.filePath, JSON.stringify(m, null, 2), 'utf8');
  rememberProject(r.filePath);
  return r.filePath;
});
ipcMain.handle('project-open', async () => {
  if (busy) throw Error('Busy');
  let r = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Encoder Studio project', extensions: ['json'] }],
  });
  if (r.canceled) return null;
  return openProjectFile(r.filePaths[0]);
});
ipcMain.handle('project-restore', (_, m) => {
  if (busy) throw Error('Busy');
  return authorizeProject(m);
});
ipcMain.handle('batch-pick', async () => {
  if (busy) throw Error('Busy');
  let r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Video', extensions: ['mp4', 'mkv', 'mov', 'avi', 'webm'] }],
  });
  if (r.canceled) return [];
  r.filePaths.forEach((f) => allowed.add(f));
  return r.filePaths;
});
ipcMain.handle('batch-folder', async () => {
  if (busy) throw Error('Busy');
  let r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  if (r.canceled) return null;
  folders.add(r.filePaths[0]);
  return r.filePaths[0];
});
ipcMain.handle('batch-output', (_, folder, video, mode) => {
  check(video);
  if (!folders.has(folder)) throw Error('Select output folder first');
  let p = production.outputName(folder, video, mode, reserved);
  reserved.add(p.toLowerCase());
  allowed.add(p);
  return p;
});
ipcMain.handle('match-srt', (_, video) => {
  check(video);
  let p = production.matchingSrt(video);
  if (p) allowed.add(p);
  return p;
});
ipcMain.handle('asset-bytes', (_, p) => {
  check(p);
  if (!/\.(gif|apng|png)$/i.test(p)) throw Error('Animation file type unsupported');
  if (fs.statSync(p).size > 64 * 1024 * 1024)
    throw Error('Animation too large for native preview; use Exact frame');
  return fs.readFileSync(p).toString('base64');
});
ipcMain.handle('save-log', async (_, log) => {
  let r = await dialog.showSaveDialog(win, {
    defaultPath: 'encoder-log.json',
    filters: [{ name: 'JSON log', extensions: ['json'] }],
  });
  if (r.canceled) return null;
  await fs.promises.writeFile(r.filePath, JSON.stringify(log, null, 2), 'utf8');
  return r.filePath;
});

function autoPath() {
  return path.join(app.getPath('userData'), 'autosave.ves.json');
}
ipcMain.handle('auto-save', (_, m) => {
  const p = production.readManifest(m);
  for (const f of production.assets(p)) check(f);
  let dest = autoPath(),
    tmp = dest + '.tmp';
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(production.manifest(p)), 'utf8');
  fs.renameSync(tmp, dest);
  return true;
});
ipcMain.handle('auto-load', () => {
  let p = autoPath();
  if (!fs.existsSync(p)) return null;
  if (fs.statSync(p).size > 32 * 1024 * 1024) throw Error('Auto-save exceeds 32 MB');
  return JSON.parse(fs.readFileSync(p, 'utf8'));
});

function recentFile() {
  return path.join(app.getPath('userData'), 'recent-projects.json');
}
function readRecent() {
  try {
    const v = JSON.parse(fs.readFileSync(recentFile(), 'utf8'));
    return Array.isArray(v)
      ? v
          .filter(
            (x) =>
              x &&
              typeof x.path === 'string' &&
              path.isAbsolute(x.path) &&
              typeof x.at === 'string',
          )
          .slice(0, 50)
      : [];
  } catch {
    return [];
  }
}
function writeRecent(items) {
  const dest = recentFile();
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest + '.tmp', JSON.stringify(items.slice(0, 50), null, 2), 'utf8');
  fs.renameSync(dest + '.tmp', dest);
}
function rememberProject(file) {
  try {
    writeRecent([
      { path: file, at: new Date().toISOString() },
      ...readRecent().filter((x) => x.path !== file),
    ]);
  } catch (e) {
    console.warn('Recent project history:', e.message);
  }
}
async function openProjectFile(file) {
  const st = fs.statSync(file);
  if (!st.isFile() || st.size > 32 * 1024 * 1024)
    throw Error('Invalid project file (maximum 32 MB)');
  const p = await authorizeProject(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (p) rememberProject(file);
  return p;
}
ipcMain.handle('recent-projects', () => readRecent());
ipcMain.handle('recent-open', (_, file) => {
  if (busy) throw Error('Busy');
  if (!readRecent().some((x) => x.path === file)) throw Error('Project not in recent history');
  return openProjectFile(file);
});
ipcMain.handle('recent-remove', (_, file) => {
  if (busy) throw Error('Busy');
  writeRecent(readRecent().filter((x) => x.path !== file));
  return true;
});
