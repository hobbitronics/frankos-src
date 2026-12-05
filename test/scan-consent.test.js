require('./guard');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const Module = require('node:module');
const { acquireBrowserLock } = require('../lib/browser-lock');

const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'frankos-consent-test-'));
process.env.HOME = testRoot;
process.env.TMPDIR = testRoot;
// os.tmpdir() reads TEMP/TMP on Windows, not TMPDIR.
process.env.TEMP = testRoot;
process.env.TMP = testRoot;
process.env.XDG_CONFIG_HOME = path.join(testRoot, 'config');
process.env.APPDATA = path.join(testRoot, 'appdata');
const appData = path.join(testRoot, 'app');
fs.mkdirSync(path.join(appData, 'harness'), { recursive: true });
fs.writeFileSync(path.join(appData, 'harness', 'config.local.js'), "module.exports = { chromeProfileDir: '/dummy-profile' };\n");

const handlers = new Map();
let response = 0;
let captures = 0;
let captureWait = null;
class FakeWindow {
  constructor(options) {
    this.options = options;
    this.webContents = {
      on() {}, setWindowOpenHandler() {}, send() {},
      mainFrame: { url: pathToFileURL(path.join(__dirname, '../harness/ui/index.html')).href },
    };
  }
  static fromWebContents() { return {}; }
  loadFile() {}
  on() {}
  isDestroyed() { return false; }
  isMinimized() { return false; }
  show() {}
  focus() {}
}
const electron = {
  app: { setName() {}, getPath: () => appData },
  BrowserWindow: FakeWindow,
  ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
  clipboard: {},
  shell: {},
  dialog: { showMessageBox: async () => ({ response }) },
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electron;
  return originalLoad.call(this, request, parent, isMain);
};

const capturePath = require.resolve('../harness/capture');
require.cache[capturePath] = {
  id: capturePath,
  filename: capturePath,
  loaded: true,
  exports: {
    isChromeRunning: () => false,
    saveLocalProfileConfig: () => {},
    runCapture: async () => { captures += 1; if (captureWait) await captureWait; return { outPath: null, cancelled: false }; },
  },
};
const migrationPath = require.resolve('../lib/migrate-legacy-data');
require.cache[migrationPath] = {
  id: migrationPath,
  filename: migrationPath,
  loaded: true,
  exports: { migrateLegacyDataIfNeeded: () => {} },
};
const ui = require('../harness/ui/main');
ui.registerIpcHandlers();
const window = ui.showWindow();
const event = { sender: window.webContents, senderFrame: window.webContents.mainFrame };

test.after(() => {
  Module._load = originalLoad;
  fs.rmSync(testRoot, { recursive: true, force: true });
});

test('the scan handler cannot start a capture without explicit confirmation', async () => {
  const run = handlers.get('harness:run');
  const values = { useDefaultUrls: true, saveReport: false };
  const cancelled = await run(event, values);
  assert.equal(cancelled.ok, false);
  assert.equal(captures, 0);

  response = 1;
  const confirmed = await run(event, values);
  assert.equal(confirmed.ok, true);
  assert.equal(captures, 1);
});

test('the Electron window isolates and sandboxes its renderer', () => {
  assert.equal(window.options.webPreferences.contextIsolation, true);
  assert.equal(window.options.webPreferences.nodeIntegration, false);
  assert.equal(window.options.webPreferences.sandbox, true);
  assert.notEqual(window.options.webPreferences.webSecurity, false);
  assert.notEqual(window.options.webPreferences.allowRunningInsecureContent, true);
});

test('a second scan cannot overlap an active scan', async () => {
  const run = handlers.get('harness:run');
  const values = { useDefaultUrls: true, saveReport: false };
  let release;
  captureWait = new Promise((resolve) => { release = resolve; });
  response = 1;
  const first = run(event, values);
  try {
    const second = await run(event, values);
    assert.equal(second.ok, false);
    assert.match(second.error, /already running/);
    const persona = await handlers.get('persona:run')(event, 'Birdwatcher');
    const confuser = await handlers.get('confuser:run')(event);
    assert.match(persona.error, /already running/);
    assert.match(confuser.error, /already running/);
  } finally {
    release();
    await first;
    captureWait = null;
  }
});

test('IPC rejects other renderers, subframes, and malformed scan input', async () => {
  const run = handlers.get('harness:run');
  assert.throws(() => run({ sender: {}, senderFrame: event.senderFrame }, {}), /Untrusted IPC sender/);
  assert.throws(() => run({ sender: event.sender, senderFrame: { url: event.senderFrame.url } }, {}), /Untrusted IPC sender/);
  const result = await run(event, { useDefaultUrls: false, customUrls: ['file:///etc/passwd'] });
  assert.equal(result.ok, false);
  assert.match(result.error, /valid HTTP/);
});
test('precheck reports bad URLs and a busy browser before the page navigates away', () => {
  const precheck = handlers.get('harness:precheck');
  const noScheme = precheck(event, { useDefaultUrls: false, customUrls: ['example.com/item'] });
  assert.equal(noScheme.ok, false);
  assert.match(noScheme.error, /example\.com\/item/);
  assert.equal(precheck(event, { useDefaultUrls: false, customUrls: [] }).ok, false);
  assert.equal(precheck(event, undefined).ok, false);
  assert.equal(precheck(event, { useDefaultUrls: false, customUrls: ['https://example.test/p'] }).ok, true);

  const release = acquireBrowserLock();
  try {
    const busy = precheck(event, { useDefaultUrls: true, customUrls: [] });
    assert.equal(busy.ok, false);
    assert.match(busy.error, /already running/);
  } finally {
    release();
  }
  assert.equal(precheck(event, { useDefaultUrls: true, customUrls: [] }).ok, true);
});

test('Background Mode settings handlers also reject untrusted senders', () => {
  for (const channel of ['autorun:get-status', 'autorun:set-enabled', 'autorun:set-runs-per-day']) {
    assert.throws(() => handlers.get(channel)({ sender: {}, senderFrame: event.senderFrame }, 98), /Untrusted IPC sender/, channel);
  }
});

test('a scan result broadcast before the home page loaded can still be claimed once', async () => {
  const run = handlers.get('harness:run');
  const claim = handlers.get('harness:claim-result');
  response = 0;
  const cancelled = await run(event, { useDefaultUrls: true, customUrls: [], saveReport: false });
  assert.equal(cancelled.ok, false);
  assert.deepEqual(claim(event), cancelled);
  assert.equal(claim(event), null, 'a result is handed out only once');

  await run(event, { useDefaultUrls: true, customUrls: [], saveReport: false });
  const pending = run(event, { useDefaultUrls: true, customUrls: [], saveReport: false });
  assert.equal(claim(event), null, 'a new scan clears the previous result');
  await pending;
});
