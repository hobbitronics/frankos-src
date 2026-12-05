// Runs in a privileged context before the window's page loads. Exposes
// only these specific functions to the page — not all of Node or
// Electron — so the page itself can't reach the filesystem or run
// commands directly.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('harnessAPI', {
  getDefaults: () => ipcRenderer.invoke('harness:get-defaults'),
  precheck: (formValues) => ipcRenderer.invoke('harness:precheck', formValues),
  run: (formValues) => ipcRenderer.invoke('harness:run', formValues),
  cancel: () => ipcRenderer.invoke('harness:cancel'),
  onLog: (callback) => ipcRenderer.on('harness:log', (event, line) => callback(line)),
  onProgress: (callback) => ipcRenderer.on('harness:progress', (event, progress) => callback(progress)),
  onDone: (callback) => ipcRenderer.on('harness:done', (event, result) => callback(result)),
  claimResult: () => ipcRenderer.invoke('harness:claim-result'),
  copyReport: () => ipcRenderer.invoke('harness:copy-report'),
});

contextBridge.exposeInMainWorld('confuserAPI', {
  getStatus: () => ipcRenderer.invoke('confuser:get-status'),
  run: () => ipcRenderer.invoke('confuser:run'),
  cancel: () => ipcRenderer.invoke('confuser:cancel'),
  onLog: (callback) => ipcRenderer.on('confuser:log', (event, line) => callback(line)),
  onProgress: (callback) => ipcRenderer.on('confuser:progress', (event, progress) => callback(progress)),
});

contextBridge.exposeInMainWorld('personaAPI', {
  run: (personaName) => ipcRenderer.invoke('persona:run', personaName),
  cancel: () => ipcRenderer.invoke('persona:cancel'),
  onProgress: (callback) => ipcRenderer.on('persona:progress', (event, progress) => callback(progress)),
  getUrlStatus: () => ipcRenderer.invoke('persona:get-url-status'),
  addUrl: (personaName, url) => ipcRenderer.invoke('persona:add-url', personaName, url),
});

contextBridge.exposeInMainWorld('unlockAPI', {
  getStatus: () => ipcRenderer.invoke('unlock:get-status'),
});

contextBridge.exposeInMainWorld('autorunAPI', {
  getStatus: () => ipcRenderer.invoke('autorun:get-status'),
  setEnabled: (enabled) => ipcRenderer.invoke('autorun:set-enabled', enabled),
  setRunsPerDay: (runsPerDay) => ipcRenderer.invoke('autorun:set-runs-per-day', runsPerDay),
});

contextBridge.exposeInMainWorld('analyzeAPI', {
  run: () => ipcRenderer.invoke('analyze:run'),
  runTrackers: () => ipcRenderer.invoke('analyze-trackers:run'),
  openReport: (outPath) => ipcRenderer.invoke('analyze:open-report', outPath),
});

contextBridge.exposeInMainWorld('statsAPI', {
  getBaseline: () => ipcRenderer.invoke('stats:get-baseline'),
  getPersona: () => ipcRenderer.invoke('stats:get-persona'),
  getSurveillance: () => ipcRenderer.invoke('stats:get-surveillance'),
});

contextBridge.exposeInMainWorld('frankAPI', {
  getStatus: () => ipcRenderer.invoke('frank:get-status'),
  submit: () => ipcRenderer.invoke('frank:submit'),
  submitFeedback: (message) => ipcRenderer.invoke('frank:submit-feedback', message),
});

contextBridge.exposeInMainWorld('setupAPI', {
  getDefaults: () => ipcRenderer.invoke('harness:get-defaults'),
  save: (values) => ipcRenderer.invoke('setup:save', values),
});
