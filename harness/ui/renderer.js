// Plain JS, no framework — this only ever talks to the main process
// through the harnessAPI the preload script exposes.

const scanTiles = document.querySelectorAll('.scan-tile');
const baselineTileIcon = document.getElementById('baselineTileIcon');
const spyTileIcon = document.getElementById('spyTileIcon');
const scanResultStatusDiv = document.getElementById('scanResultStatus');
const scanCopyReportButton = document.getElementById('scanCopyReportButton');
const scanStopButton = document.getElementById('scanStopButton');

const frankpointsProgressFill = document.getElementById('frankpointsProgressFill');
const frankpointsRankLink = document.getElementById('frankpointsRankLink');
const frankpointsPointsLabel = document.getElementById('frankpointsPointsLabel');

const confuserButton = document.getElementById('confuserButton');
const confuserLockLabelDiv = document.getElementById('confuserLockLabel');
const confuserStatusDiv = document.getElementById('confuserStatus');
const confuserCardIcon = document.getElementById('confuserCardIcon');
const confuserCard = document.querySelector('.card-confuser');
const personaRunStatusDiv = document.getElementById('personaRunStatus');
const personaCardIcon = document.getElementById('personaCardIcon');

const topMenuButton = document.getElementById('topMenuButton');
const topMenuDropdown = document.getElementById('topMenuDropdown');

const feedbackCard = document.getElementById('feedbackCard');
const feedbackMessageTextarea = document.getElementById('feedbackMessage');
const sendFeedbackButton = document.getElementById('sendFeedbackButton');
const feedbackStatusDiv = document.getElementById('feedbackStatus');

// The hero's photo is replaced by this live log, in the same slot,
// whenever a scan or The Confuser is actively running -- see
// setHeroActive below.
const heroSection = document.querySelector('.hero');
const heroActivityLog = document.getElementById('heroActivityLog');
function setHeroActive(active) {
  heroSection.classList.toggle('active', active);
}

function appendLine(div, line) {
  div.textContent += `${line}\n`;
  div.scrollTop = div.scrollHeight;
}

function setStatusText(div, text, kind) {
  div.textContent = text;
  div.className = kind || '';
}

topMenuButton.addEventListener('click', () => {
  const isOpen = topMenuDropdown.classList.toggle('open');
  topMenuButton.setAttribute('aria-expanded', String(isOpen));
});
document.addEventListener('click', (event) => {
  if (topMenuButton.contains(event.target) || topMenuDropdown.contains(event.target)) return;
  topMenuDropdown.classList.remove('open');
  topMenuButton.setAttribute('aria-expanded', 'false');
});

// Both progress bars are lifetime counters, not per-run ones — they never
// reset, so coming back tomorrow and scanning again keeps building the
// same bar instead of starting over from zero. Each "rank" is a
// milestone; the bar shows how far into the current rank you are and
// what's next. Ranks are just for framing the same real numbers, not a
// separate score — the number itself (FrankPoints, pages visited) is
// what actually happened.
//
// FrankPoints is the one combined "how much chaos have you caused data
// brokers" number — see harness/frankpoints.js for how it's actually
// computed (scans + surveillance-pricing catches, weighted heavily +
// third-party trackers, weighted lightly). This bar and the persona
// unlock tiers both read from the same total.
const FRANKPOINTS_RANKS = [
  { threshold: 0, title: 'Rising Static' },
  { threshold: 1500, title: 'Youanon' },
  { threshold: 3750, title: 'Someone In The Iron Mask' },
  { threshold: 7500, title: 'Datawraith' },
  { threshold: 15000, title: 'Professor Neverclocked' },
  { threshold: 30000, title: "Broker's Devastation" },
];

function rankFor(ranks, value) {
  let current = ranks[0];
  let next = null;
  for (const rank of ranks) {
    if (value >= rank.threshold) current = rank;
    else {
      next = rank;
      break;
    }
  }
  return { current, next };
}

// rankState is a small { lastTitle: null } object the caller keeps
// around per bar, just so this can tell "you only just now reached this
// rank" apart from "you were already at this rank" and only pop the
// animation on an actual level-up.
//
// The rank name is its own link through to progress.html (which has
// the full ladder and roster), and the point total sits below it as
// its own line -- not the exact math to the next rank, since the bar's
// fill already shows progress visually and each locked persona button
// already says exactly how many points it needs.
function renderLifetimeBar(fillDiv, rankLinkEl, pointsLabelEl, ranks, value, rankState) {
  const { current, next } = rankFor(ranks, value);

  if (!next) {
    fillDiv.style.width = '100%';
    fillDiv.classList.add('maxed');
  } else {
    const span = next.threshold - current.threshold;
    const into = value - current.threshold;
    const pct = Math.min(100, Math.round((into / span) * 100));
    fillDiv.style.width = `${pct}%`;
    fillDiv.classList.remove('maxed');
  }
  rankLinkEl.textContent = current.title;
  pointsLabelEl.textContent = `${value.toLocaleString()} pts`;

  if (rankState.lastTitle !== null && rankState.lastTitle !== current.title) {
    // Removing and re-adding the class (with a reflow forced in between
    // by reading offsetWidth) restarts the pop animation even if the
    // last one is still mid-play.
    fillDiv.classList.remove('rank-up');
    void fillDiv.offsetWidth;
    fillDiv.classList.add('rank-up');
  }
  rankState.lastTitle = current.title;
}

const frankpointsRankState = { lastTitle: null };

// Returns the unlock snapshot it fetched, so callers that also need to
// update persona/Confuser lock state don't have to fetch it twice.
async function refreshFrankPoints() {
  const unlock = await window.unlockAPI.getStatus();
  renderLifetimeBar(
    frankpointsProgressFill,
    frankpointsRankLink,
    frankpointsPointsLabel,
    FRANKPOINTS_RANKS,
    unlock.totalPoints,
    frankpointsRankState
  );
  return unlock;
}

function svgIcon(innerPaths, strokeWidth) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${innerPaths}</svg>`;
}

// The grid renders 5 tiles per row at the app's normal window size --
// those first five keep their name visible even while locked, so
// there's always a visible "here's what's coming first" instead of the
// whole roster being a total mystery. Computed once from DOM order, so
// it always matches whatever the first five buttons actually are.
const FIRST_ROW_PERSONA_COUNT = 5;
const firstRowPersonaNames = new Set(
  Array.from(document.querySelectorAll('.persona-buttons button[data-persona]'))
    .slice(0, FIRST_ROW_PERSONA_COUNT)
    .map((button) => button.dataset.persona)
);

function refreshPersonaLockState(unlock) {
  document.querySelectorAll('.persona-buttons button[data-persona]').forEach((button) => {
    const name = button.dataset.persona;
    const info = unlock.personas[name];
    if (!info) return;

    const iconTile = button.querySelector('.persona-icon-tile');
    const nameSpan = button.querySelector('.persona-name');
    const lockLabel = button.querySelector('.persona-lock-label');

    button.disabled = !info.unlocked;

    if (info.unlocked) {
      button.title = '';
      lockLabel.textContent = '';
      nameSpan.textContent = name;
      iconTile.classList.remove('locked');
      iconTile.innerHTML = svgIcon(PERSONA_ICONS[name] || '', '1.6');
    } else {
      button.title = `Locked — reach ${info.pointsNeeded.toLocaleString()} FrankPoints to unlock (you have ${unlock.totalPoints.toLocaleString()})`;
      lockLabel.textContent = `🔒 ${info.pointsNeeded.toLocaleString()} pts`;
      // Every locked persona outside the first row stays a question
      // mark, name and all, until it actually unlocks.
      nameSpan.textContent = firstRowPersonaNames.has(name) ? name : '';
      iconTile.classList.add('locked');
      iconTile.innerHTML =
        svgIcon(LOCKED_PERSONA_ICON, '1.6') +
        `<span class="persona-lock-badge">${svgIcon(LOCK_BADGE_ICON, '2.2')}</span>`;
    }
  });
}

// A run count instead of a checkmark, on purpose -- a checkmark reads as
// "done," which is the opposite of what a roster tile should say about a
// persona that's actually meant to be run again and again.
function describeRunCount(count) {
  return count === 1 ? '1 run' : `${count} runs`;
}

function updateRoster(runCounts) {
  document.querySelectorAll('.persona-buttons button[data-persona]').forEach((button) => {
    const name = button.dataset.persona;
    const count = runCounts[name] || 0;
    button.classList.toggle('persona-run-1', count === 1);
    button.classList.toggle('persona-run-2', count === 2);
    button.classList.toggle('persona-run-3-plus', count >= 3);
    const runCountSpan = button.querySelector('.persona-run-count');
    runCountSpan.textContent = count > 0 ? describeRunCount(count) : '';
  });
}

async function refreshPersonaStats() {
  const stats = await window.statsAPI.getPersona();
  updateRoster(stats.personaRunCounts);
}

// Baseline and Spy Back now run from their own pages (baseline.html,
// spy.html) -- clicking "Scan now" there fires the scan and navigates
// straight back here without waiting, so this page has to be able to
// pick the run back up mid-flight instead of having started it itself.
// The ?activity= query param is how the sub-page tells this page "a
// scan just started, show it as running immediately" without racing
// the first onProgress/onLog event.
let scanInProgress = false;
let confuserInProgress = false;

function setScanTilesDisabled(disabled) {
  scanTiles.forEach((tile) => tile.classList.toggle('disabled', disabled));
}

const activityParam = new URLSearchParams(window.location.search).get('activity');
if (activityParam === 'baseline' || activityParam === 'spy') {
  scanInProgress = true;
  heroActivityLog.textContent = '';
  setHeroActive(true);
  setStatusText(scanResultStatusDiv, '');
  scanCopyReportButton.style.display = 'none';
  (activityParam === 'baseline' ? baselineTileIcon : spyTileIcon).classList.add('playing');
  setScanTilesDisabled(true);
  confuserButton.disabled = true;
  scanStopButton.disabled = false;
  scanStopButton.textContent = 'Stop scan';
  scanStopButton.style.display = '';
}

scanStopButton.addEventListener('click', async () => {
  scanStopButton.disabled = true;
  scanStopButton.textContent = 'Stopping...';
  await window.harnessAPI.cancel();
});

window.harnessAPI.onLog((line) => appendLine(heroActivityLog, line));

// The main process already wrote this site's visit to disk (see
// baseline-stats.js) by the time this event arrives, so refetching is
// always accurate — no need to guess the new total client-side. A scan
// is the only thing that moves FrankPoints (scans, surveillance catches,
// and trackers all happen during one), so this is also the only place
// that needs to re-check persona/Confuser lock state.
window.harnessAPI.onProgress(async () => {
  const unlock = await refreshFrankPoints();
  refreshPersonaLockState(unlock);
  refreshConfuserStatus(unlock);
});

// Whatever page happens to be loaded when a scan (started here or from
// baseline.html/spy.html) finishes picks this up -- see the comment on
// harness:run's handler in main.js for why a broadcast event, rather
// than this page's own await, is what carries the result home.
let scanDoneReceived = false;
window.harnessAPI.onDone((result) => {
  scanDoneReceived = true;
  return showScanResult(result);
});

// A scan that ended before this page finished loading broadcast its
// result to nobody, so ask the main process for it. Asked only after the
// listener above is registered: a result broadcast in between arrives
// first and sets scanDoneReceived, so it isn't shown twice.
if (scanInProgress) {
  window.harnessAPI.claimResult().then((result) => {
    if (result && !scanDoneReceived) showScanResult(result);
  });
}

async function showScanResult(result) {
  if (result.ok && result.cancelled) {
    const savedNote = result.outPath
      ? `Saved: ${result.outPath}`
      : 'Report saving was turned off, so nothing was written to /baseline.';
    appendLine(heroActivityLog, `Stopped early. ${savedNote}`);
    setStatusText(scanResultStatusDiv, `Stopped early. ${savedNote}`, 'ok');
    if (result.outPath) {
      scanCopyReportButton.textContent = 'Copy report to clipboard';
      scanCopyReportButton.style.display = '';
    }
  } else if (result.ok && result.outPath) {
    appendLine(heroActivityLog, `Done. Saved: ${result.outPath}`);
    setStatusText(scanResultStatusDiv, `Done. Saved: ${result.outPath}`, 'ok');
    scanCopyReportButton.textContent = 'Copy report to clipboard';
    scanCopyReportButton.style.display = '';
  } else if (result.ok) {
    appendLine(heroActivityLog, 'Done. (Report saving was turned off, so nothing was written to /baseline.)');
    setStatusText(scanResultStatusDiv, 'Done. (Report saving was turned off, so nothing was written to /baseline.)', 'ok');
  } else {
    appendLine(heroActivityLog, `Error: ${result.error}`);
    setStatusText(scanResultStatusDiv, `Error: ${result.error}`, 'error');
  }

  baselineTileIcon.classList.remove('playing');
  spyTileIcon.classList.remove('playing');
  scanInProgress = false;
  setScanTilesDisabled(false);
  scanStopButton.style.display = 'none';
  scanStopButton.disabled = false;
  scanStopButton.textContent = 'Stop scan';

  const unlock = await refreshFrankPoints();
  refreshPersonaLockState(unlock);
  await refreshConfuserStatus(unlock);

  // Leave the finished log up for a moment so the last line is actually
  // readable before the hero flips back to Frank's photo.
  setTimeout(() => setHeroActive(false), 3000);
}

scanCopyReportButton.addEventListener('click', async () => {
  const result = await window.harnessAPI.copyReport();
  if (result.ok) {
    scanCopyReportButton.textContent = 'Copied!';
    setTimeout(() => {
      scanCopyReportButton.textContent = 'Copy report to clipboard';
    }, 2000);
  } else {
    setStatusText(scanResultStatusDiv, `Error: ${result.error}`, 'error');
  }
});

function describeConfuserStatus(status) {
  return `${status.sessionsToday}/${status.maxSessionsPerDay} daily sessions used`;
}

// unlock is optional — pass it in when the caller already has a fresh
// one (e.g. right after a scan) to avoid fetching it twice.
async function refreshConfuserStatus(unlock) {
  const [status, resolvedUnlock] = await Promise.all([
    window.confuserAPI.getStatus(),
    unlock || window.unlockAPI.getStatus(),
  ]);

  confuserCard.classList.toggle('locked', !resolvedUnlock.confuserUnlocked);

  if (!resolvedUnlock.confuserUnlocked) {
    confuserButton.disabled = true;
    confuserButton.title = `Locked — reach ${resolvedUnlock.confuserPointsNeeded.toLocaleString()} FrankPoints to unlock (you have ${resolvedUnlock.totalPoints.toLocaleString()})`;
    // Same reduced "🔒 X pts" look as a locked persona -- the session
    // count below is real usage, so it stays hidden until unlocked.
    confuserLockLabelDiv.textContent = `🔒 ${resolvedUnlock.confuserPointsNeeded.toLocaleString()} pts`;
    confuserStatusDiv.textContent = '';
    return;
  }

  confuserLockLabelDiv.textContent = '';
  setStatusText(confuserStatusDiv, describeConfuserStatus(status));
  // A scan started from baseline.html/spy.html shares the hero's
  // live-log slot with The Confuser, same as before -- scanInProgress
  // keeps this disabled until that scan's onDone fires.
  confuserButton.disabled = scanInProgress || status.remaining <= 0;
  if (scanInProgress) {
    confuserButton.title = 'A scan is currently running.';
  } else if (status.remaining <= 0) {
    confuserButton.title = 'Daily session cap reached — try again tomorrow.';
  } else {
    confuserButton.removeAttribute('title');
  }
}

window.confuserAPI.onLog((line) => appendLine(heroActivityLog, line));
// Same reasoning as the baseline bar above: each page visit is already
// recorded to disk (see lib/persona-stats.js) before this event fires,
// including which persona it belongs to, so the lifetime bar and the
// persona roster can both just refetch and redraw.
window.confuserAPI.onProgress(() => refreshPersonaStats());
refreshPersonaStats();

async function initFrankPointsAndUnlocks() {
  const unlock = await refreshFrankPoints();
  refreshPersonaLockState(unlock);
  await refreshConfuserStatus(unlock);
}
initFrankPointsAndUnlocks();

// Same submission link and same "stays hidden until configured" rule as
// the feedback card on progress.html -- see frank-submit-config.local.js.
window.frankAPI.getStatus().then((frankStatus) => {
  if (frankStatus.configured) feedbackCard.style.display = '';
});

sendFeedbackButton.addEventListener('click', async () => {
  const message = feedbackMessageTextarea.value.trim();
  if (!message) {
    setStatusText(feedbackStatusDiv, 'Type something first.', 'error');
    return;
  }

  sendFeedbackButton.disabled = true;
  sendFeedbackButton.textContent = 'Sending...';

  const result = await window.frankAPI.submitFeedback(message);

  sendFeedbackButton.disabled = false;
  sendFeedbackButton.textContent = 'Send feedback';
  if (result.ok) {
    feedbackMessageTextarea.value = '';
    setStatusText(feedbackStatusDiv, 'Sent. Thank you!', 'ok');
  } else {
    setStatusText(feedbackStatusDiv, `Error: ${result.error}`, 'error');
  }
});

confuserButton.addEventListener('click', async () => {
  // While a run is in progress this same button is showing "Stop" --
  // clicking it then signals the main process to stop after the page
  // it's currently on, rather than starting a second run.
  if (confuserInProgress) {
    await window.confuserAPI.cancel();
    setStatusText(confuserStatusDiv, 'Stopping...');
    return;
  }
  if (scanInProgress) return;

  const confirmed = confirm('Run The Great Confuser now?\n\nThis opens real browser windows and runs every unlocked persona, in a shuffled order, one after another.');
  if (!confirmed) return;

  heroActivityLog.textContent = '';
  setHeroActive(true);
  setAllPersonaButtonsDisabled(true);
  confuserInProgress = true;
  confuserCardIcon.classList.add('playing');
  // Confuser and a scan share the hero's live-log slot -- disable the
  // tiles for the run's duration so a click can't navigate away and
  // orphan this run's own await below.
  setScanTilesDisabled(true);
  confuserButton.textContent = 'Stop';

  const result = await window.confuserAPI.run();

  confuserButton.textContent = 'LET CHAOS REIGN';
  setHeroActive(false);
  confuserInProgress = false;
  confuserCardIcon.classList.remove('playing');
  setScanTilesDisabled(false);
  await refreshPersonaStats();
  const unlock = await refreshFrankPoints();
  refreshPersonaLockState(unlock);
  // refreshConfuserStatus below sets confuserStatusDiv's text too (the
  // ongoing "X/Y sessions used" line) -- the actual result of this run
  // has to be set after it, or it'd get overwritten immediately.
  await refreshConfuserStatus(unlock);

  if (result.error) {
    setStatusText(confuserStatusDiv, result.error, 'error');
  } else if (result.locked) {
    setStatusText(confuserStatusDiv, 'The Great Confuser is still locked.', 'error');
  } else if (result.cancelled) {
    setStatusText(
      confuserStatusDiv,
      `Stopped after ${result.pagesVisited} of ${result.totalPages} shuffled page(s), across ${result.personasTouched.length} of ${result.totalPersonas} personas (${result.personasTouched.join(', ') || 'none'}). ${describeConfuserStatus(result.status)}`,
      'ok'
    );
  } else {
    setStatusText(
      confuserStatusDiv,
      `Visited ${result.pagesVisited} of ${result.totalPages} shuffled page(s), across ${result.personasTouched.length} of ${result.totalPersonas} personas (${result.personasTouched.join(', ') || 'none'}). ${describeConfuserStatus(result.status)}`,
      'ok'
    );
  }
});

// One persona at a time — running two at once would fight over the same
// daily session cap and just be confusing to watch, so every button
// (including Confuser's) disables while any one persona is mid-run.
function setAllPersonaButtonsDisabled(disabled) {
  document.querySelectorAll('.persona-buttons button[data-persona]').forEach((button) => {
    button.disabled = disabled;
  });
}

// Tracks which persona (if any) is currently running, so the single
// onProgress listener registered below knows whose status line to
// update — same reasoning as harnessAPI/confuserAPI's onProgress:
// registered once for the page's lifetime rather than per click.
let currentRunningPersona = null;
window.personaAPI.onProgress(({ current, total }) => {
  if (currentRunningPersona) {
    setStatusText(personaRunStatusDiv, `Running ${currentRunningPersona}... (page ${current} of ${total})`);
  }
});

async function runPersona(personaName, button) {
  setAllPersonaButtonsDisabled(true);
  confuserButton.disabled = true;
  // Keep just this one button enabled, re-labeled as Stop, so clicking
  // it again can signal a cancel -- every other persona button and
  // Confuser's stay disabled for the run's duration, same as before.
  button.disabled = false;
  // Swap only the name span's text, not the whole button -- the button
  // also holds a .persona-lock-label span that refreshPersonaLockState
  // needs to find again once this run finishes.
  const nameSpan = button.querySelector('.persona-name');
  const originalText = nameSpan.textContent;
  nameSpan.textContent = 'Stop';
  currentRunningPersona = personaName;
  personaCardIcon.classList.add('playing');
  setStatusText(personaRunStatusDiv, `Running ${personaName}...`);

  const result = await window.personaAPI.run(personaName);
  currentRunningPersona = null;
  personaCardIcon.classList.remove('playing');

  nameSpan.textContent = originalText;
  if (result.ok && result.cancelled) {
    setStatusText(personaRunStatusDiv, `${personaName}: stopped after ${result.pagesVisited} of ${result.totalPages} page(s).`, 'ok');
  } else if (result.ok) {
    setStatusText(personaRunStatusDiv, `${personaName}: visited ${result.pagesVisited} of ${result.totalPages} page(s).`, 'ok');
  } else {
    setStatusText(personaRunStatusDiv, `${personaName}: ${result.error}`, 'error');
  }

  await refreshPersonaStats();
  const unlock = await refreshFrankPoints();
  refreshPersonaLockState(unlock);
  await refreshConfuserStatus(unlock);
}

// Clicking any persona opens this one shared modal -- repopulated per
// persona rather than building all twenty into the page up front. It's
// the deliberate "yes, actually do this" step that used to be a native
// confirm() dialog: Run persona (or Stop, if this is the one currently
// running) always shows; Add URL only shows once persona-smoke-test (or
// a real run -- see lib/persona-url-health.js) has pulled 2 of this
// persona's URLs for failing 3 checks in a row.
const personaModalOverlay = document.getElementById('personaModalOverlay');
const personaModalNameHeading = document.getElementById('personaModalName');
const personaModalRunButton = document.getElementById('personaModalRunButton');
const personaModalRunStatusDiv = document.getElementById('personaModalRunStatus');
const personaModalUrlSection = document.getElementById('personaModalUrlSection');
const personaModalUrlInput = document.getElementById('personaModalUrlInput');
const personaModalAddUrlButton = document.getElementById('personaModalAddUrlButton');
const personaModalUrlStatusDiv = document.getElementById('personaModalUrlStatus');
const personaModalCloseButton = document.getElementById('personaModalClose');

let modalPersonaName = null;
let modalPersonaButton = null;

function closePersonaModal() {
  personaModalOverlay.hidden = true;
  modalPersonaName = null;
  modalPersonaButton = null;
  personaModalUrlInput.value = '';
  setStatusText(personaModalRunStatusDiv, '');
  setStatusText(personaModalUrlStatusDiv, '');
}

async function openPersonaModal(personaName, button) {
  modalPersonaName = personaName;
  modalPersonaButton = button;
  personaModalNameHeading.textContent = personaName;
  personaModalRunButton.textContent = currentRunningPersona === personaName ? 'Stop' : 'Run persona';
  setStatusText(personaModalRunStatusDiv, '');
  setStatusText(personaModalUrlStatusDiv, '');
  personaModalUrlInput.value = '';

  const status = await window.personaAPI.getUrlStatus();
  const info = status[personaName];
  personaModalUrlSection.hidden = !info || !info.needsUrl;

  personaModalOverlay.hidden = false;
}

personaModalCloseButton.addEventListener('click', closePersonaModal);
// Clicking the dimmed backdrop closes it too, same as clicking outside
// any other dialog -- only when the click actually lands on the overlay
// itself, not something bubbling up from inside the modal box.
personaModalOverlay.addEventListener('click', (event) => {
  if (event.target === personaModalOverlay) closePersonaModal();
});

personaModalRunButton.addEventListener('click', () => {
  const personaName = modalPersonaName;
  const button = modalPersonaButton;
  closePersonaModal();

  // While this persona is running, the modal's own button is the Stop
  // control instead of starting a second run -- same as the roster
  // button's own label already shows while runPersona is in progress.
  if (currentRunningPersona === personaName) {
    window.personaAPI.cancel();
    setStatusText(personaRunStatusDiv, `Stopping ${currentRunningPersona}...`);
    return;
  }
  runPersona(personaName, button);
});

personaModalAddUrlButton.addEventListener('click', async () => {
  const personaName = modalPersonaName;
  const url = personaModalUrlInput.value.trim();

  if (!url) {
    setStatusText(personaModalUrlStatusDiv, 'Type a URL first.', 'error');
    return;
  }

  personaModalAddUrlButton.disabled = true;
  const result = await window.personaAPI.addUrl(personaName, url);
  personaModalAddUrlButton.disabled = false;

  if (result.ok) {
    personaModalUrlInput.value = '';
    setStatusText(personaModalUrlStatusDiv, 'Added!', 'ok');
    // Backend already cleared this persona's removed-since-add count --
    // wait a moment so "Added!" is actually visible before this section
    // (and that message with it) disappears along with it.
    setTimeout(() => {
      personaModalUrlSection.hidden = true;
    }, 1200);
  } else {
    setStatusText(personaModalUrlStatusDiv, result.error, 'error');
  }
});

document.querySelectorAll('.persona-buttons button[data-persona]').forEach((button) => {
  button.addEventListener('click', () => openPersonaModal(button.dataset.persona, button));
});
