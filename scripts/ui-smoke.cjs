const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const errors = [];
app.on('web-contents-created', (_, contents) => {
  contents.on('console-message', (event) => {
    if (event.level === 'error') errors.push(event.message);
  });
  contents.on('render-process-gone', (_, details) => errors.push(details.reason));
});
app.setPath('appData', fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'encoder-ui-')));
require('../main');
const deadline = setTimeout(() => {
  console.error('UI smoke test timed out');
  app.exit(1);
}, 30000);
app.whenReady().then(async () => {
  try {
    const win = BrowserWindow.getAllWindows().find((item) => item.isVisible());
    await new Promise((resolve) => {
      if (!win.webContents.isLoading()) resolve();
      else win.webContents.once('did-finish-load', resolve);
    });
    for (const [width, height] of [
      [1440, 940],
      [1000, 700],
    ]) {
      win.setSize(width, height);
      const result = await win.webContents
        .executeJavaScript(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
        const button = document.getElementById('emptyOpen');
        const rect = button.getBoundingClientRect();
        const tabs = [...document.querySelectorAll('[data-tab]')];
        for (const tab of tabs) tab.click();
        tabs[0].click();
        resolve({title: document.title, bridge: typeof window.studio, tabs: tabs.length,
          about: tabs.some(tab => tab.dataset.tab === 'about'),
          visible: rect.width > 0 && rect.bottom < innerHeight,
          overflow: document.documentElement.scrollWidth > innerWidth});
      })))`);
      assert.equal(result.tabs, 5);
      assert.equal(result.about, true);
      assert.equal(result.bridge, 'object');
      assert.equal(result.visible, true);
      assert.equal(result.overflow, false);
      fs.mkdirSync(path.join(__dirname, '../artifacts'), { recursive: true });
      const screenshot = await win.webContents.capturePage();
      fs.writeFileSync(
        path.join(__dirname, `../artifacts/workspace-${width}.png`),
        screenshot.toPNG(),
      );
    }
    assert.deepEqual(errors, []);
    console.log('PASS Electron renderer, preload, inspector tabs and both window sizes');
    clearTimeout(deadline);
    app.exit(0);
  } catch (error) {
    console.error(error);
    clearTimeout(deadline);
    app.exit(1);
  }
});
