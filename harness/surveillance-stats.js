// Tracks which sites have ever been caught during a baseline (or Catch
// AI Pricers) scan -- see checkForSurveillancePricing() in capture.js
// for what actually triggers a catch: a script from the "Personalization
// / Dynamic Pricing" category in tracker-domains.json (vendors like
// Dynamic Yield or Monetate whose whole business is serving different
// customers different experiences), a page response that varies by
// cookie, or the real and fresh profile actually being shown different
// prices on the same page -- the last one being the most direct evidence
// there is, since it's a measured difference rather than a sign a site
// is merely capable of personalizing.

const fs = require('fs');
const { userDataPath } = require('../lib/app-paths');

const STATS_FILE = userDataPath('harness', 'surveillance-stats.json');

function loadSurveillanceStats() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
    return {
      flaggedDomains: Array.isArray(saved.flaggedDomains) ? saved.flaggedDomains : [],
      // domain -> why it was caught (which signals fired, the tracker(s)
      // seen, the prices compared, which URL) -- kept in its own map
      // rather than folded into flaggedDomains itself, so every existing
      // reader of flaggedDomains as a plain list of domain strings
      // (FrankPoints, Send to Frank, the roster page's own summary line)
      // doesn't need to change.
      reasons: saved.reasons && typeof saved.reasons === 'object' ? saved.reasons : {},
    };
  } catch (err) {
    return { flaggedDomains: [], reasons: {} };
  }
}

function saveSurveillanceStats(stats) {
  fs.writeFileSync(STATS_FILE, JSON.stringify(stats));
}

// Records that `domain` was just caught, and why -- deduped by domain,
// same as before: revisiting an already-flagged domain on a later run
// doesn't inflate the count or overwrite its original reason.
function recordSurveillancePricerFound(domain, reason) {
  const stats = loadSurveillanceStats();
  if (!stats.flaggedDomains.includes(domain)) {
    stats.flaggedDomains.push(domain);
    if (reason) stats.reasons[domain] = reason;
    saveSurveillanceStats(stats);
  }
  return stats;
}

module.exports = { loadSurveillanceStats, recordSurveillancePricerFound };
