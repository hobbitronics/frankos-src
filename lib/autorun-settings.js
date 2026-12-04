// Background Mode's two saved settings: whether it's on at all, and how
// many persona sessions it may run on its own in one day.
//
// Both the background engine (engine/main.js, which obeys these) and the
// harness window (harness/ui/main.js, whose Settings page changes them)
// read and write the same small JSON file through this one module, so
// neither can save its own setting and accidentally wipe the other's.
//
// Off by default: running personas in the background without the
// operator asking for it isn't something to default on.

const fs = require('fs');
const { userDataPath } = require('./app-paths');

const AUTORUN_SETTINGS_FILE = userDataPath('engine', 'autorun-settings.json');

// The only choices the Settings page offers. There is deliberately no
// "unlimited" -- every choice is still a hard daily limit (see
// CLAUDE.md: the engine never runs uncapped).
const RUNS_PER_DAY_CHOICES = [2, 5, 10, 98];
const DEFAULT_RUNS_PER_DAY = 2;

// Anything that isn't one of the four choices (a missing value, a
// hand-edited file, a typo) falls back to the gentlest setting rather
// than being trusted as-is.
function validRunsPerDay(value) {
  return RUNS_PER_DAY_CHOICES.includes(value) ? value : DEFAULT_RUNS_PER_DAY;
}

// How long Background Mode waits before each session it starts -- a
// random time between these two, so runs never land on a fixed rhythm.
// There is always a minimum gap, so two sessions can never run
// back-to-back. The top choice (98) needs shorter waits than the others
// or 98 sessions simply wouldn't fit in one day; it is still spaced out,
// still random, and still stops at 98.
const MIN_WAIT_MINUTES = 5;
const MAX_WAIT_MINUTES = 40;
const MAX_WAIT_MINUTES_AT_TOP_CHOICE = 15;

function maxWaitMinutes(runsPerDay) {
  return runsPerDay === 98 ? MAX_WAIT_MINUTES_AT_TOP_CHOICE : MAX_WAIT_MINUTES;
}

function randomWaitMs(runsPerDay) {
  const minutes = MIN_WAIT_MINUTES + Math.random() * (maxWaitMinutes(runsPerDay) - MIN_WAIT_MINUTES);
  return minutes * 60 * 1000;
}

function loadAutorunSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(AUTORUN_SETTINGS_FILE, 'utf8'));
    return { enabled: saved.enabled === true, runsPerDay: validRunsPerDay(saved.runsPerDay) };
  } catch (err) {
    // No settings file yet, or it's unreadable -- off, gentlest setting.
    return { enabled: false, runsPerDay: DEFAULT_RUNS_PER_DAY };
  }
}

function saveAutorunSettings(settings) {
  fs.writeFileSync(AUTORUN_SETTINGS_FILE, JSON.stringify(settings));
}

// Each of these changes one setting and keeps the other exactly as it was.
function saveAutorunEnabled(enabled) {
  const current = loadAutorunSettings();
  saveAutorunSettings({ enabled: enabled === true, runsPerDay: current.runsPerDay });
}

function saveRunsPerDay(runsPerDay) {
  const current = loadAutorunSettings();
  saveAutorunSettings({ enabled: current.enabled, runsPerDay: validRunsPerDay(runsPerDay) });
}

module.exports = {
  AUTORUN_SETTINGS_FILE,
  RUNS_PER_DAY_CHOICES,
  DEFAULT_RUNS_PER_DAY,
  validRunsPerDay,
  MIN_WAIT_MINUTES,
  maxWaitMinutes,
  randomWaitMs,
  loadAutorunSettings,
  saveAutorunEnabled,
  saveRunsPerDay,
};
