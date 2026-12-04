// Tracks which AI-pricer domains have already been sent to Frank and
// credited with the FrankPoints send bonus -- lifetime, deduped by
// domain, same pattern as surveillance-stats.js. Without this, clicking
// "Send to Frank" again on the same catches would earn the bonus every
// time instead of once per domain.

const fs = require('fs');
const { userDataPath } = require('../lib/app-paths');

const STATS_FILE = userDataPath('harness', 'frank-submit-stats.json');

function loadFrankSubmitStats() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
    return { sentDomains: Array.isArray(saved.sentDomains) ? saved.sentDomains : [] };
  } catch (err) {
    return { sentDomains: [] };
  }
}

function saveFrankSubmitStats(stats) {
  fs.writeFileSync(STATS_FILE, JSON.stringify(stats));
}

// Records that `domains` were just sent to Frank -- deduped against
// domains already credited, so a repeat send of the same catches
// doesn't earn the bonus twice. Returns how many were newly credited.
function recordFrankSubmission(domains) {
  const stats = loadFrankSubmitStats();
  let newlyCredited = 0;
  for (const domain of domains) {
    if (!stats.sentDomains.includes(domain)) {
      stats.sentDomains.push(domain);
      newlyCredited++;
    }
  }
  if (newlyCredited > 0) saveFrankSubmitStats(stats);
  return newlyCredited;
}

module.exports = { loadFrankSubmitStats, recordFrankSubmission };
