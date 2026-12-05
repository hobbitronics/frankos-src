// Where FrankOS keeps everything that has to survive between runs and
// between app updates -- persona profiles, scan history, every stats
// file. Never inside the app's own installed (or cloned) directory:
// once this ships as a packaged, installable app, that directory is
// read-only, and gets replaced outright on every update anyway, so
// nothing meant to persist can live there. See migrate-legacy-data.js
// for moving data that already exists in the old, pre-packaging
// locations (under engine/, harness/, and profiles/ themselves) into
// this directory the first time an updated copy of the app runs.
//
// Works two ways: inside a real Electron process, this is exactly
// app.getPath('userData') -- the same per-OS folder Electron always
// resolves this to. Outside Electron (e.g. running `node
// engine/rancher-session.js` directly, which never touches the electron
// module at all), it's computed by hand using that same OS convention,
// so a manual run and an app-triggered run always share one copy of the
// data instead of silently diverging into two different folders.

const fs = require('fs');
const os = require('os');
const path = require('path');

const APP_NAME = 'FrankOS';

function computeUserDataDir() {
  try {
    // Inside a real Electron process, require('electron') returns the
    // actual API object. Under plain Node, it resolves to a path string
    // instead (a well-known Electron quirk, there so the module doesn't
    // have to provide native bindings outside the real Electron
    // executable) -- so `.app` is simply undefined there, no throw, and
    // this just falls through to the manual calculation below.
    const { app } = require('electron');
    if (app && typeof app.getPath === 'function') {
      // app.getPath('userData') is built from app.getName(), which only
      // reads package.json's "name" when Electron is launched against a
      // directory (`electron .`) -- launched against a script file
      // instead (as harness/ui/main.js is, via `electron
      // harness/ui/main.js`), Electron never looks at package.json at
      // all and getName() silently falls back to the literal string
      // "Electron". Left alone, that would send the harness UI's data to
      // a different folder than the engine's, which defeats this whole
      // module. Setting the name explicitly, the same APP_NAME the
      // plain-Node branch below already uses, keeps every entry point
      // pointed at the same directory regardless of how it was launched.
      app.setName(APP_NAME);
      return app.getPath('userData');
    }
  } catch (err) {
    // electron isn't resolvable at all -- also falls through.
  }

  const home = os.homedir();
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', APP_NAME);
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), APP_NAME);
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), APP_NAME);
}

// Computed once per process -- every caller gets the same directory for
// the life of the run. No I/O in computing it, so memoizing this is
// about consistency, not performance.
const USER_DATA_DIR = computeUserDataDir();

// The user-data folder holds persona cookies, scan reports and network
// traces, so it is kept owner-only (0o700). mkdirSync's mode only applies
// to folders it creates, so an existing folder from an older install is
// chmod'ed too. Locking down this one top-level folder is enough: nothing
// inside it is reachable by other users once it is 0o700, whatever the
// modes of the files and folders under it. Done on first use, not at
// require time, to keep requiring this module free of I/O.
//
// Fails closed: if the folder can't be made owner-only, this throws rather
// than handing out paths for cookies and reports to be written into a
// folder other users can read. It isn't marked secured until it works,
// so a later call tries again.
let userDataDirSecured = false;
function secureUserDataDir() {
  if (userDataDirSecured) return;
  fs.mkdirSync(USER_DATA_DIR, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(USER_DATA_DIR, 0o700);
    } catch (err) {
      throw new Error(`Could not make the FrankOS data folder private (${USER_DATA_DIR}): ${err.message}`, { cause: err });
    }
  }
  userDataDirSecured = true;
}

// Path to a file FrankOS reads or writes under its own user-data
// directory -- makes sure the containing folder actually exists first (a
// fresh install starts with none of this), so every caller can just
// write to the path this returns without separately remembering to
// mkdir it.
function userDataPath(...segments) {
  secureUserDataDir();
  const fullPath = path.join(USER_DATA_DIR, ...segments);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true, mode: 0o700 });
  return fullPath;
}

// Same idea, for a path that's itself meant to be a directory (a
// persona's own profile folder, /baseline) rather than a file -- ensures
// the directory itself exists, not just its parent.
function userDataDirPath(...segments) {
  secureUserDataDir();
  const fullPath = path.join(USER_DATA_DIR, ...segments);
  fs.mkdirSync(fullPath, { recursive: true, mode: 0o700 });
  return fullPath;
}

module.exports = { userDataPath, userDataDirPath, USER_DATA_DIR };
