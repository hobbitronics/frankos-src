// Tracks a lifetime, non-deduped count of every third-party tracker
// spotted during a scan (see classifyTrackers in capture.js) -- every
// sighting counts, even the same tracker on the same site run to run.
// This feeds FrankPoints as a "background noise" signal, which is a
// different job than analyze.js's saved-capture tracker breakdown (that
// one counts distinct trackers/domains, not raw sightings).

const fs = require('fs');
const { userDataPath } = require('../lib/app-paths');

const STATS_FILE = userDataPath('harness', 'tracker-stats.json');

function loadTrackerStats() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
    return { trackersSeenAllTime: saved.trackersSeenAllTime || 0 };
  } catch (err) {
    return { trackersSeenAllTime: 0 };
  }
}

function saveTrackerStats(stats) {
  fs.writeFileSync(STATS_FILE, JSON.stringify(stats));
}

// Called once per page capture (real + fresh combined) with however many
// trackers were seen on it.
function recordTrackersSeen(count) {
  if (!count) return loadTrackerStats();
  const stats = loadTrackerStats();
  stats.trackersSeenAllTime += count;
  saveTrackerStats(stats);
  return stats;
}

module.exports = { loadTrackerStats, recordTrackersSeen };
