// Checks the public frankos-releases repo (see electron-builder.yml's
// `publish`) for a newer packaged build than the one currently running,
// downloads it in the background, and asks the operator to restart once
// it's ready. Only source code lives in the real (private) FrankOS repo
// -- this only ever talks to the separate, public releases-only one, so
// checking for updates never needs a GitHub token on the operator's
// machine.
//
// Requires the app to actually be code-signed to work on macOS
// (Squirrel.Mac's hard requirement) -- not done yet, see SPEC.md. Works
// unsigned on Windows (NSIS) and Linux (AppImage), just with more
// "unrecognized publisher"-style OS warnings than a signed build would
// have.

const fs = require('fs');
const { app, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');
const { userDataPath } = require('./app-paths');

// How often to check in the background, once the app's been running a
// while -- this is a long-lived tray app, so "once at launch" alone
// could miss a release for days if the operator never restarts it.
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

// Wait a bit after launch before the first check, so it's not competing
// with the rest of startup (opening the harness window, the engine's own
// first idle check).
const FIRST_CHECK_DELAY_MS = 60 * 1000;

const LOG_FILE = userDataPath('update.log');

function log(line) {
  try {
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`);
  } catch (err) {
    // Logging is best-effort -- a full disk or a permissions hiccup here
    // shouldn't take the updater itself down.
  }
}

// Set just before a tray-menu-triggered check, so its result (found /
// not found / failed) gets an actual dialog instead of just a log line
// -- a background check the operator didn't ask for shouldn't interrupt
// them just to say "still on the latest version".
let manualCheckPending = false;

let started = false;

// The app's real entry point (called once from main.js, after
// app.whenReady()). No-ops when running unpackaged (`npm start` from a
// git checkout) -- there's no installed copy sitting on disk for
// checkForUpdates() to replace, so there's nothing useful for it to do.
function startAutoUpdate() {
  if (started) return;
  started = true;
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  // Installs on the operator's next quit even if they dismiss (or never
  // see) the "restart now?" prompt below -- so an ignored update still
  // lands eventually instead of staying downloaded and pending forever.
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = {
    info: (msg) => log(`info: ${msg}`),
    warn: (msg) => log(`warn: ${msg}`),
    error: (msg) => log(`error: ${msg}`),
    debug: () => {},
  };

  autoUpdater.on('update-available', (info) => {
    log(`update available: ${info.version} -- downloading in the background`);
    manualCheckPending = false;
  });

  autoUpdater.on('update-not-available', () => {
    log('checked -- already on the latest version');
    if (manualCheckPending) {
      dialog.showMessageBox({
        type: 'info',
        title: 'FrankOS is up to date',
        message: `You're on the latest version (${app.getVersion()}).`,
      });
    }
    manualCheckPending = false;
  });

  autoUpdater.on('error', (err) => {
    log(`update check failed: ${err ? err.message : 'unknown error'}`);
    if (manualCheckPending) {
      dialog.showMessageBox({
        type: 'error',
        title: 'Could not check for updates',
        message: err ? err.message : 'Unknown error.',
      });
    }
    manualCheckPending = false;
  });

  autoUpdater.on('update-downloaded', (info) => {
    log(`update ${info.version} downloaded -- asking to restart`);
    promptToRestart(info.version);
  });

  setTimeout(checkNow, FIRST_CHECK_DELAY_MS);
  setInterval(checkNow, CHECK_INTERVAL_MS);
}

// manual: true means this came from the tray menu's "Check for Updates"
// click rather than the automatic background timer -- see
// manualCheckPending above for what that changes.
function checkNow({ manual = false } = {}) {
  if (!app.isPackaged) return;
  manualCheckPending = manual;
  autoUpdater.checkForUpdates().catch((err) => {
    log(`checkForUpdates() threw: ${err.message}`);
    if (manualCheckPending) {
      dialog.showMessageBox({ type: 'error', title: 'Could not check for updates', message: err.message });
    }
    manualCheckPending = false;
  });
}

// One native OS dialog, not a page of this app's own UI -- consistent
// with CLAUDE.md's "no renderer UI beyond the tray and the harness
// window" rule, since this isn't either of those, just a system prompt.
async function promptToRestart(version) {
  const { response } = await dialog.showMessageBox({
    type: 'info',
    buttons: ['Restart Now', 'Later'],
    defaultId: 0,
    cancelId: 1,
    title: 'FrankOS update ready',
    message: `FrankOS ${version} has been downloaded.`,
    detail: "Restart now to finish installing it, or keep working -- it'll install automatically the next time you quit FrankOS.",
  });
  if (response === 0) autoUpdater.quitAndInstall();
}

module.exports = { startAutoUpdate, checkNow };
