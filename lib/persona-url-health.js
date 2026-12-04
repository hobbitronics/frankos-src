// Tracks each URL's consecutive pass/fail streak, shared by BOTH real
// runs (lib/persona-runtime.js, used by every engine/*-session.js and by
// the harness window's persona:run/confuser:run) and the standalone,
// manual engine/persona-smoke-test.js -- a URL that's actually dead gets
// caught and removed however it's found, not only when someone happens
// to run the smoke test separately.

const fs = require('fs');
const { userDataPath } = require('./app-paths');
const { removeOverrideUrl } = require('./persona-url-overrides');
const { recordUrlRemoved } = require('./persona-removed-tracker');

// Consecutive failures before a URL gets pulled from its persona's own
// REAL_URLS. A success resets a URL's own count to zero, so one bad
// visit (a site briefly down, a timeout) never costs it anything -- only
// a URL that keeps failing, run after run, actually gets removed.
const FAIL_THRESHOLD = 3;

const FAILURE_COUNTS_FILE = userDataPath('engine', 'persona-url-failures.json');

function loadFailureCounts() {
  try {
    return JSON.parse(fs.readFileSync(FAILURE_COUNTS_FILE, 'utf8'));
  } catch (err) {
    return {};
  }
}

function saveFailureCounts(counts) {
  fs.writeFileSync(FAILURE_COUNTS_FILE, JSON.stringify(counts, null, 2));
}

// Records whether one URL visit (from a real run or a smoke-test check)
// succeeded or failed. Returns true if this call removed it from
// REAL_URLS (so the caller can log it, or splice its own in-memory copy
// of that persona's URL list), false otherwise.
function recordUrlOutcome(file, url, ok) {
  const counts = loadFailureCounts();
  const fileCounts = counts[file] || {};
  let removed = false;

  if (ok) {
    delete fileCounts[url];
  } else {
    fileCounts[url] = (fileCounts[url] || 0) + 1;

    if (fileCounts[url] >= FAIL_THRESHOLD) {
      removeOverrideUrl(file, url);
      recordUrlRemoved(file);
      removed = true;
      delete fileCounts[url];
    }
  }

  if (Object.keys(fileCounts).length > 0) counts[file] = fileCounts;
  else delete counts[file];
  saveFailureCounts(counts);

  return removed;
}

module.exports = { recordUrlOutcome, FAIL_THRESHOLD };
