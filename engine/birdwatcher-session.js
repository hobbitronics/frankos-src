// Standalone, manual-only script for one persona (the birdwatcher). No
// idle trigger, no scheduling, no other personas — just open the
// profile, browse the list below, close.
//
// Run with: node engine/birdwatcher-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'birdwatcher');

// This persona's own device fingerprint — a different Android phone
// than any other persona, so they don't all look like the same physical
// device to a fingerprinting script. Must stay Chrome-based (never an
// iPhone/iPad/Safari descriptor, or an old-Android descriptor whose user
// agent predates Chrome entirely): this always launches real Chrome, so
// a non-Chrome user agent out of a Chromium engine would be a mismatch a
// sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Galaxy S9+'], platform: 'Linux armv8l' };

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
  'https://www.audubon.org/magazine/merlin-magical-it-still-makes-mistakes',
  'https://news.cornell.edu/node/324030',
  'https://blog.nature.org/feature/the-only-birding-apps-youll-ever-need/',
  'https://birdingfrontiers.com/bird-identification-apps-that-help',
  'https://encenter.org/resources-for-birders/',
  // Product / tool pages
  'https://apps.apple.com/us/app/merlin-bird-id-by-cornell-lab/id773457673',
  'https://play.google.com/store/apps/details?id=com.labs.merlinbirdid.app&hl=en_US',
  'https://www.allaboutbirds.org',
  'https://ebird.org',
  'https://www.audubon.org/app',
  'https://www.sibleyguides.com/product/sibley-eguide-to-birds-app/',
  'https://sibleyguides.com/about/the-sibley-eguide-to-birds-app/',
  'https://www.amazon.com/Vortex-Optics-Diamondback-Prism-Binoculars/dp/B0CBSZDF2V',
  'https://www.amazon.com/stores/Vortex/page/2ED01FF4-A7DD-40E0-972F-DAE45A4A3056',
  'https://www.wbu.com/',
  'https://order.wbu.com/shop/bird-feeders',
  'https://order.wbu.com/shop/bird-food/specialty-feeders',
  'https://www.wbu.com/smart-feeders-and-houses/',
  'https://en.wikipedia.org/wiki/Wild_Birds_Unlimited',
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
applyUrlOverrides('birdwatcher-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'birdwatcher-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/birdwatcher-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
