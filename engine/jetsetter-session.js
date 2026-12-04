// Standalone, manual-only script for one persona (the jetsetter). No idle
// trigger, no scheduling, no other personas — just open the profile,
// browse the list below, close.
//
// Run with: node engine/jetsetter-session.js

const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'jetsetter');

// This persona's own device fingerprint — a MacBook. Unlike an iPhone,
// this is safe: Chrome on macOS is genuinely Chromium under the hood
// (Chrome on iOS isn't — Apple requires every iOS browser to run on its
// WebKit engine, so a "Chrome for iPhone" UA would be a real mismatch
// against the actual Chromium engine this always launches). Built by
// hand rather than from Playwright's device list, which doesn't ship a
// Mac-flavored Chrome descriptor — just the Windows user agent and
// platform swapped for macOS's, same Chrome version as the other
// personas' descriptors so it doesn't stand out on its own.
const DEVICE = {
  playwright: {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.7922.34 Safari/537.36',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    isMobile: false,
    hasTouch: false,
    defaultBrowserType: 'chromium',
  },
  platform: 'MacIntel',
};

// Localhost placeholders -- not used while ACTIVE_URLS (below) points at
// REAL_URLS, but kept here to switch back to if this persona ever needs
// to run against localhost again instead of its real sites.
const DEV_URLS = [
  'http://localhost:3000/page-1',
  'http://localhost:3000/page-2',
  'http://localhost:3000/page-3',
  'http://localhost:3000/page-4',
  'http://localhost:3000/page-5',
  'http://localhost:3000/page-6',
  'http://localhost:3000/page-7',
  'http://localhost:3000/page-8',
  'http://localhost:3000/page-9',
  'http://localhost:3000/page-10',
];

// Real, vetted target URLs -- this persona's actual site list. Live now:
// ACTIVE_URLS (below) points here.
const REAL_URLS = [
  // Flight search & booking
  'https://www.skyscanner.com/',
  'https://www.kayak.com/',
  'https://matrix.itasoftware.com/',
  // Points, miles & loyalty
  'https://thepointsguy.com/',
  'https://onemileatatime.com/',
  'https://viewfromthewing.com/',
  'https://awardwallet.com/',
  'https://www.flyertalk.com/',
  // Private aviation
  'https://www.netjets.com/',
  'https://www.wheelsup.com/',
  'https://www.vistajet.com/',
  'https://www.privatefly.com/',
  // Luxury hotels & travel networks
  'https://www.mrandmrssmith.com/',
  'https://www.lhw.com/',
  'https://www.virtuoso.com/',
  'https://www.fourseasons.com/',
  'https://www.aman.com/',
  // Airport & inflight comfort
  'https://www.prioritypass.com/',
  'https://www.seatguru.com/',
  // Luxury luggage & travel gear
  'https://www.rimowa.com/',
  'https://www.awaytravel.com/',
  'https://www.tumi.com/',
  // Travel editorial
  'https://www.cntraveler.com/',
  'https://www.travelandleisure.com/',
  'https://www.afar.com/',
  // Bespoke travel & concierge
  'https://www.blacktomato.com/',
  'https://www.quintessentially.com/',
  // Documentation & entry
  'https://ttp.cbp.dhs.gov/',
  'https://www.iatatravelcentre.com/',
  'https://www.zdnet.com/article/google-search-alternatives-no-ai/',
];

// Opens this persona's own browser profile and visits every URL in
// ACTIVE_URLS in order — the actual browsing behavior (pauses, browsing a
// couple of links deeper on each site) lives in lib/persona-runtime.js,
// shared with every other persona and with the harness window's The
// Confuser, which drives the same visit-one-site behavior one page at a
// time instead of a whole list at once.
// ACTIVE_URLS is the one line that picks which list (DEV_URLS or
// REAL_URLS) actually runs -- see CLAUDE.md's "Persona target URLs".
// Folds in anything added or removed since this shipped (a
// discovery, a manual 'Add a URL', a dead link dropped) --
// see lib/persona-url-overrides.js for why this lives outside
// this file instead of rewriting REAL_URLS here directly.
applyUrlOverrides('jetsetter-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'jetsetter-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/jetsetter-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
