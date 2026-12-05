// The noise engine's half of the main process: idle detection, Background
// Mode's daily limit and pacing, and the tray icon. No window of its own -- see main.js at
// the repo root for how this and harness/ui/main.js's harness window are
// wired together into one app, and startEngine() below for this half's
// entry point.
const { app, powerMonitor, Tray, Menu, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
// Must run before any other local module -- several of them compute
// their own user-data file paths (see lib/app-paths.js) the moment
// they're first required, which would make this think there's nothing
// left to migrate even on a machine that still has real, pre-packaging
// data sitting in the old locations.
require('../lib/migrate-legacy-data').migrateLegacyDataIfNeeded();
const { userDataPath } = require('../lib/app-paths');
const { loadAutorunSettings, saveAutorunEnabled, randomWaitMs } = require('../lib/autorun-settings');
const { acquireBrowserLock } = require('../lib/browser-lock');
const rancher = require('./rancher-session');
const comedian = require('./comedian-session');
const yachtBro = require('./yacht-bro-session');
const cheapskate = require('./cheapskate-session');
const jetsetter = require('./jetsetter-session');
const trainEnthusiast = require('./train-enthusiast-session');
const cantPoop = require('./cant-poop-session');
const cantNotPoop = require('./cant-not-poop-session');
const bodybuilder = require('./bodybuilder-session');
const enduranceAthlete = require('./endurance-athlete-session');
const techMaximalist = require('./tech-maximalist-session');
const luddite = require('./luddite-session');
const carnivore = require('./carnivore-session');
const vegan = require('./vegan-session');
const carGuy = require('./car-guy-session');
const birdwatcher = require('./birdwatcher-session');
const northOaks = require('./north-oaks-session');
const welding = require('./welding-session');
const earlyRetiree = require('./early-retiree-session');
const expectingParent = require('./expecting-parent-session');
const batFan = require('./bat-fan-session');
const salamanderLover = require('./salamander-lover-session');
const { recordPersonaActivity, recordPersonaRun } = require('../lib/persona-stats');
const { personaWeight, weightedRandomPick, loadPriorityDomains, loadObservations } = require('../lib/persona-priority');

// Every wired-up persona. Each idle-triggered session picks one of these
// to run its full session — see startPersonaSession() below. file is each
// persona's own engine/*-session.js filename, matching what that same
// file passes to runPersonaSession internally -- personaWeight() needs it
// to look up what's been observed on that persona's own pages.
const PERSONAS = [
  { name: 'Rancher', module: rancher, file: 'rancher-session.js' },
  { name: 'Comedian', module: comedian, file: 'comedian-session.js' },
  { name: 'Yacht Bro', module: yachtBro, file: 'yacht-bro-session.js' },
  { name: 'Cheapskate', module: cheapskate, file: 'cheapskate-session.js' },
  { name: 'Jetsetter', module: jetsetter, file: 'jetsetter-session.js' },
  { name: 'Train Enthusiast', module: trainEnthusiast, file: 'train-enthusiast-session.js' },
  { name: "Can't Poop", module: cantPoop, file: 'cant-poop-session.js' },
  { name: "Can't Not Poop", module: cantNotPoop, file: 'cant-not-poop-session.js' },
  { name: 'Bodybuilder', module: bodybuilder, file: 'bodybuilder-session.js' },
  { name: 'Endurance Athlete', module: enduranceAthlete, file: 'endurance-athlete-session.js' },
  { name: 'Tech Maximalist', module: techMaximalist, file: 'tech-maximalist-session.js' },
  { name: 'Luddite', module: luddite, file: 'luddite-session.js' },
  { name: 'Strict Carnivore', module: carnivore, file: 'carnivore-session.js' },
  { name: 'Strict Vegan', module: vegan, file: 'vegan-session.js' },
  { name: 'Loud Car Guy', module: carGuy, file: 'car-guy-session.js' },
  { name: 'Birdwatcher', module: birdwatcher, file: 'birdwatcher-session.js' },
  { name: 'North Oaks Resident', module: northOaks, file: 'north-oaks-session.js' },
  { name: 'New To Welding', module: welding, file: 'welding-session.js' },
  { name: 'Early Retiree', module: earlyRetiree, file: 'early-retiree-session.js' },
  { name: 'Expecting Parent', module: expectingParent, file: 'expecting-parent-session.js' },
  { name: 'Bat Fan', module: batFan, file: 'bat-fan-session.js' },
  { name: 'Salamander Lover', module: salamanderLover, file: 'salamander-lover-session.js' },
];

const IDLE_THRESHOLD_SECONDS = 120;
const CHECK_INTERVAL_MS = 5000;
const LOG_FILE = userDataPath('engine', 'idle.log');

// Where today's count of Background Mode's own sessions is saved, so a
// restart doesn't forget how many have already run today. This is
// Background Mode's own count -- separate from engine/session-count.json,
// the 10-a-day budget The Great Confuser and manual persona runs use
// (see harness/ui/main.js), so a busy background day never locks the
// operator out of running a persona by hand, and vice versa.
const COUNT_FILE = userDataPath('engine', 'background-run-count.json');

// Background Mode's on/off switch and its runs-per-day choice (2, 5, 10
// or 98) both live in lib/autorun-settings.js -- shared with the harness
// window's Settings page, which is where the operator changes them. Read
// fresh from disk every time rather than once at startup, so a change
// made in the window takes effect on the very next check.
function isAutorunEnabled() {
  return loadAutorunSettings().enabled;
}

function runsPerDayLimit() {
  return loadAutorunSettings().runsPerDay;
}

// Only log/act once when the machine crosses into idle, not on every check.
let wasIdle = false;

// Counts today's sessions and resets when the calendar date changes.
// Loaded from disk on startup so a restart doesn't reset the count.
let sessionsToday = 0;
let currentDay = new Date().toDateString();
loadDailyCount();

// Set while a jittered start is waiting to fire, or while a session is
// actually running, so we don't double-schedule or overlap runs.
let pendingStartTimer = null;
let sessionInProgress = false;
// Set alongside sessionInProgress, for the tray tooltip/menu to name the
// persona currently running -- the tray is the engine's only visible
// surface (see CLAUDE.md: no renderer UI beyond it), so a background run
// otherwise happens with nothing on screen to say which persona it is.
let currentPersonaName = null;

function loadDailyCount() {
  sessionsToday = 0;
  try {
    const saved = JSON.parse(fs.readFileSync(COUNT_FILE, 'utf8'));
    if (saved.day === currentDay) {
      sessionsToday = saved.count;
    }
  } catch (err) {
    // No count file yet, or it's unreadable/corrupt — start today at 0.
  }
}

function saveDailyCount() {
  fs.writeFileSync(COUNT_FILE, JSON.stringify({ day: currentDay, count: sessionsToday }));
}

function resetDailyCountIfNewDay() {
  const today = new Date().toDateString();
  if (today !== currentDay) {
    currentDay = today;
    sessionsToday = 0;
    saveDailyCount();
  }
}

function startPersonaSession() {
  pendingStartTimer = null;

  // Checked again here, not just when the wait was first scheduled — the
  // operator may have flipped the checkbox off, or picked a lower
  // runs-per-day number, during the wait, and this is the actual point
  // of no return.
  if (!isAutorunEnabled()) {
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} autorun is turned off — skipping this scheduled session\n`);
    return;
  }
  // A wait can cross midnight, so roll the count over before checking it.
  resetDailyCountIfNewDay();
  if (sessionsToday >= runsPerDayLimit()) {
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} today's background limit is already reached — skipping this scheduled session\n`);
    return;
  }
  // Only one thing drives Chrome at a time: a scan, a manual persona run
  // or The Confuser in the harness window holds this same lock.
  const releaseBrowserLock = acquireBrowserLock();
  if (!releaseBrowserLock) {
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} browser session already running — skipping this scheduled session\n`);
    return;
  }

  try {
    sessionInProgress = true;
    sessionsToday += 1;
    saveDailyCount();

    // Soft-weighted toward personas whose own pages have shown trackers the
    // harness's own measurements say are actually watching this household
    // (see lib/persona-priority.js) -- loaded fresh each time rather than
    // once at startup, so today's weighting reflects the latest observation
    // and harness data, not whatever it looked like when the engine booted.
    const priorityDomains = loadPriorityDomains();
    const observations = loadObservations();
    const persona = weightedRandomPick(PERSONAS, (candidate) =>
      personaWeight(candidate.file, { priorityDomains, observations })
    );
    currentPersonaName = persona.name;
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} starting persona session: ${persona.name}\n`);

    persona.module
      .runSession()
      .then(() => {
        // runSession() itself skips past any URL that fails to load (see
        // runPersonaSession in lib/persona-runtime.js) rather than aborting
        // the whole session, so this only ever runs once the full list has
        // actually been attempted. ACTIVE_URLS, not DEV_URLS, so this stays
        // correct once a persona's wired to its real list -- and reads it
        // fresh here rather than capturing a stale length, since a URL that
        // failed 3 times in a row during this very session gets spliced out
        // of that same array before this callback runs.
        recordPersonaActivity(persona.name, persona.module.ACTIVE_URLS.length);
        recordPersonaRun(persona.name);
      })
      .catch((err) => {
        console.error('Persona session failed:', err);
      })
      .finally(() => {
        sessionInProgress = false;
        currentPersonaName = null;
        releaseBrowserLock();
      });
  } catch (err) {
    sessionInProgress = false;
    currentPersonaName = null;
    releaseBrowserLock();
    throw err;
  }
}

// Queues up the next background session, if one is allowed right now:
// Background Mode is on, nothing is already running or waiting to start,
// and today's runs-per-day limit hasn't been reached. The session starts
// after a random wait (see randomWaitMs in lib/autorun-settings.js),
// never immediately.
function scheduleNextSessionIfAllowed() {
  if (sessionInProgress || pendingStartTimer) return;
  if (!isAutorunEnabled()) return;

  const limit = runsPerDayLimit();
  if (sessionsToday >= limit) return;

  pendingStartTimer = setTimeout(startPersonaSession, randomWaitMs(limit));
}

function checkIdle() {
  resetDailyCountIfNewDay();

  const idleSeconds = powerMonitor.getSystemIdleTime();
  const isIdle = idleSeconds >= IDLE_THRESHOLD_SECONDS;

  if (isIdle && !wasIdle) {
    const timestamp = new Date().toISOString();
    fs.appendFileSync(LOG_FILE, `${timestamp} idle\n`);
  }

  // Asked on every check while the computer is idle, not only at the
  // moment it first goes idle -- that's what lets one session follow
  // another for as long as the operator stays away, each after its own
  // random wait, until they come back or today's limit is reached.
  if (isIdle) {
    scheduleNextSessionIfAllowed();
  }

  // The user came back before the waiting session started: cancel it rather
  // than opening a persona session while they're actively using the machine.
  if (!isIdle && wasIdle && pendingStartTimer) {
    clearTimeout(pendingStartTimer);
    pendingStartTimer = null;
  }

  wasIdle = isIdle;
}

// The engine's only visible presence -- see tray-icons/ for the three
// states (idle/persona-on/paused), imported from the "Persona icon
// system design" Claude Design project and hand-translated here as
// plain PNGs, same as every other icon in this app started as an SVG
// mockup and got translated by hand (see CLAUDE.md).
const TRAY_ICONS_DIR = path.join(__dirname, 'tray-icons');
let tray = null;

function trayState() {
  if (sessionInProgress) return 'persona-on';
  if (!isAutorunEnabled()) return 'paused';
  return 'idle';
}

function trayTooltip(state) {
  if (state === 'persona-on') return `FrankOS — running ${currentPersonaName || 'a persona'} now`;
  if (state === 'paused') return 'FrankOS — background mode is off';
  return 'FrankOS — waiting for you to step away';
}

// macOS's menu bar expects an icon around 22x22pt -- the source PNGs are
// rendered at 64x64 for crisp downscaling (see the design-import commit),
// but hand them to Tray at that size unresized and the icon just never
// renders in the menu bar at all, with no error anywhere to explain why.
const TRAY_ICON_SIZE = 22;

// Loads one of the three tray PNGs, throwing a clear error instead of
// handing Electron's Tray an empty image if the file's missing -- an
// empty image makes `new Tray()` itself throw a much less useful error,
// and on a fresh clone (or one that hasn't pulled since these PNGs were
// added) that's exactly what would otherwise happen here.
function loadTrayImage(state) {
  const iconPath = path.join(TRAY_ICONS_DIR, `${state}.png`);
  const image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) {
    throw new Error(`Tray icon missing or unreadable: ${iconPath} (git pull? this file should be in the repo)`);
  }
  return image.resize({ width: TRAY_ICON_SIZE, height: TRAY_ICON_SIZE });
}

function updateTrayIcon() {
  if (!tray) return;
  const state = trayState();
  const image = loadTrayImage(state);
  // Idle and paused are plain black-on-transparent, so macOS can tint
  // them itself for a light or dark menu bar. persona-on's teal dot is
  // real color, not something a template image can show -- macOS would
  // just flatten it to black -- so that's the one state that opts out.
  image.setTemplateImage(state !== 'persona-on');
  tray.setImage(image);
  tray.setToolTip(trayTooltip(state));
}

// callbacks.onOpenWindow opens (or focuses, if already open) the harness
// window; callbacks.onCheckForUpdates triggers a manual update check --
// both passed in from main.js at the repo root rather than required
// directly, so this file never has to import anything from harness/ or
// lib/auto-update.js (see CLAUDE.md: the engine never imports the
// harness).
function updateTrayMenu(callbacks) {
  if (!tray) return;
  const enabled = isAutorunEnabled();
  const items = [{ label: 'Open FrankOS', click: () => callbacks.onOpenWindow() }, { type: 'separator' }];
  // Only shown while a background session is actually running -- the
  // tray is the only place this ever becomes visible, since a background
  // run has no window of its own to show it in.
  if (sessionInProgress && currentPersonaName) {
    items.push({ label: `Now running: ${currentPersonaName}`, enabled: false }, { type: 'separator' });
  }
  items.push(
    { label: enabled ? 'Background Mode is On' : 'Background Mode is Off', enabled: false },
    { type: 'separator' },
    {
      label: enabled ? 'Turn Off Background Mode' : 'Turn On Background Mode',
      click: () => {
        saveAutorunEnabled(!enabled);
        updateTrayMenu(callbacks);
        updateTrayIcon();
      },
    },
    { type: 'separator' },
    { label: 'Check for Updates', click: () => callbacks.onCheckForUpdates() },
    { type: 'separator' },
    { label: 'Quit FrankOS', click: () => app.quit() }
  );
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

// Failing to set up the tray icon shouldn't take the whole background
// engine down with it -- the idle-detection/persona-running loop below
// is the actual point of this file, the tray is just a status light on
// top of it. Logged to idle.log too, since a window-less app crashing
// silently would otherwise be very hard to notice or debug.
function createTray(callbacks) {
  try {
    tray = new Tray(loadTrayImage('idle'));
    updateTrayMenu(callbacks);
    updateTrayIcon();
  } catch (err) {
    console.error('Could not create the tray icon:', err.message);
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} could not create the tray icon: ${err.message}\n`);
  }
}

// The engine's actual entry point -- called once, after app.whenReady(),
// by main.js at the repo root (alongside that same file starting up the
// harness window's own half of the app and lib/auto-update.js). See
// updateTrayMenu() above for what each callback does.
function startEngine(callbacks) {
  createTray(callbacks);
  setInterval(() => {
    checkIdle();
    // Covers every way the tray's own state could have changed since the
    // last tick: a session starting/finishing, or Background Mode being
    // flipped from the harness window's Settings checkbox rather than
    // from this tray's own menu (which already refreshes itself
    // immediately on click, without waiting for this). No-ops if the
    // tray itself failed to create -- see createTray() above.
    updateTrayIcon();
    updateTrayMenu(callbacks);
  }, CHECK_INTERVAL_MS);
}

module.exports = { startEngine };
