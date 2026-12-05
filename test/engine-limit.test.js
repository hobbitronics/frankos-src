require('./guard');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'frankos-limit-test-'));
process.env.HOME = testRoot;
process.env.TMPDIR = testRoot;
// os.tmpdir() reads TEMP/TMP on Windows, not TMPDIR.
process.env.TEMP = testRoot;
process.env.TMP = testRoot;
process.env.XDG_CONFIG_HOME = path.join(testRoot, 'config');
process.env.APPDATA = path.join(testRoot, 'appdata');
const appData = path.join(testRoot, 'app');
const engineData = path.join(appData, 'engine');
fs.mkdirSync(engineData, { recursive: true });
const settingsFile = path.join(engineData, 'autorun-settings.json');
const countFile = path.join(engineData, 'background-run-count.json');
const saveSettings = (runsPerDay) => fs.writeFileSync(settingsFile, JSON.stringify({ enabled: true, runsPerDay }));
const savedCount = () => JSON.parse(fs.readFileSync(countFile, 'utf8')).count;
saveSettings(5);
// Background Mode keeps its own count; the engine reads it once at load.
fs.writeFileSync(countFile, JSON.stringify({ day: new Date().toDateString(), count: 2 }));

const electron = {
  app: { setName() {}, getPath: () => appData },
  powerMonitor: { getSystemIdleTime: () => 120 },
  Tray: class { setImage() {} setToolTip() {} setContextMenu() {} },
  Menu: { buildFromTemplate: () => ({}) },
  nativeImage: { createFromPath: () => ({ isEmpty: () => false, resize: () => ({ setTemplateImage() {} }) }) },
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electron;
  return originalLoad.call(this, request, parent, isMain);
};
const migrationPath = require.resolve('../lib/migrate-legacy-data');
require.cache[migrationPath] = {
  id: migrationPath,
  filename: migrationPath,
  loaded: true,
  exports: { migrateLegacyDataIfNeeded: () => {} },
};
const engine = require('../engine/main');
const { acquireBrowserLock } = require('../lib/browser-lock');

test.after(() => {
  Module._load = originalLoad;
  fs.rmSync(testRoot, { recursive: true, force: true });
});

// Captures the engine's interval and its delayed-start timer instead of
// running them on a clock. Each test drives them by hand.
let tick;
let delayedStart;
function withFakeTimers(fn) {
  const originalInterval = globalThis.setInterval;
  const originalTimeout = globalThis.setTimeout;
  globalThis.setInterval = (callback) => { tick = callback; return 1; };
  globalThis.setTimeout = (callback) => { delayedStart = callback; return 1; };
  try {
    return fn();
  } finally {
    globalThis.setInterval = originalInterval;
    globalThis.setTimeout = originalTimeout;
  }
}
function scheduleNext() {
  delayedStart = null;
  withFakeTimers(() => tick());
  assert.equal(typeof delayedStart, 'function', 'an idle tick should schedule a session');
  return delayedStart;
}

test('a delayed background run respects a limit lowered during the wait', () => {
  withFakeTimers(() => engine.startEngine({ onOpenWindow() {}, onCheckForUpdates() {} }));
  const start = scheduleNext();
  saveSettings(2);
  start();
  assert.equal(savedCount(), 2);
  saveSettings(5);
});

test('a busy browser skips the background run without using up a slot', () => {
  const start = scheduleNext();
  const release = acquireBrowserLock();
  try {
    start();
    assert.equal(savedCount(), 2);
  } finally {
    release();
  }
});

test('a background run takes the browser lock and releases it when the session ends', async () => {
  const start = scheduleNext();
  start();
  assert.equal(savedCount(), 3);
  assert.equal(acquireBrowserLock(), null, 'the lock is held while the session runs');
  // test/guard.js makes the Playwright launch reject, so the session
  // fails quickly; the lock must still come back.
  let release = null;
  for (let i = 0; i < 50 && !release; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    release = acquireBrowserLock();
  }
  assert.equal(typeof release, 'function', 'the lock is released after the session');
  release();
});
