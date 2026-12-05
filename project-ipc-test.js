/* Exercise the real project IPC handlers with a temporary disk and a mock
 * Electron dialog/app bridge. Does not launch Electron. */
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  Module = require('node:module');
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ves-project-ipc-')),
    handlers = new Map();
  let savePath,
    openPath,
    userData = path.join(tmp, 'userdata');
  const mock = {
    app: {
      getPath: (k) => (k === 'appData' ? tmp : userData),
      setPath: (k, p) => {
        userData = p;
      },
      whenReady: () => new Promise(() => {}),
      on: () => {},
    },
    BrowserWindow: class {},
    ipcMain: { handle: (k, v) => handlers.set(k, v) },
    dialog: {
      showSaveDialog: async () => ({ canceled: false, filePath: savePath }),
      showOpenDialog: async () => ({ canceled: false, filePaths: [openPath] }),
      showMessageBox: async () => ({ response: 0 }),
    },
  };
  const original = Module._load;
  Module._load = function (id, ...args) {
    if (id === 'electron') return mock;
    return original.call(this, id, ...args);
  };
  try {
    require('./main');
    Module._load = original;
    const call = (name, ...args) => handlers.get(name)({}, ...args);
    const source = path.join(tmp, 'movie.mp4'),
      image = path.join(tmp, 'image.png');
    fs.writeFileSync(source, 'fixture');
    fs.writeFileSync(image, 'fixture');
    const d = {
      video: source,
      time: 1.234,
      extra: {},
      tracks: [],
      cues: [{ start: 0.2, end: 1.4, text: 'မြန်မာစာ' }],
      sub: { enabled: true, x: 0.5, y: 0.9 },
      text: { enabled: false, x: 0.5, y: 0.5 },
      logo: { enabled: true, path: image, x: 0.5, y: 0.5, opacity: 52, motion: { rotation: 90 } },
      mode: 'quality',
      verification: 'smart',
      codec: 'hevc',
    };
    const manifest = require('./production').manifest(d);
    assert.deepEqual(await call('project-restore', manifest), manifest.project);
    savePath = path.join(tmp, 'movie.ves.json');
    assert.equal(await call('project-save', d), savePath);
    assert.equal(JSON.parse(fs.readFileSync(savePath, 'utf8')).project.logo.opacity, 52);
    const first = call('recent-projects');
    assert.equal(first.length, 1);
    assert.equal(first[0].path, savePath);
    const restored = await call('recent-open', savePath);
    assert.equal(restored.cues[0].text, 'မြန်မာစာ');
    assert.equal(restored.logo.motion.rotation, 90);
    assert.equal(restored.time, 1.234);
    assert.equal(call('auto-save', manifest), true);
    assert.deepEqual(call('auto-load'), manifest);
    assert.throws(
      () => call('recent-open', path.join(tmp, 'unauthorized.json')),
      /not in recent history/,
    );
    assert.equal(call('recent-remove', savePath), true);
    assert.equal(call('recent-projects').length, 0);
    assert(fs.existsSync(savePath));
    openPath = savePath;
    assert.equal((await call('project-open')).video, source);
    assert.equal(call('recent-projects').length, 1);
    fs.unlinkSync(image);
    await assert.rejects(call('recent-open', savePath), /Missing project assets/);
    console.log(
      'PASS actual project IPC handlers with mocked Electron bridge: disk save/open, recent history, autosave, remove history without deleting project, missing-asset and unauthorized-path checks',
    );
  } finally {
    Module._load = original;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
