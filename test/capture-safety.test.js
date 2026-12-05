require('./guard');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'frankos-test-'));
process.env.HOME = testRoot;
process.env.TMPDIR = testRoot;
// os.tmpdir() reads TEMP/TMP on Windows, not TMPDIR.
process.env.TEMP = testRoot;
process.env.TMP = testRoot;
process.env.XDG_CONFIG_HOME = path.join(testRoot, 'config');
process.env.APPDATA = path.join(testRoot, 'appdata');

const { chromium } = require('playwright');
const { runCapture, readProductPrice, safeCapture, wqlLikeLiteral } = require('../harness/capture');
const { USER_DATA_DIR } = require('../lib/app-paths');
const { openPersonaContext, visitOneSite } = require('../lib/persona-runtime');
const originalLaunch = chromium.launchPersistentContext;
const originalCopy = fs.cpSync;
const profileDir = path.join(testRoot, 'source-profile');
const scanConfig = { chromeProfileDir: profileDir, productUrls: ['https://example.test/product'] };
fs.mkdirSync(profileDir);
fs.writeFileSync(path.join(profileDir, 'sensitive'), 'test data');

test.after(() => {
  chromium.launchPersistentContext = originalLaunch;
  fs.cpSync = originalCopy;
  fs.rmSync(testRoot, { recursive: true, force: true });
});

function assertNoTemporaryProfiles() {
  assert.deepEqual(fs.readdirSync(testRoot).filter((name) => name.startsWith('frankos-harness-')), []);
}

test('removes partial profile copies when copying fails', async () => {
  fs.cpSync = (source, destination) => {
    fs.writeFileSync(path.join(destination, 'partial'), 'test data');
    throw new Error('copy failed');
  };
  try {
    await assert.rejects(runCapture(scanConfig, { saveReport: false }), /copy failed/);
    assertNoTemporaryProfiles();
  } finally {
    fs.cpSync = originalCopy;
  }
});

test('new application data directories are private', { skip: process.platform === 'win32' }, () => {
  assert.equal(fs.statSync(USER_DATA_DIR).mode & 0o077, 0);
});

test('persona contexts disable extensions and sync', async () => {
  let initialized = false;
  chromium.launchPersistentContext = async (directory, options) => {
    assert.equal(options.acceptDownloads, false);
    assert.ok(options.args.includes('--disable-extensions'));
    assert.ok(options.args.includes('--disable-sync'));
    return { addInitScript: async () => { initialized = true; } };
  };
  try {
    await openPersonaContext(path.join(testRoot, 'persona'), { playwright: {}, platform: 'test' });
    assert.equal(initialized, true);
    await assert.rejects(visitOneSite({}, 'file:///etc/passwd'), /Only HTTP/);
  } finally {
    chromium.launchPersistentContext = originalLaunch;
  }
});

test('does not follow symlinks when copying the profile', { skip: process.platform === 'win32' }, async () => {
  const outside = path.join(testRoot, 'outside');
  const link = path.join(profileDir, 'linked-data');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'sensitive'), 'outside data');
  fs.symlinkSync(outside, link, 'dir');
  chromium.launchPersistentContext = async (copiedProfile) => {
    assert.equal(fs.existsSync(path.join(copiedProfile, 'sensitive')), true);
    assert.equal(fs.existsSync(path.join(copiedProfile, 'linked-data')), false);
    throw new Error('test launch stopped');
  };
  try {
    await assert.rejects(runCapture(scanConfig, { saveReport: false }), /test launch stopped/);
    assertNoTemporaryProfiles();
    assert.equal(fs.readFileSync(path.join(outside, 'sensitive'), 'utf8'), 'outside data');
  } finally {
    chromium.launchPersistentContext = originalLaunch;
    fs.unlinkSync(link);
  }
});

test('closes the first browser and removes copies when the second launch fails', async () => {
  let launches = 0;
  let closed = false;
  chromium.launchPersistentContext = async (directory, options) => {
    launches += 1;
    assert.equal(options.acceptDownloads, false);
    assert.ok(options.args.includes('--disable-extensions'));
    assert.ok(options.args.includes('--disable-sync'));
    if (launches === 2) throw new Error('fresh launch failed');
    return { close: async () => { closed = true; } };
  };
  try {
    await assert.rejects(runCapture(scanConfig, { saveReport: false }), /fresh launch failed/);
    assert.equal(closed, true);
    assertNoTemporaryProfiles();
  } finally {
    chromium.launchPersistentContext = originalLaunch;
  }
});

test('rejects invalid scan URLs before copying a profile or launching a browser', async () => {
  for (const productUrls of [[], ['file:///etc/passwd'], ['https://user:password@example.com/'], 'https://example.test']) {
    await assert.rejects(runCapture({ ...scanConfig, productUrls }), /at least one HTTP/);
  }
  assertNoTemporaryProfiles();
});

test('a navigation timeout is reported and page listeners are removed', async () => {
  const page = new EventEmitter();
  page.goto = async () => { throw new Error('navigation timed out'); };
  const result = await safeCapture(() => readProductPrice(page, 'https://example.test/'));
  assert.deepEqual(result, { error: 'navigation timed out' });
  assert.equal(page.listenerCount('request'), 0);
  assert.equal(page.listenerCount('response'), 0);
});

test('blocked pages do not retain prices or screenshots, even with bad JSON responses', async () => {
  const page = new EventEmitter();
  let evaluations = 0;
  let screenshots = 0;
  page.goto = async () => {
    page.emit('response', {
      request: () => ({ isNavigationRequest: () => false }),
      headers: () => ({ 'content-type': 'application/json' }),
      json: async () => { throw new Error('malformed response'); },
    });
  };
  page.title = async () => 'Access denied';
  page.evaluate = async () => {
    evaluations += 1;
    return evaluations === 1 ? { prices: [10], items: [] } : 'Access denied $10.00';
  };
  page.screenshot = async () => { screenshots += 1; };
  const result = await readProductPrice(page, 'https://example.test/', { screenshotPath: '/unused' });
  assert.equal(result.likelyBlocked, true);
  assert.deepEqual(result.pricesFound, []);
  assert.equal(screenshots, 0);
  assert.equal(page.listenerCount('response'), 0);
});
test('WQL LIKE patterns match underscores and percent signs literally', () => {
  assert.equal(wqlLikeLiteral('C:\\Users\\john_smith\\100%\\[x]'), 'C:\\\\Users\\\\john[_]smith\\\\100[%]\\\\[[]x]');
});

test('a failed launch explains the likely cause', async () => {
  chromium.launchPersistentContext = async () => { throw new Error('profile locked'); };
  try {
    await assert.rejects(runCapture(scanConfig, { saveReport: false }), /profile locked.*quit it completely/);
  } finally {
    chromium.launchPersistentContext = originalLaunch;
  }
});

test('temporary profiles are created inside the test folder', () => {
  // If this fails, the cleanup assertions above are checking the wrong folder.
  assert.ok(fs.realpathSync(os.tmpdir()).startsWith(fs.realpathSync(testRoot)));
});

test('a symlinked profile folder is copied from its target, not skipped', { skip: process.platform === 'win32' }, async () => {
  const linkedProfile = path.join(testRoot, 'linked-profile');
  fs.symlinkSync(profileDir, linkedProfile, 'dir');
  chromium.launchPersistentContext = async (copiedProfile) => {
    assert.equal(fs.readFileSync(path.join(copiedProfile, 'sensitive'), 'utf8'), 'test data');
    throw new Error('test launch stopped');
  };
  try {
    await assert.rejects(runCapture({ ...scanConfig, chromeProfileDir: linkedProfile }, { saveReport: false }), /test launch stopped/);
    assertNoTemporaryProfiles();
  } finally {
    chromium.launchPersistentContext = originalLaunch;
    fs.unlinkSync(linkedProfile);
  }
});
