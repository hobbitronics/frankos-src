// Shared between engine/main.js (the idle-triggered background engine)
// and harness/ui/main.js (The Confuser's manual runs) -- both processes
// record into the same file, so "how many personas have you tried" and
// "how many pages has The Confuser visited, all-time" reflect every real
// run, not just runs started from one place or the other.

const fs = require('fs');
const { userDataPath } = require('./app-paths');
const { todayStr, computeStreak } = require('./date-streak');

const STATS_FILE = userDataPath('engine', 'persona-stats.json');

function loadPersonaStats() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
    return {
      pagesVisitedAllTime: saved.pagesVisitedAllTime || 0,
      activatedPersonas: Array.isArray(saved.activatedPersonas) ? saved.activatedPersonas : [],
      activityDates: Array.isArray(saved.activityDates) ? saved.activityDates : [],
      personaRunCounts: saved.personaRunCounts && typeof saved.personaRunCounts === 'object' ? saved.personaRunCounts : {},
    };
  } catch (err) {
    return { pagesVisitedAllTime: 0, activatedPersonas: [], activityDates: [], personaRunCounts: {} };
  }
}

function savePersonaStats(stats) {
  fs.writeFileSync(STATS_FILE, JSON.stringify(stats));
}

// Records that one persona was actually run just now: pagesVisited more
// pages read under its name, and (the first time) a checkmark on the
// persona roster. Called once per page visited, right after it succeeds,
// so a run that stops partway (daily cap, a crash) still gets credit for
// whatever it actually did instead of losing it all to an end-of-run
// batch that never happens.
function recordPersonaActivity(personaName, pagesVisited = 1) {
  const stats = loadPersonaStats();
  if (!stats.activatedPersonas.includes(personaName)) stats.activatedPersonas.push(personaName);
  stats.pagesVisitedAllTime += pagesVisited;
  const today = todayStr();
  if (!stats.activityDates.includes(today)) stats.activityDates.push(today);
  savePersonaStats(stats);
  return stats;
}

// Records that one persona finished a run (background or manual) --
// once per run, not once per page the way recordPersonaActivity above is
// called. Separate from activatedPersonas (a persona is either in that
// list or not, forever) so the roster can show how many times a persona
// has actually run instead of just whether it ever has.
function recordPersonaRun(personaName) {
  const stats = loadPersonaStats();
  stats.personaRunCounts[personaName] = (stats.personaRunCounts[personaName] || 0) + 1;
  savePersonaStats(stats);
  return stats;
}

module.exports = { loadPersonaStats, recordPersonaActivity, recordPersonaRun, computeStreak };
