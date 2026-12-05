require('./guard');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');
const { isAppPage, protectWindow, resolveReportPath } = require('../harness/ui/security');

test('allows only bundled app pages, including query strings and fragments', () => {
  const index = pathToFileURL(path.join(__dirname, '../harness/ui/index.html')).href;
  assert.equal(isAppPage(`${index}?activity=spy#feedbackCard`), true);
  assert.equal(isAppPage('https://example.com/index.html'), false);
  assert.equal(isAppPage(pathToFileURL(path.join(__dirname, '../harness/ui/preload.js')).href), false);
  assert.equal(isAppPage('file:///etc/passwd'), false);
  assert.equal(isAppPage('not a URL'), false);
});

test('blocks untrusted navigations and new windows', () => {
  let navigate;
  let open;
  const window = { webContents: {
    on: (name, handler) => { if (name === 'will-navigate') navigate = handler; },
    setWindowOpenHandler: (handler) => { open = handler; },
  } };
  protectWindow(window);
  let blocked = false;
  navigate({ preventDefault: () => { blocked = true; } }, 'https://example.com');
  assert.equal(blocked, true);
  assert.deepEqual(open(), { action: 'deny' });
});

test('only opens actual text reports inside the report directory', { skip: process.platform === 'win32' }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frankos-report-test-'));
  try {
    const baseline = path.join(root, 'baseline');
    fs.mkdirSync(baseline);
    const report = path.join(baseline, 'report.txt');
    const outside = path.join(root, 'outside.txt');
    fs.writeFileSync(report, 'report');
    fs.writeFileSync(outside, 'outside');
    fs.symlinkSync(outside, path.join(baseline, 'link.txt'));
    assert.equal(resolveReportPath(baseline, report), fs.realpathSync(report));
    assert.equal(resolveReportPath(baseline, path.join(baseline, 'link.txt')), null);
    assert.equal(resolveReportPath(baseline, outside), null);
    assert.equal(resolveReportPath(baseline, baseline), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
test('every page script parses as a classic (non-module) script', () => {
  const uiDir = path.join(__dirname, '../harness/ui');
  for (const page of fs.readdirSync(uiDir).filter((name) => name.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(uiDir, page), 'utf8');
    for (const [, attrs, src] of html.matchAll(/<script([^>]*)\ssrc="([^"]+)"/g)) {
      if (/type="module"/.test(attrs)) continue;
      const code = fs.readFileSync(path.join(uiDir, src), 'utf8');
      assert.doesNotThrow(() => new vm.Script(code, { filename: src }), `${page} loads ${src}`);
    }
  }
});

test('only https links leave the app, and only through the real browser', () => {
  let open;
  const window = { webContents: { on() {}, setWindowOpenHandler: (handler) => { open = handler; } } };
  const opened = [];
  protectWindow(window, { openExternal: (url) => opened.push(url) });
  for (const url of ['https://buymeacoffee.com/frankos', 'http://example.com/', 'file:///etc/passwd',
    'javascript:alert(1)', 'https://user:pass@example.com/']) {
    assert.deepEqual(open({ url }), { action: 'deny' });
  }
  assert.deepEqual(opened, ['https://buymeacoffee.com/frankos']);
});
