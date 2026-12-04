// Standalone, manual-only script for one persona (the bat fan). No
// idle trigger, no scheduling, no other personas — just open the
// profile, browse the list below, close.
//
// Run with: node engine/bat-fan-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'bat-fan');

// This persona's own device fingerprint — a different Android phone
// than any other persona, so they don't all look like the same physical
// device to a fingerprinting script. Must stay Chrome-based (never an
// iPhone/iPad/Safari descriptor, or an old-Android descriptor whose user
// agent predates Chrome entirely): this always launches real Chrome, so
// a non-Chrome user agent out of a Chromium engine would be a mismatch a
// sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Pixel 8a'], platform: 'Linux armv8l' };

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

// Real target URLs -- this persona's actual site list, built around the
// Virginia big-eared bat (Virginia's state bat). Live now: ACTIVE_URLS
// (below) points here. Gathered from search results and checked against
// every other persona's list and the harness's measurement basket, but
// not yet load-tested -- run `npm run persona-smoke-test` to confirm
// each one opens.
const REAL_URLS = [
  // Articles
  'https://dwr.virginia.gov/wildlife/information/virginia-big-eared-bat/',
  'https://en.wikipedia.org/wiki/Virginia_big-eared_bat',
  'https://www.tn.gov/content/tn/twra/wildlife/mammals/mammals-bats/Virginia-Big-eared-Bat.html',
  'https://fw.ky.gov/Wildlife/Pages/Virginia-Big-Eared-Bat.aspx',
  'https://www.ncpedia.org/node/12142',
  'https://www.chesapeakebay.net/discover/field-guide/entry/virginia_big_eared_bat',
  'https://www.batcon.org/batty-poetry-virginia-governor-inspired-by-the-virginia-big-eared-bat/',
  'https://www.batcon.org/states-with-bats/',
  'https://www.batcon.org/bat/corynorhinus-townsendii/',
  'https://dwr.virginia.gov/wildlife/bats/white-nose-syndrome/',
  'https://cwhl.vet.cornell.edu/disease/white-nose-syndrome',
  'https://www.livescience.com/technology/best-bat-detectors-hear-bats-and-their-echolocation',
  // Product / tool pages
  'https://www.merlintuttle.org/batty-gifts-for-bat-fans/',
  'https://batbnb.com/blogs/blog/holiday-gift-guide',
  'https://batmanagement.com/collections/gift-ideas',
  'https://www.wildlifeacoustics.com/products/echo-meter-touch-2',
  'https://www.acornnaturalists.com/products/field-equipment-supplies/animal-detection/echo-meter-touch-2r-ultrasonic-bat-detector-recorder-analyzer-usb-c.html',
  'https://www.cabelas.com/shop/en/woodlink-rustic-farmhouse-bat-house',
  'https://www.nhbs.com/echo-meter-touch-2',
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
applyUrlOverrides('bat-fan-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'bat-fan-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/bat-fan-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
