// Tracks how many of a persona's REAL_URLS have been auto-removed (see
// engine/persona-smoke-test.js) since the operator last added one back
// via the harness window's "Add a URL" control. That control only shows
// up once this count reaches 2 for a given persona (see
// harness/ui/main.js's persona:get-url-status), and adding a URL clears
// it back to zero rather than it building up forever.

const fs = require('fs');
const { userDataPath } = require('./app-paths');

const COUNTS_FILE = userDataPath('engine', 'persona-removed-since-add.json');

function loadRemovedCounts() {
  try {
    return JSON.parse(fs.readFileSync(COUNTS_FILE, 'utf8'));
  } catch (err) {
    return {};
  }
}

function saveRemovedCounts(counts) {
  fs.writeFileSync(COUNTS_FILE, JSON.stringify(counts, null, 2));
}

function recordUrlRemoved(file) {
  const counts = loadRemovedCounts();
  counts[file] = (counts[file] || 0) + 1;
  saveRemovedCounts(counts);
}

function clearRemovedCount(file) {
  const counts = loadRemovedCounts();
  if (counts[file]) {
    delete counts[file];
    saveRemovedCounts(counts);
  }
}

module.exports = { loadRemovedCounts, recordUrlRemoved, clearRemovedCount };
