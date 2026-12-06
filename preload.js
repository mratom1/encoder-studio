const { contextBridge, ipcRenderer } = require('electron');
let appVersion = '6.9.1';
try {
  appVersion = require('./package.json').version || appVersion;
} catch {
  // Keep the bridge available in stripped/dev preload contexts.
}
contextBridge.exposeInMainWorld('studio', {
  version: appVersion,
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  recentProjects: () => ipcRenderer.invoke('recent-projects'),
  openRecent: (p) => ipcRenderer.invoke('recent-open', p),
  removeRecent: (p) => ipcRenderer.invoke('recent-remove', p),
  autoSave: (m) => ipcRenderer.invoke('auto-save', m),
  autoLoad: () => ipcRenderer.invoke('auto-load'),
  projectSave: (d) => ipcRenderer.invoke('project-save', d),
  projectOpen: () => ipcRenderer.invoke('project-open'),
  projectRestore: (m) => ipcRenderer.invoke('project-restore', m),
  batchPick: () => ipcRenderer.invoke('batch-pick'),
  batchFolder: () => ipcRenderer.invoke('batch-folder'),
  batchOutput: (f, v, m) => ipcRenderer.invoke('batch-output', f, v, m),
  matchSrt: (v) => ipcRenderer.invoke('match-srt', v),
  assetBytes: (p) => ipcRenderer.invoke('asset-bytes', p),
  saveLog: (v) => ipcRenderer.invoke('save-log', v),
  smartPlan: (d) => ipcRenderer.invoke('smart-plan', d),
  testEncode: (d) => ipcRenderer.invoke('test-encode', d),
  saveSrt: (c) => ipcRenderer.invoke('save-srt', c),
  media: (p) => ipcRenderer.invoke('media', p),
  pick: (kind, options) => ipcRenderer.invoke('pick', kind, options),
  font: (p) => ipcRenderer.invoke('font', p),
  probe: (p) => ipcRenderer.invoke('probe', p),
  read: (p) => ipcRenderer.invoke('read', p),
  preview: (d) => ipcRenderer.invoke('preview', d),
  export: (d) => ipcRenderer.invoke('export', d),
  cancel: () => ipcRenderer.invoke('cancel'),
  progress: (fn) => ipcRenderer.on('progress', (_, v) => fn(v)),
});
