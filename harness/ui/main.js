// The harness half of the main process: a clickable front end for
// harness/capture.js's existing, read-only measurement logic. Never
// imported by anything under engine/ (see CLAUDE.md) — this file is free
// to import engine/ persona modules itself, just not the other way
// around. See main.js at the repo root for how this and engine/main.js's
// tray/idle-detection half are wired together into one app, and
// showWindow() / registerIpcHandlers() below for this half's entry
// points.

const { app, BrowserWindow, ipcMain, clipboard, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { isAppPage, protectWindow, resolveReportPath } = require('./security');
const { isHttpUrl } = require('../../lib/safe-links');
const { acquireBrowserLock, isBrowserLockHeld } = require('../../lib/browser-lock');
// Must run before any other local module -- several of them compute
// their own user-data file paths (see lib/app-paths.js) the moment
// they're first required, which would make this think there's nothing
// left to migrate even on a machine that still has real, pre-packaging
// data sitting in the old locations.
require('../../lib/migrate-legacy-data').migrateLegacyDataIfNeeded();
const { userDataPath, userDataDirPath } = require('../../lib/app-paths');
const { runCapture, isChromeRunning, saveLocalProfileConfig } = require('../capture');
const { analyzeBaseline, analyzeTrackers } = require('../analyze');

// config.js requires config.local.js internally, and both stay cached by
// Node's require system for the life of this process — so saving new
// profile settings from the setup page wouldn't show up anywhere without
// this: it clears both from the cache and re-requires config.js fresh,
// which is cheap enough to just call every time the current profile
// settings actually matter (never in a hot loop). Clearing a path
// nothing has cached yet (e.g. config.local.js before it's ever been
// saved) is a safe no-op -- deleting a key that was never there.
function getFreshConfig() {
  const configPath = require.resolve('../config');
  delete require.cache[configPath];
  delete require.cache[userDataPath('harness', 'config.local.js')];
  return require(configPath);
}

function needsSetup() {
  const freshConfig = getFreshConfig();
  return !freshConfig.chromeProfileDir || freshConfig.chromeProfileDir === 'REPLACE_ME';
}

// Same cache-busting reasoning as getFreshConfig above, for the
// separate (and separately gitignored) Frank-submit URL.
function getFreshFrankSubmitConfig() {
  const configPath = require.resolve('../frank-submit-config');
  delete require.cache[configPath];
  delete require.cache[userDataPath('harness', 'frank-submit-config.local.js')];
  return require(configPath);
}
const { loadBaselineStats, computeStreak: computeBaselineStreak } = require('../baseline-stats');
const { loadSurveillanceStats } = require('../surveillance-stats');
const { recordFrankSubmission } = require('../frank-submit-stats');
const { getUnlockStatus, POINTS_PER_FRANK_SUBMISSION } = require('../frankpoints');
const { openPersonaContext, visitOneSite } = require('../../lib/persona-runtime');
const { discoverNewUrl } = require('../../lib/persona-discovery');
const {
  urlWeight,
  weightedShuffle,
  loadPriorityDomains,
  loadObservations,
  personaPriorityDetail,
  pickSessionUrls,
} = require('../../lib/persona-priority');
const { loadPersonaStats, recordPersonaActivity, recordPersonaRun, computeStreak: computePersonaStreak } = require('../../lib/persona-stats');
const { addOverrideUrl } = require('../../lib/persona-url-overrides');
const { loadAutorunSettings, saveAutorunEnabled, saveRunsPerDay } = require('../../lib/autorun-settings');
const { loadRemovedCounts, clearRemovedCount } = require('../../lib/persona-removed-tracker');
const { recordUrlOutcome } = require('../../lib/persona-url-health');
const rancher = require('../../engine/rancher-session');
const comedian = require('../../engine/comedian-session');
const yachtBro = require('../../engine/yacht-bro-session');
const cheapskate = require('../../engine/cheapskate-session');
const jetsetter = require('../../engine/jetsetter-session');
const trainEnthusiast = require('../../engine/train-enthusiast-session');
const cantPoop = require('../../engine/cant-poop-session');
const cantNotPoop = require('../../engine/cant-not-poop-session');
const bodybuilder = require('../../engine/bodybuilder-session');
const enduranceAthlete = require('../../engine/endurance-athlete-session');
const techMaximalist = require('../../engine/tech-maximalist-session');
const luddite = require('../../engine/luddite-session');
const carnivore = require('../../engine/carnivore-session');
const vegan = require('../../engine/vegan-session');
const carGuy = require('../../engine/car-guy-session');
const birdwatcher = require('../../engine/birdwatcher-session');
const northOaks = require('../../engine/north-oaks-session');
const welding = require('../../engine/welding-session');
const earlyRetiree = require('../../engine/early-retiree-session');
const expectingParent = require('../../engine/expecting-parent-session');
const batFan = require('../../engine/bat-fan-session');
const salamanderLover = require('../../engine/salamander-lover-session');

// The daily budget for sessions the operator starts by hand from this
// window: "Put on a persona" uses one, and The Great Confuser uses one
// per persona it touches. Counted in engine/session-count.json.
// Background Mode does NOT draw from this budget -- it has its own
// separate daily count and its own runs-per-day limit (see
// engine/main.js and lib/autorun-settings.js), so a busy background day
// never locks the operator out of running a persona by hand.
const SESSION_COUNT_FILE = userDataPath('engine', 'session-count.json');
const MAX_SESSIONS_PER_DAY = 10;

// Same folder harness/analyze.js reads from — kept here too so
// analyze:open-report (below) can check a path it's asked to open is
// actually inside it before ever handing it to the OS.
const BASELINE_DIR = userDataDirPath('baseline');

// Every wired-up persona, with its own profile folder and its own URL
// list -- ACTIVE_URLS, same one each persona's own runSession() uses,
// so this never drifts out of sync with whether a persona is still on
// its dev-mode placeholders or has gone live. The Confuser mixes all
// of these together into one shuffled sequence rather than running
// each persona's list start to finish — see confuser:run below.
const CONFUSER_PERSONAS = [
  { name: 'Rancher', profileDir: rancher.PROFILE_DIR, file: 'rancher-session.js', urls: rancher.ACTIVE_URLS, device: rancher.DEVICE },
  { name: 'Comedian', profileDir: comedian.PROFILE_DIR, file: 'comedian-session.js', urls: comedian.ACTIVE_URLS, device: comedian.DEVICE },
  { name: 'Yacht Bro', profileDir: yachtBro.PROFILE_DIR, file: 'yacht-bro-session.js', urls: yachtBro.ACTIVE_URLS, device: yachtBro.DEVICE },
  { name: 'Cheapskate', profileDir: cheapskate.PROFILE_DIR, file: 'cheapskate-session.js', urls: cheapskate.ACTIVE_URLS, device: cheapskate.DEVICE },
  { name: 'Jetsetter', profileDir: jetsetter.PROFILE_DIR, file: 'jetsetter-session.js', urls: jetsetter.ACTIVE_URLS, device: jetsetter.DEVICE },
  {
    name: 'Train Enthusiast',
    profileDir: trainEnthusiast.PROFILE_DIR,
    file: 'train-enthusiast-session.js',
    urls: trainEnthusiast.ACTIVE_URLS,
    device: trainEnthusiast.DEVICE,
  },
  { name: "Can't Poop", profileDir: cantPoop.PROFILE_DIR, file: 'cant-poop-session.js', urls: cantPoop.ACTIVE_URLS, device: cantPoop.DEVICE },
  {
    name: "Can't Not Poop",
    profileDir: cantNotPoop.PROFILE_DIR,
    file: 'cant-not-poop-session.js',
    urls: cantNotPoop.ACTIVE_URLS,
    device: cantNotPoop.DEVICE,
  },
  { name: 'Bodybuilder', profileDir: bodybuilder.PROFILE_DIR, file: 'bodybuilder-session.js', urls: bodybuilder.ACTIVE_URLS, device: bodybuilder.DEVICE },
  {
    name: 'Endurance Athlete',
    profileDir: enduranceAthlete.PROFILE_DIR,
    file: 'endurance-athlete-session.js',
    urls: enduranceAthlete.ACTIVE_URLS,
    device: enduranceAthlete.DEVICE,
  },
  {
    name: 'Tech Maximalist',
    profileDir: techMaximalist.PROFILE_DIR,
    file: 'tech-maximalist-session.js',
    urls: techMaximalist.ACTIVE_URLS,
    device: techMaximalist.DEVICE,
  },
  { name: 'Luddite', profileDir: luddite.PROFILE_DIR, file: 'luddite-session.js', urls: luddite.ACTIVE_URLS, device: luddite.DEVICE },
  { name: 'Strict Carnivore', profileDir: carnivore.PROFILE_DIR, file: 'carnivore-session.js', urls: carnivore.ACTIVE_URLS, device: carnivore.DEVICE },
  { name: 'Strict Vegan', profileDir: vegan.PROFILE_DIR, file: 'vegan-session.js', urls: vegan.ACTIVE_URLS, device: vegan.DEVICE },
  { name: 'Loud Car Guy', profileDir: carGuy.PROFILE_DIR, file: 'car-guy-session.js', urls: carGuy.ACTIVE_URLS, device: carGuy.DEVICE },
  {
    name: 'Birdwatcher',
    profileDir: birdwatcher.PROFILE_DIR,
    file: 'birdwatcher-session.js',
    urls: birdwatcher.ACTIVE_URLS,
    device: birdwatcher.DEVICE,
  },
  {
    name: 'North Oaks Resident',
    profileDir: northOaks.PROFILE_DIR,
    file: 'north-oaks-session.js',
    urls: northOaks.ACTIVE_URLS,
    device: northOaks.DEVICE,
  },
  { name: 'New To Welding', profileDir: welding.PROFILE_DIR, file: 'welding-session.js', urls: welding.ACTIVE_URLS, device: welding.DEVICE },
  {
    name: 'Early Retiree',
    profileDir: earlyRetiree.PROFILE_DIR,
    file: 'early-retiree-session.js',
    urls: earlyRetiree.ACTIVE_URLS,
    device: earlyRetiree.DEVICE,
  },
  {
    name: 'Expecting Parent',
    profileDir: expectingParent.PROFILE_DIR,
    file: 'expecting-parent-session.js',
    urls: expectingParent.ACTIVE_URLS,
    device: expectingParent.DEVICE,
  },
  { name: 'Bat Fan', profileDir: batFan.PROFILE_DIR, file: 'bat-fan-session.js', urls: batFan.ACTIVE_URLS, device: batFan.DEVICE },
  {
    name: 'Salamander Lover',
    profileDir: salamanderLover.PROFILE_DIR,
    file: 'salamander-lover-session.js',
    urls: salamanderLover.ACTIVE_URLS,
    device: salamanderLover.DEVICE,
  },
];

// A short pause between page visits so they don't start in the exact same
// instant — much shorter than the engine's idle-trigger jitter (which
// exists to make an unattended background start look less mechanical).
// The Confuser is a manual click the operator is watching, so there's no
// reason to hide it or delay it by tens of minutes.
const MIN_VISIT_GAP_MS = 10 * 1000;
const MAX_VISIT_GAP_MS = 30 * 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// One shuffled queue mixing a random subset of every persona's URLs —
// the whole point of The Confuser: not persona A's list top to bottom,
// then persona B's, but pages from every persona mixed into one random
// order. Each persona only contributes a subset of its own list (see
// pickSessionUrls in lib/persona-priority.js), the same as a solo
// persona session does, so a Confuser run isn't always the exact same
// pages either.
//
// Both which pages get included and the order they end up in are
// soft-weighted (see lib/persona-priority.js) toward pages that have
// shown trackers the harness's own measurements say are actually
// watching this household -- every persona still contributes something
// every run, this only leans which pages and which order, so a run that
// gets cut short (the daily session cap, the operator cancelling) is
// more likely to have already reached the pages that matter more.
function buildConfuserQueue() {
  const priorityDomains = loadPriorityDomains();
  const observations = loadObservations();

  const entries = CONFUSER_PERSONAS.flatMap((persona) => {
    const urls = pickSessionUrls(persona.urls, persona.file, { priorityDomains, observations });
    return urls.map((url) => ({
      personaName: persona.name,
      profileDir: persona.profileDir,
      device: persona.device,
      file: persona.file,
      url,
    }));
  });

  return weightedShuffle(entries, (entry) => urlWeight(entry.file, entry.url, { priorityDomains, observations }));
}

// Same plain-language description progress.js's own copy renders on the
// roster page -- duplicated here rather than shared, since progress.js
// runs in the renderer with no Node access (it only ever talks to this
// process over IPC, per preload.js), so it can't require() a module this
// file could export instead. Null for a domain caught before reasons
// were recorded, so an old catch still sends, just without a reason.
function describeSurveillanceReason(reason) {
  if (!reason) return null;
  const parts = [];
  if (reason.realPrice != null && reason.freshPrice != null) {
    parts.push(`showed you $${reason.realPrice.toFixed(2)} vs. $${reason.freshPrice.toFixed(2)} fresh`);
  }
  if (reason.trackers && reason.trackers.length > 0) {
    parts.push(`loaded a personalization/dynamic-pricing script (${reason.trackers.join(', ')})`);
  }
  if (reason.signals && reason.signals.includes('cookie_varies')) {
    parts.push('its response varies by cookie');
  }
  if (reason.structuredPrice != null && reason.renderedPrice != null) {
    parts.push(`its own listed price ($${reason.structuredPrice.toFixed(2)}) didn't match what was shown on screen ($${reason.renderedPrice.toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join('; ') : null;
}

function todayKey() {
  return new Date().toDateString();
}

function loadSessionsToday() {
  try {
    const saved = JSON.parse(fs.readFileSync(SESSION_COUNT_FILE, 'utf8'));
    if (saved.day === todayKey()) return saved.count;
  } catch (err) {
    // No count file yet, or today's date doesn't match what's saved —
    // either way, today starts at 0.
  }
  return 0;
}

function saveSessionsToday(count) {
  fs.writeFileSync(SESSION_COUNT_FILE, JSON.stringify({ day: todayKey(), count }));
}

function confuserStatus() {
  const sessionsToday = loadSessionsToday();
  return {
    sessionsToday,
    maxSessionsPerDay: MAX_SESSIONS_PER_DAY,
    remaining: Math.max(0, MAX_SESSIONS_PER_DAY - sessionsToday),
  };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 820,
    height: 820,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // A link to somewhere outside the app (e.g. the footer's "Support
  // FrankOS" link) opens in the operator's real browser instead of a new
  // Electron window; anything other than an https: link is just blocked.
  // See protectWindow in security.js.
  protectWindow(win, { openExternal: (url) => shell.openExternal(url) });
  // First boot (or anytime the Chrome profile settings have been
  // cleared/never set) lands on the settings page instead of the scan
  // page — there's nothing useful to do here until that's filled in.
  win.loadFile(path.join(__dirname, needsSetup() ? 'settings.html' : 'index.html'));
  return win;
}

// Sends every console.log/warn/error line to the window while fn runs, in
// addition to printing it normally, then restores console afterward. This
// lets runCapture's existing progress messages show up in the window
// without changing a single line inside capture.js.
async function withCapturedConsole(onLine, fn) {
  const original = { log: console.log, warn: console.warn, error: console.error };
  const relay = (write) => (...args) => {
    onLine(args.map(String).join(' '));
    write(...args);
  };
  console.log = relay(original.log);
  console.warn = relay(original.warn);
  console.error = relay(original.error);
  try {
    return await fn();
  } finally {
    console.log = original.log;
    console.warn = original.warn;
    console.error = original.error;
  }
}

// Tracks the one harness window this app ever has open at a time, so
// re-opening it (the tray menu's "Open FrankOS", or clicking the tray
// icon) focuses the existing window instead of creating a second one.
let win = null;

// The harness window's entry point -- called by main.js at the repo root
// once the app is ready, and again from the tray menu any time the
// window's been closed. Safe to call repeatedly: closing this window no
// longer quits the app (see main.js's own window-all-closed handler), so
// this is the only way back to it afterward.
function showWindow() {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return win;
  }
  win = createWindow();
  win.on('closed', () => {
    win = null;
  });
  return win;
}

// Same idea as showWindow(), but for the app menu's "About FrankOS" --
// makes sure the window exists and is focused, then navigates it to the
// About page specifically rather than whatever it would normally open to.
function showAboutPage() {
  const window = showWindow();
  window.loadFile(path.join(__dirname, 'about.html'));
  return window;
}

// Path of the most recently saved report, so the "copy to clipboard"
// button knows what to read without the renderer having to pass a
// filesystem path back in.
let lastReportPath = null;

function handle(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents ||
        !event.senderFrame || event.senderFrame !== win.webContents.mainFrame || !isAppPage(event.senderFrame.url)) {
      throw new Error('Untrusted IPC sender.');
    }
    return handler(event, ...args);
  });
}

// All of this window's IPC handlers -- registered once, by main.js,
// regardless of how many times the window itself gets closed and
// reopened via showWindow() above (ipcMain.handle would throw on a
// second registration of the same channel name).
let ipcHandlersRegistered = false;
function registerIpcHandlers() {
  if (ipcHandlersRegistered) return;
  ipcHandlersRegistered = true;

  // The result of the most recent scan until a page claims it. A scan
  // started from baseline.html/spy.html can finish (an instant rejection,
  // or Cancel in the confirmation dialog) before index.html has loaded and
  // registered its harness:done listener, and that broadcast is then lost.
  // index.html claims this on load instead. Cleared synchronously when the
  // next harness:run arrives, which is always before the page it navigates
  // to can ask, so a stale result is never handed out.
  let unclaimedScanResult = null;

  function publishScanResult(sender, result) {
    unclaimedScanResult = result;
    sender.send('harness:done', result);
    return result;
  }

  handle('harness:claim-result', () => {
    const result = unclaimedScanResult;
    unclaimedScanResult = null;
    return result;
  });

  function handleBrowserRun(channel, handler) {
    handle(channel, async (event, ...args) => {
      if (channel === 'harness:run') unclaimedScanResult = null;
      const release = acquireBrowserLock();
      if (!release) {
        const result = { ok: false, error: 'A browser session is already running.' };
        return channel === 'harness:run' ? publishScanResult(event.sender, result) : result;
      }
      try {
        return await handler(event, ...args);
      } finally {
        release();
      }
    });
  }

  handle('harness:get-defaults', () => {
    const freshConfig = getFreshConfig();
    return {
      chromeProfileDir: freshConfig.chromeProfileDir === 'REPLACE_ME' ? '' : freshConfig.chromeProfileDir,
      chromeProfileDirectoryName: freshConfig.chromeProfileDirectoryName || 'Default',
      defaultUrlCount: Array.isArray(freshConfig.productUrls) ? freshConfig.productUrls.length : 0,
    };
  });

  handle('setup:save', (event, values) => {
    if (!values || typeof values.chromeProfileDir !== 'string' ||
        (values.chromeProfileDirectoryName != null && typeof values.chromeProfileDirectoryName !== 'string')) {
      return { ok: false, error: 'Invalid Chrome profile settings.' };
    }
    const chromeProfileDir = values.chromeProfileDir.trim();
    if (!chromeProfileDir) {
      return { ok: false, error: 'Chrome profile folder is required.' };
    }
    saveLocalProfileConfig(chromeProfileDir, (values.chromeProfileDirectoryName || '').trim() || 'Default');
    return { ok: true };
  });

  // Same two checks harness:run already needed before it could start --
  // pulled out so harness:precheck (below) can run them instantly, on
  // the page the operator is still looking at, before it ever navigates
  // away and loses the chance to show an error there.
  function getRunValidationError() {
    if (isChromeRunning()) {
      return 'Chrome is running. Quit it completely (Cmd+Q on Mac, not just closing the window) and try again.';
    }
    const freshConfig = getFreshConfig();
    if (!freshConfig.chromeProfileDir || freshConfig.chromeProfileDir === 'REPLACE_ME') {
      return 'Chrome profile folder isn\'t set up yet — use the Edit link to set it up first.';
    }
    return null;
  }

  // Shape and URL checks on the scan form, shared by harness:precheck and
  // harness:run so a bad URL is reported on the page the operator typed it
  // on, not lost after navigating away.
  function getFormValuesError(formValues) {
    if (!formValues || typeof formValues.useDefaultUrls !== 'boolean') {
      return 'Invalid scan settings.';
    }
    if (formValues.useDefaultUrls) return null;
    if (!Array.isArray(formValues.customUrls) || formValues.customUrls.length === 0) {
      return 'Enter at least one URL to scan.';
    }
    const bad = formValues.customUrls.find((url) => !isHttpUrl(url));
    if (bad !== undefined) {
      return `Not a valid HTTP(S) scan URL without credentials: ${String(bad)}`;
    }
    return null;
  }

  // baseline.js/spy.js await this, and only navigate to index.html (and
  // fire harness:run) once it comes back ok -- otherwise Chrome-running
  // or no-profile-configured shows up as a stuck spinner instead of the
  // error message. See the comment on harness:run below for why that
  // race exists: harness:run's own broadcast of the same error arrives
  // too fast for a page that has already navigated away to catch it.
  // The browser-lock and form checks are here for the same reason: each
  // of them makes harness:run fail instantly.
  handle('harness:precheck', (event, formValues) => {
    if (isBrowserLockHeld()) {
      return { ok: false, error: 'A browser session is already running. Wait for it to finish, then try again.' };
    }
    const error = getFormValuesError(formValues) || getRunValidationError();
    return error ? { ok: false, error } : { ok: true };
  });

  // Set while a scan (baseline or Catch AI Pricers -- both go through
  // harness:run) is in progress, so harness:cancel has something to flip.
  // Its own flag, separate from persona/confuser's cancelRequested above
  // -- a scan and a persona/Confuser run can't overlap either (the window
  // disables every other button while one's active), but there's no
  // reason to tie two otherwise-unrelated cancel switches to the same
  // variable.
  let scanCancelRequested = false;

  handle('harness:cancel', () => {
    scanCancelRequested = true;
    return { ok: true };
  });

  handleBrowserRun('harness:run', async (event, formValues) => {
    // The page that clicked "Scan now" (baseline.html/spy.html) has
    // already run harness:precheck before calling this, so in practice
    // this fails here only in the narrow window between that check and
    // this one (e.g. Chrome launched in between) -- worth keeping as a
    // safety net, but no longer the primary way an operator finds out
    // Chrome needs to be closed. This page navigates back to index.html
    // right away rather than waiting here -- by the time this resolves,
    // that page is usually already gone. So every exit path also
    // broadcasts its result as its own event, and whatever page is
    // currently loaded (index.html, once it's back) picks it up via
    // harnessAPI.onDone -- the same way harness:log and harness:progress
    // already work regardless of who asked for the run.
    const finish = (result) => publishScanResult(event.sender, result);

    const formError = getFormValuesError(formValues);
    if (formError) return finish({ ok: false, error: formError });

    const validationError = getRunValidationError();
    if (validationError) {
      return finish({ ok: false, error: validationError });
    }

    try {
      const confirmation = await dialog.showMessageBox(BrowserWindow.fromWebContents(event.sender), {
        type: 'warning',
        buttons: ['Cancel', 'Start scan'],
        defaultId: 0,
        cancelId: 0,
        title: 'Confirm Chrome profile scan',
        message: 'This scan copies your Chrome data and visits real websites.',
        detail: 'Sites may see your IP address and use any active sessions in the copied profile. Saved reports, screenshots, and network traces may contain sensitive information. A crash can leave a temporary copy behind.',
      });
      if (confirmation.response !== 1) return finish({ ok: false, error: 'Scan cancelled.' });
      const errorAfterConfirmation = getRunValidationError();
      if (errorAfterConfirmation) return finish({ ok: false, error: errorAfterConfirmation });

      scanCancelRequested = false;
      const freshConfig = getFreshConfig();
      const effectiveConfig = {
        ...freshConfig,
        productUrls: formValues.useDefaultUrls ? freshConfig.productUrls : formValues.customUrls,
      };
      const captureOptions = {
        saveReport: formValues.saveReport === true,
        onProgress: (current, total) => event.sender.send('harness:progress', { current, total }),
        // A Catch AI Pricers run should only visit what the operator typed
        // in -- the built-in travel searches are part of the baseline
        // product list, not something a custom-URL run should add on top.
        includeTravelSearches: formValues.useDefaultUrls,
        shouldCancel: () => scanCancelRequested,
      };

      const { outPath, cancelled } = await withCapturedConsole(
        (line) => event.sender.send('harness:log', line),
        () => runCapture(effectiveConfig, captureOptions)
      );
      lastReportPath = outPath;
      return finish({ ok: true, outPath, cancelled });
    } catch (err) {
      return finish({ ok: false, error: err.message });
    }
  });

  handle('harness:copy-report', () => {
    if (!lastReportPath) {
      return {
        ok: false,
        error: 'No saved report to copy yet — run the harness with "Save results" turned on first.',
      };
    }
    try {
      clipboard.writeText(fs.readFileSync(lastReportPath, 'utf8'));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  handle('confuser:get-status', () => confuserStatus());

  handle('stats:get-baseline', () => {
    const stats = loadBaselineStats();
    return {
      sitesScannedAllTime: stats.sitesScannedAllTime,
      scanRunsAllTime: stats.scanRunsAllTime,
      streak: computeBaselineStreak(stats.activityDates),
    };
  });

  handle('stats:get-surveillance', () => {
    const stats = loadSurveillanceStats();
    return {
      count: stats.flaggedDomains.length,
      flaggedDomains: stats.flaggedDomains,
      reasons: stats.reasons,
    };
  });

  // "Send to Frank" only ever sends what's already shown on screen --
  // the AI-pricer domain names and a count, nothing else -- and only
  // when the operator clicks the button. Nothing sends on its own.
  handle('frank:get-status', () => {
    const frankConfig = getFreshFrankSubmitConfig();
    return { configured: !!frankConfig.frankSubmitUrl };
  });

  handle('frank:submit', async () => {
    const frankConfig = getFreshFrankSubmitConfig();
    if (!frankConfig.frankSubmitUrl) {
      return {
        ok: false,
        error: `No Frank submission link is set up yet — create ${userDataPath('harness', 'frank-submit-config.local.js')} (see harness/frank-submit-config.local.js.example in the app's own source for the format).`,
      };
    }

    const stats = loadSurveillanceStats();
    if (stats.flaggedDomains.length === 0) {
      return { ok: false, error: 'No AI-pricer catches yet — nothing to send.' };
    }

    try {
      // One line per domain, e.g. "example.com: showed you $52.99 vs.
      // $44.50 fresh" -- a domain with no recorded reason (caught before
      // this was added) just sends its bare name, same as it always did.
      const reasons = stats.reasons || {};
      const domainDetails = stats.flaggedDomains.map((domain) => {
        const why = describeSurveillanceReason(reasons[domain]);
        return why ? `${domain}: ${why}` : domain;
      });

      const response = await fetch(frankConfig.frankSubmitUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: frankConfig.frankSubmitSecret,
          flaggedDomains: stats.flaggedDomains,
          domainDetails,
          count: stats.flaggedDomains.length,
          sentAt: new Date().toISOString(),
        }),
      });
      if (!response.ok) {
        return { ok: false, error: `Frank's server said: ${response.status} ${response.statusText}` };
      }
      // The script always answers HTTP 200, even when it rejected the
      // submission (bad secret, rate limited) -- its own ok field in
      // the body is the real result, not the HTTP status.
      const body = await response.json();
      if (!body.ok) {
        return { ok: false, error: `Frank's server said: ${body.error || 'unknown error'}` };
      }
      // 50 FrankPoints per domain, but only the first time it's ever
      // actually sent -- clicking Send to Frank again on the same
      // catches doesn't earn it twice.
      const newlyCredited = recordFrankSubmission(stats.flaggedDomains);
      return { ok: true, count: stats.flaggedDomains.length, pointsEarned: newlyCredited * POINTS_PER_FRANK_SUBMISSION };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // Same submission link as "Send to Frank" -- a type field is how the
  // script on the other end tells this apart from an AI-pricer catch.
  handle('frank:submit-feedback', async (event, message) => {
    const frankConfig = getFreshFrankSubmitConfig();
    if (!frankConfig.frankSubmitUrl) {
      return {
        ok: false,
        error: `No feedback submission link is set up yet — create ${userDataPath('harness', 'frank-submit-config.local.js')} (see harness/frank-submit-config.local.js.example in the app's own source for the format).`,
      };
    }

    const trimmed = typeof message === 'string' ? message.trim() : '';
    if (!trimmed) {
      return { ok: false, error: 'Type something before sending.' };
    }

    try {
      const response = await fetch(frankConfig.frankSubmitUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: frankConfig.frankSubmitSecret,
          type: 'feedback',
          message: trimmed,
          sentAt: new Date().toISOString(),
        }),
      });
      if (!response.ok) {
        return { ok: false, error: `Frank's server said: ${response.status} ${response.statusText}` };
      }
      // Same as frank:submit above -- the script answers HTTP 200 even
      // on a rejected submission, so its own body.ok is the real result.
      const body = await response.json();
      if (!body.ok) {
        return { ok: false, error: `Frank's server said: ${body.error || 'unknown error'}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  handle('stats:get-persona', () => {
    const stats = loadPersonaStats();
    return {
      pagesVisitedAllTime: stats.pagesVisitedAllTime,
      activatedPersonas: stats.activatedPersonas,
      personaRunCounts: stats.personaRunCounts,
      totalPersonas: CONFUSER_PERSONAS.length,
      streak: computePersonaStreak(stats.activityDates),
    };
  });

  // How many of each persona's URLs have been auto-removed by
  // persona-smoke-test since the operator last added one back -- the
  // "Add a URL" control on that persona's roster entry only shows up
  // once this reaches ADD_URL_THRESHOLD.
  const ADD_URL_THRESHOLD = 2;

  handle('persona:get-url-status', () => {
    const removedCounts = loadRemovedCounts();
    const status = {};
    for (const persona of CONFUSER_PERSONAS) {
      const removed = removedCounts[persona.file] || 0;
      status[persona.name] = { removed, needsUrl: removed >= ADD_URL_THRESHOLD };
    }
    return status;
  });

  handle('persona:add-url', (event, personaName, url) => {
    const entry = CONFUSER_PERSONAS.find((persona) => persona.name === personaName);
    if (!entry) return { ok: false, error: 'Unknown persona.' };

    const trimmed = typeof url === 'string' ? url.trim() : '';
    if (!isHttpUrl(trimmed)) {
      return { ok: false, error: 'URL must use HTTP(S) and must not contain credentials.' };
    }

    // entry.urls is the same array REAL_URLS/ACTIVE_URLS already point
    // to, so pushing onto it here (inside addOverrideUrl) takes effect
    // immediately, without needing to restart the app.
    const evicted = addOverrideUrl(entry.file, trimmed, entry.urls);
    if (evicted === null) {
      return { ok: false, error: 'That URL is already in this persona\'s list.' };
    }

    clearRemovedCount(entry.file);
    return { ok: true };
  });

  handle('unlock:get-status', () => getUnlockStatus());

  // Shared by persona:run and confuser:run below -- only one of either
  // can ever be running at once (the window disables every other
  // button for the duration), so one flag is enough to let the
  // operator stop whichever one is actually in progress.
  let cancelRequested = false;

  handle('persona:cancel', () => {
    cancelRequested = true;
    return { ok: true };
  });

  handle('confuser:cancel', () => {
    cancelRequested = true;
    return { ok: true };
  });

  handleBrowserRun('persona:run', async (event, personaName) => {
    const unlock = getUnlockStatus();
    const unlockInfo = unlock.personas[personaName];
    if (!unlockInfo || !unlockInfo.unlocked) {
      return { ok: false, error: 'This persona is still locked.' };
    }

    const entry = CONFUSER_PERSONAS.find((persona) => persona.name === personaName);
    if (!entry) return { ok: false, error: 'Unknown persona.' };

    const sessionsToday = loadSessionsToday();
    if (sessionsToday >= MAX_SESSIONS_PER_DAY) {
      return { ok: false, error: `Daily session cap (${MAX_SESSIONS_PER_DAY}) reached — try again tomorrow.` };
    }
    saveSessionsToday(sessionsToday + 1);

    cancelRequested = false;
    let pagesVisited = 0;
    // A random subset of this persona's own list (see pickSessionUrls in
    // lib/persona-priority.js), not the whole thing -- already its own
    // fresh array, so a URL failing 3 times in a row (see below), which
    // mutates entry.urls in place, can't shift indexes out from under
    // this loop. total stays fixed at this run's own subset size either
    // way, for a steady progress bar.
    const urlsToVisit = pickSessionUrls(entry.urls, entry.file);
    const sendProgress = () => event.sender.send('persona:progress', { current: pagesVisited, total: urlsToVisit.length });

    try {
      const context = await openPersonaContext(entry.profileDir, entry.device);
      try {
        for (let i = 0; i < urlsToVisit.length; i++) {
          if (cancelRequested) break;
          const url = urlsToVisit[i];

          try {
            await visitOneSite(context, url, entry.file);
            recordUrlOutcome(entry.file, url, true);
            pagesVisited += 1;
            recordPersonaActivity(entry.name, 1);
          } catch (err) {
            console.error(`[${entry.name}] Failed on ${url}: ${err.message}`);
            if (recordUrlOutcome(entry.file, url, false)) {
              const index = entry.urls.indexOf(url);
              if (index !== -1) entry.urls.splice(index, 1);
            }
          }
          sendProgress();

          const isLastEntry = i === urlsToVisit.length - 1;
          if (!isLastEntry && !cancelRequested) {
            const gap = MIN_VISIT_GAP_MS + Math.random() * (MAX_VISIT_GAP_MS - MIN_VISIT_GAP_MS);
            await sleep(gap);
          }
        }

        // Skipped if the operator cancelled -- an explicit stop shouldn't
        // still trigger one more search behind the scenes.
        if (!cancelRequested) await discoverNewUrl(context, entry.urls, entry.file);
      } finally {
        await context.close();
      }
    } catch (err) {
      return { ok: false, error: err.message, pagesVisited, totalPages: urlsToVisit.length };
    }

    // Counts as a run once it actually visited at least one page -- a
    // session that failed before ever opening a page (the catch above)
    // never reaches here at all, and one cancelled after the first page
    // still counts, same as activatedPersonas already treats it.
    if (pagesVisited > 0) recordPersonaRun(entry.name);

    return { ok: true, cancelled: cancelRequested, pagesVisited, totalPages: urlsToVisit.length };
  });

  handleBrowserRun('confuser:run', async (event) => {
    if (!getUnlockStatus().confuserUnlocked) {
      return {
        locked: true,
        pagesVisited: 0,
        totalPages: 0,
        personasTouched: [],
        totalPersonas: CONFUSER_PERSONAS.length,
        status: confuserStatus(),
      };
    }

    const send = (line) => event.sender.send('confuser:log', line);
    const queue = buildConfuserQueue();
    const personasTouched = new Set();
    let pagesVisited = 0;
    const sendProgress = (current) => event.sender.send('confuser:progress', { current, total: queue.length });

    cancelRequested = false;
    send(`Mixed ${queue.length} pages from ${CONFUSER_PERSONAS.length} personas into one shuffled run.`);
    sendProgress(0);

    for (let i = 0; i < queue.length; i++) {
      if (cancelRequested) {
        send(`Stopped after ${pagesVisited} page(s) across ${personasTouched.size} persona(s).`);
        break;
      }
      const { personaName, profileDir, device, file, url } = queue[i];

      // The daily cap only ever blocks touching a NEW persona — once a
      // persona's been paid for this run, its other pages later in the
      // shuffle aren't blocked by it, same as the old back-to-back mode
      // never re-charged a persona already in progress.
      if (!personasTouched.has(personaName)) {
        const sessionsToday = loadSessionsToday();
        if (sessionsToday >= MAX_SESSIONS_PER_DAY) {
          send(
            `Daily session cap (${MAX_SESSIONS_PER_DAY}) reached — stopping after ${pagesVisited} page(s) across ${personasTouched.size} persona(s).`
          );
          break;
        }
        saveSessionsToday(sessionsToday + 1);
        personasTouched.add(personaName);
      }

      send(`[${personaName}] Opening profile...`);
      try {
        const context = await openPersonaContext(profileDir, device);
        try {
          await withCapturedConsole(send, () => visitOneSite(context, url, file));
        } finally {
          await context.close();
        }
        recordUrlOutcome(file, url, true);
        pagesVisited += 1;
        // Recorded per page, right after it succeeds, not batched at the
        // end — a run that stops early (daily cap) or crashes partway
        // still gets credit for whatever it actually visited, and the
        // window's lifetime bar can tick up live as this loop runs.
        recordPersonaActivity(personaName, 1);
      } catch (err) {
        send(`[${personaName}] Failed on ${url}: ${err.message}`);
        if (recordUrlOutcome(file, url, false)) {
          const entry = CONFUSER_PERSONAS.find((persona) => persona.name === personaName);
          const index = entry ? entry.urls.indexOf(url) : -1;
          if (index !== -1) entry.urls.splice(index, 1);
          send(`[${personaName}] ${url} failed 3 checks in a row — removed from its URL list.`);
        }
      }

      sendProgress(i + 1);

      const isLastEntry = i === queue.length - 1;
      if (!isLastEntry && !cancelRequested) {
        const gap = MIN_VISIT_GAP_MS + Math.random() * (MAX_VISIT_GAP_MS - MIN_VISIT_GAP_MS);
        send(`Pausing ${Math.round(gap / 1000)}s before the next page...`);
        await sleep(gap);
      }
    }

    // Once per persona actually touched this run, not once per page --
    // same "how many times has this persona run" count a direct "Put on
    // a persona" run increments, so a Confuser session that happens to
    // shuffle in a persona's pages counts as a run for it too.
    for (const name of personasTouched) recordPersonaRun(name);

    return {
      pagesVisited,
      cancelled: cancelRequested,
      totalPages: queue.length,
      personasTouched: [...personasTouched],
      totalPersonas: CONFUSER_PERSONAS.length,
      status: confuserStatus(),
    };
  });

  // Background Mode's two settings (on/off, and 2/5/10/98 runs a day)
  // live in lib/autorun-settings.js, the same file the background engine
  // reads -- that shared file is what lets a choice made on the Settings
  // page actually change what the engine does. Each handler answers with
  // the settings as they now stand on disk.
  handle('autorun:get-status', () => loadAutorunSettings());

  handle('autorun:set-enabled', (event, enabled) => {
    saveAutorunEnabled(enabled === true);
    return loadAutorunSettings();
  });

  handle('autorun:set-runs-per-day', (event, runsPerDay) => {
    saveRunsPerDay(runsPerDay);
    return loadAutorunSettings();
  });

  handle('analyze:run', () => analyzeBaseline());

  handle('analyze-trackers:run', () => {
    const result = analyzeTrackers();

    // analyzeTrackers() just saved a fresh harness/priority-trackers.json
    // (see harness/analyze.js) -- read it back right away, alongside
    // whatever persona observations exist, so the Trackers tab can show
    // exactly what today's weighting looks like, not last time's.
    const priorityDomains = loadPriorityDomains();
    const observations = loadObservations();
    const personaWeights = CONFUSER_PERSONAS.map((persona) => ({
      name: persona.name,
      ...personaPriorityDetail(persona.file, { priorityDomains, observations }),
    })).sort((a, b) => b.weight - a.weight);

    return { ...result, personaWeights };
  });

  // Opens one saved baseline report in the OS's default text editor, so a
  // highlight on the analysis page can link straight to the run it came
  // from instead of just describing a number. outPath comes from the
  // renderer (a path analyzeBaseline() itself read out of /baseline), so
  // it's checked against BASELINE_DIR before ever reaching the OS rather
  // than trusted outright.
  handle('analyze:open-report', async (event, outPath) => {
    const resolved = resolveReportPath(BASELINE_DIR, outPath);
    if (!resolved) {
      return { ok: false, error: 'Not a baseline report.' };
    }
    const error = await shell.openPath(resolved);
    if (error) return { ok: false, error };
    return { ok: true };
  });
}

module.exports = { showWindow, showAboutPage, registerIpcHandlers };
