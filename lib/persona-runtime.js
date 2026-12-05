// Shared by every persona script (engine/*-session.js) and by the harness
// window's The Confuser. Each persona script uses this to run its own
// list solo; The Confuser uses the lower-level pieces (openPersonaContext,
// visitOneSite) directly so it can open one persona's window, visit a
// single page, close it, and move on to a different persona — the same
// single-site-visit behavior either way, just driven one page at a time
// instead of a whole list at once.

const { chromium } = require('playwright');
const { isHttpUrl, isSafeInternalLink } = require('./safe-links');
const { pickReferrer } = require('./referrers');
const { recordUrlOutcome } = require('./persona-url-health');
const { detectTrackers } = require('./page-trackers');
const { recordTrackersObserved } = require('./persona-tracker-observations');
const { pickSessionUrls } = require('./persona-priority');
const { discoverNewUrl } = require('./persona-discovery');

// How long to sit on each page before moving to the next, so the visit
// looks like someone reading rather than a bot racing through a list.
const MIN_PAUSE_MS = 4000;
const MAX_PAUSE_MS = 12000;

// How many extra pages to follow into a site after landing on it, so a
// visit looks like someone actually browsing instead of just loading a
// homepage and leaving.
const MAX_DEPTH_PER_SITE = 2;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomPause() {
  return MIN_PAUSE_MS + Math.random() * (MAX_PAUSE_MS - MIN_PAUSE_MS);
}

// After landing on a site, follows a few more same-site links (never
// clicking — it reads the links off the page and navigates directly, the
// same way the fixed URL list is visited) so the visit looks like actual
// browsing instead of one page load per site. Links are judged against
// page.url(), the page as actually loaded, not the URL that was asked
// for: after a redirect (http -> https, or onto another site) the two
// differ, and only the loaded page's origin says what's "same-site".
async function browseDeeper(page) {
  for (let i = 0; i < MAX_DEPTH_PER_SITE; i++) {
    const currentUrl = page.url();
    const links = await page.$$eval('a[href]', (anchors) =>
      anchors.map((a) => ({ href: a.href, rel: a.rel || '' }))
    );
    const candidates = links.filter((link) => isSafeInternalLink(link.href, link.rel, currentUrl));

    if (candidates.length === 0) {
      console.log('  No safe links to go deeper on here — moving to the next site.');
      break;
    }

    const next = candidates[Math.floor(Math.random() * candidates.length)];
    console.log(`  Going deeper: ${next.href}`);
    // The real referrer for this hop is just the page we're already on --
    // Playwright doesn't set that automatically for a goto() the way a
    // real click would, so it has to be passed in by hand.
    await page.goto(next.href, { waitUntil: 'domcontentloaded', referer: currentUrl });

    const pause = randomPause();
    console.log(`  Pausing ${Math.round(pause / 1000)}s before going deeper...`);
    await sleep(pause);
  }
}

// Opens one persona's persistent browser context, presenting as the
// device fingerprint that persona defines (see DEVICE in each
// engine/*-session.js file) rather than one fingerprint shared by every
// persona — same viewport/user-agent/pixel-density everywhere would let
// a tracker tell "these six profiles are the same physical device" even
// with cookies and browsing history kept apart. Uses the real,
// already-installed Google Chrome instead of downloading Playwright's own
// separate Chromium build — the persona still gets its own isolated
// profile folder, this only picks which browser binary runs it.
async function openPersonaContext(profileDir, device) {
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chrome',
    headless: false,
    acceptDownloads: false,
    args: ['--disable-extensions', '--disable-sync'],
    ...device.playwright,
  });

  // Playwright's device profiles don't cover navigator.platform, so set
  // it by hand to match the OS the rest of the fingerprint claims,
  // instead of leaking this machine's real one.
  await context.addInitScript((platform) => {
    Object.defineProperty(navigator, 'platform', { get: () => platform });
  }, device.platform);

  return context;
}

// Visits one URL in an already-open persona context: navigates, pauses,
// then browses a couple of links deeper — the one-site-visit behavior
// every persona uses, whether it's running its own list top to bottom or
// The Confuser is calling it one page at a time.
//
// file is that persona's own engine/*-session.js filename, same as
// runPersonaSession takes below -- when given, whichever known trackers
// (see lib/page-trackers.js) show up while this landing page loads get
// recorded against this exact url, keyed by that file, in
// engine/persona-tracker-observations.json. Only the landing page is
// watched, not the deeper links browseDeeper follows after it, since
// those aren't part of any persona's own configured URL list. Optional so
// callers that don't care about this (none exist today, but nothing
// requires passing it) still work.
async function visitOneSite(context, url, file) {
  if (!isHttpUrl(url)) throw new Error('Only HTTP(S) URLs without credentials can be visited.');
  const page = context.pages()[0] || (await context.newPage());
  // A landing visit needs a synthetic referrer -- there's no real
  // previous page in this session to credit it to, so it's picked to
  // look like it came from a search result, a social link, or nowhere
  // (a bookmark/typed URL), the same mix real traffic has.
  const referer = pickReferrer(url);
  console.log(`Visiting ${url}${referer ? ` (referred by ${referer})` : ' (direct, no referrer)'}`);
  const { trackers } = await detectTrackers(page, () =>
    page.goto(url, { waitUntil: 'domcontentloaded', ...(referer ? { referer } : {}) })
  );
  if (file) recordTrackersObserved(file, url, trackers);

  const pause = randomPause();
  console.log(`Pausing ${Math.round(pause / 1000)}s before going deeper...`);
  await sleep(pause);

  await browseDeeper(page);
}

// Runs a session for one persona: opens its context, visits a random
// subset of its own URL list (see pickSessionUrls in
// lib/persona-priority.js -- not the same handful of URLs, or even the
// same number of them, every time), tries once to discover a brand-new
// URL to add to its list (see lib/persona-discovery.js), closes. What
// each persona script does when run on its own (node
// engine/rancher-session.js) and what the idle-triggered background
// engine calls too. The Confuser does not use this — it drives
// openPersonaContext/visitOneSite directly so it can mix pages across
// personas instead of finishing one list at a time, and doesn't attempt
// discovery itself.
//
// file is that persona's own engine/*-session.js filename (e.g.
// 'rancher-session.js') -- recordUrlOutcome needs it to know which file
// to edit if a URL ends up getting removed. A URL failing here doesn't
// stop the rest of the session (same resilience The Confuser already
// has); it's just recorded as a failure and the session moves on, same
// as a URL failing a manual persona-smoke-test check would be.
async function runPersonaSession(profileDir, urls, device, file) {
  const context = await openPersonaContext(profileDir, device);
  try {
    // Already its own fresh array, not urls itself -- removing a URL
    // mid-run (see below) mutates the real `urls` array in place, which
    // would shift indexes out from under a live for-loop over that same
    // array if this loop were iterating urls directly.
    const urlsToVisit = pickSessionUrls(urls, file);
    for (const url of urlsToVisit) {
      try {
        await visitOneSite(context, url, file);
        recordUrlOutcome(file, url, true);
      } catch (err) {
        console.error(`Failed to visit ${url}: ${err.message}`);
        if (recordUrlOutcome(file, url, false)) {
          const index = urls.indexOf(url);
          if (index !== -1) urls.splice(index, 1);
        }
      }
    }

    await discoverNewUrl(context, urls, file);
  } finally {
    await context.close();
  }
}

module.exports = { openPersonaContext, visitOneSite, runPersonaSession };
