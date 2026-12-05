require('./guard');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'frankos-update-test-'));
const app = { isPackaged: false, setName() {}, getPath: () => testRoot, getVersion: () => '0.0.0' };
let checks = 0;
const listeners = new Map();
const autoUpdater = {
  on: (name, listener) => listeners.set(name, listener),
  checkForUpdates: async () => { checks += 1; },
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app, dialog: { showMessageBox: async () => ({ response: 1 }) } };
  if (request === 'electron-updater') return { autoUpdater };
  return originalLoad.call(this, request, parent, isMain);
};
const updater = require('../lib/auto-update');

test.after(() => {
  Module._load = originalLoad;
  fs.rmSync(testRoot, { recursive: true, force: true });
});

test('update checks are skipped unpackaged and use mocked timers when packaged', () => {
  updater.checkNow();
  assert.equal(checks, 0);
  app.isPackaged = true;
  const originalTimeout = globalThis.setTimeout;
  const originalInterval = globalThis.setInterval;
  let firstCheck;
  let interval;
  globalThis.setTimeout = (callback, delay) => { firstCheck = { callback, delay }; return 1; };
  globalThis.setInterval = (callback, delay) => { interval = { callback, delay }; return 1; };
  try {
    updater.startAutoUpdate();
    assert.equal(autoUpdater.autoDownload, true);
    assert.equal(autoUpdater.autoInstallOnAppQuit, true);
    assert.equal(firstCheck.delay, 60000);
    assert.equal(interval.delay, 6 * 60 * 60 * 1000);
    firstCheck.callback();
    assert.equal(checks, 1);
    assert.equal(listeners.has('update-downloaded'), true);
  } finally {
    globalThis.setTimeout = originalTimeout;
    globalThis.setInterval = originalInterval;
  }
});