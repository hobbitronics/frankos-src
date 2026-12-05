require('./guard');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'frankos-paths-test-'));
process.env.HOME = testRoot;
process.env.TMPDIR = testRoot;
// os.tmpdir() reads TEMP/TMP on Windows, not TMPDIR.
process.env.TEMP = testRoot;
process.env.TMP = testRoot;
process.env.XDG_CONFIG_HOME = path.join(testRoot, 'config');
process.env.APPDATA = path.join(testRoot, 'appdata');

const { USER_DATA_DIR, userDataPath } = require('../lib/app-paths');

test.after(() => {
  fs.rmSync(testRoot, { recursive: true, force: true });
});

test('a data folder that cannot be made private is not used', { skip: process.platform === 'win32' }, () => {
  const originalChmod = fs.chmodSync;
  fs.chmodSync = () => { throw new Error('operation not permitted'); };
  try {
    assert.throws(() => userDataPath('stats.json'), /Could not make the FrankOS data folder private/);
  } finally {
    fs.chmodSync = originalChmod;
  }
});

// Runs after the failure above: a failed attempt must not count as done.
test('an existing world-readable data directory is made private on first use', { skip: process.platform === 'win32' }, () => {
  assert.ok(USER_DATA_DIR.startsWith(testRoot));
  fs.mkdirSync(USER_DATA_DIR, { recursive: true });
  fs.chmodSync(USER_DATA_DIR, 0o755);
  userDataPath('stats.json');
  assert.equal(fs.statSync(USER_DATA_DIR).mode & 0o077, 0);
});
