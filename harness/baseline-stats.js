// Tracks lifetime baseline-scan stats across every run, whether started
// from the clickable harness window or the terminal (`npm run harness`)
// -- both go through runCapture() in capture.js, which is what calls
// recordSiteScanned()/recordScanRunCompleted() below, so the count shown
// in the window reflects every scan that's actually happened, not just
// ones launched from the window itself.

const fs = require('fs');
const { userDataPath } = require('../lib/app-paths');
const { todayStr, computeStreak } = require('../lib/date-streak');

const STATS_FILE = userDataPath('harness', 'baseline-stats.json');

function loadBaselineStats() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
    return {
      sitesScannedAllTime: saved.sitesScannedAllTime || 0,
      scanRunsAllTime: saved.scanRunsAllTime || 0,
      activityDates: Array.isArray(saved.activityDates) ? saved.activityDates : [],
    };
  } catch (err) {
    return { sitesScannedAllTime: 0, scanRunsAllTime: 0, activityDates: [] };
  }
}

function saveBaselineStats(stats) {
  fs.writeFileSync(STATS_FILE, JSON.stringify(stats));
}

// Called once per product read (its real+fresh pair, plus any deep-browse
// pages), right after it finishes -- same reasoning as
// lib/persona-stats.js's recordPersonaActivity: a run that's interrupted
// partway still gets credit for what it actually read.
function recordSiteScanned() {
  const stats = loadBaselineStats();
  stats.sitesScannedAllTime += 1;
  const today = todayStr();
  if (!stats.activityDates.includes(today)) stats.activityDates.push(today);
  saveBaselineStats(stats);
  return stats;
}

// Called once, after a run's product list has been fully worked through.
function recordScanRunCompleted() {
  const stats = loadBaselineStats();
  stats.scanRunsAllTime += 1;
  saveBaselineStats(stats);
  return stats;
}

module.exports = { loadBaselineStats, recordSiteScanned, recordScanRunCompleted, computeStreak };
