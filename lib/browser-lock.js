// Process-local guard so the idle engine (engine/main.js) and the harness
// window (harness/ui/main.js) never drive Chrome at the same time. It is
// plain module state, so it only works because both halves load into the
// same Electron main process (see the root main.js). Standalone CLI runs
// (`npm run harness`, `node engine/x-session.js`) are separate processes
// and are not covered.
let active = false;

// Returns null if the lock is already held; otherwise a release function
// that is safe to call more than once.
function acquireBrowserLock() {
  if (active) return null;
  active = true;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    active = false;
  };
}

// Read-only check for callers that want to report "busy" before doing
// anything (harness:precheck), without taking the lock themselves.
function isBrowserLockHeld() {
  return active;
}

module.exports = { acquireBrowserLock, isBrowserLockHeld };
