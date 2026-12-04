// Standalone, manual-only script for one persona (the luddite). No idle
// trigger, no scheduling, no other personas — just open the profile,
// browse the list below, close.
//
// Run with: node engine/luddite-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'luddite');

// This persona's own device fingerprint — an old, basic Android phone,
// distinct from every other persona's so they don't all look like the
// same physical device to a fingerprinting script. Must stay
// Chrome-based (never an iPhone/Safari descriptor, and not every old
// Android device Playwright lists — a few, like the Galaxy S III and
// BlackBerry Z30, ship a pre-Chrome stock-browser user agent with no
// "Chrome/" token at all, which would be just as much of a mismatch
// against the real Chromium engine this always launches): this always
// launches real Chrome, so a non-Chrome user agent out of a Chromium
// engine would be a mismatch a sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Nexus 4'], platform: 'Linux armv8l' };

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
  // Articles
  'https://en.wikipedia.org/wiki/Light_Phone',
  'https://en.wikipedia.org/wiki/Light_Phone_III',
  'https://slate.com/technology/2025/04/light-phone-iii-review-dumbphone-minimalism-iphone-apple.html',
  'https://www.fieldmag.com/articles/light-phone-iii-review',
  'https://www.punkt.ch/en/inspiration/library/digital-minimalism',
  // Product pages
  'https://www.thelightphone.com/lightiii',
  'https://www.thelightphone.com/',
  'https://www.punkt.ch/products/mp02-4g-minimalist-phone',
  'https://www.amazon.com/Punkt-MP02-Factory-Unlocked-Smartphone/dp/B07ML3ZHT4',
  'https://www.punkt.ch/collections/products',
  'https://dumbwireless.com/products/punkt-mp02',
  'https://analogbag.net/blog/light-phone-vs-mudita-vs-punkt',
  'https://the-gadgeteer.com/2026/04/17/minimalist-phones-2026/',
  'https://www.vice.com/en/via/light-phone-iii-review/',
  'https://uncrate.com/light-phone-3/',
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
applyUrlOverrides('luddite-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'luddite-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/luddite-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
