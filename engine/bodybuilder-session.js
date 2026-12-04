// Standalone, manual-only script for one persona (the bulking
// bodybuilder). No idle trigger, no scheduling, no other personas — just
// open the profile, browse the list below, close.
//
// Run with: node engine/bodybuilder-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'bodybuilder');

// This persona's own device fingerprint — a different Android phone
// than any other persona, so they don't all look like the same physical
// device to a fingerprinting script. Must stay Chrome-based (never an
// iPhone/Safari descriptor): this always launches real Chrome, so a
// Safari-flavored user agent out of a Chromium engine would be a
// mismatch a sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Pixel 8 Pro'], platform: 'Linux armv8l' };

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
  'https://www.healthline.com/nutrition/bulking',
  'https://barbend.com/how-to-bulk/',
  'https://barbend.com/news/how-many-calories-to-eat-bulking-season/',
  'https://fitbod.me/blog/calories-and-macros-for-bulking/',
  'https://barbend.com/rogue-ohio-leather-lifting-belt-review/',
  // Product pages
  'https://www.amazon.com/OPTIMUM-NUTRITION-Serious-Protein-Chocolate/dp/B00GJXA2RS',
  'https://www.amazon.com/OPTIMUM-NUTRITION-Serious-Weight-Protein/dp/B002DYIZPS',
  'https://www.amazon.com/OPTIMUM-NUTRITION-Serious-Protein-Strawberry/dp/B0015R36XU',
  'https://www.amazon.com/Transparent-Labs-Gainer-Protein-Powder/dp/B0FC6WJKWP',
  'https://www.transparentlabs.com/products/mass-gainer',
  'https://www.amazon.com/NUTRITION-Micronized-Creatine-Monohydrate-Unflavored/dp/B002DYIZEY',
  'https://www.amazon.com/NUTRITION-Micronized-Creatine-Monohydrate-Unflavored/dp/B002DYIZEE',
  'https://www.roguefitness.com/rogue-ohio-lifting-belt-double-prong',
  'https://www.roguefitness.com/rogue-premium-ohio-lifting-belt',
  'https://www.roguefitness.com/rogue-oly-ohio-lifting-belt',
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
applyUrlOverrides('bodybuilder-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'bodybuilder-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/bodybuilder-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
