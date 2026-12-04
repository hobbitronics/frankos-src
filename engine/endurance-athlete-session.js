// Standalone, manual-only script for one persona (the endurance
// athlete). No idle trigger, no scheduling, no other personas — just
// open the profile, browse the list below, close.
//
// Run with: node engine/endurance-athlete-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'endurance-athlete');

// This persona's own device fingerprint — a different Android phone
// than any other persona, so they don't all look like the same physical
// device to a fingerprinting script. Must stay Chrome-based (never an
// iPhone/Safari descriptor): this always launches real Chrome, so a
// Safari-flavored user agent out of a Chromium engine would be a
// mismatch a sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Galaxy A55'], platform: 'Linux armv8l' };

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
  'https://www.rei.com/learn/expert-advice/trail-running-ultramarathon.html',
  'https://www.irunfar.com/fuel-up-an-introduction-to-fueling-for-trail-running',
  'https://www.irunfar.com/training/fueling',
  'https://www.irunfar.com/health/nutrition',
  'https://www.rei.com/blog/run/ultra-diaries-my-favorite-ultramarthon-gear',
  // Product pages
  'https://www.amazon.com/Nuun-Hydration-Variety-Improved-Flavors/dp/B01AMVB87A',
  'https://www.amazon.com/Nuun-Hydration-Electrolyte-Essential-Electrolytes/dp/B019GU4ILQ',
  'https://www.amazon.com/SaltStick-Fastchews-Electrolyte-Hydration-Supplements/dp/B01IUVIN36',
  'https://www.amazon.com/SaltStick-Fastchews-Electrolyte-Hydration-Supplements/dp/B01IUVUMSK',
  'https://www.amazon.com/Hydration-Servings-Electrolyte-Developed-Performance/dp/B075NPB5S1',
  'https://www.altrarunning.com/en-us/products/mens-escalante-5-al0a85t2',
  'https://www.altrarunning.com/en-us/road/mens-escalante-4/AL0A85NE.html',
  'https://www.amazon.com/Vibram-Mens-FiveFingers-V-Run-Running/dp/B0FCZQVRCZ',
  'https://www.amazon.com/Vibram-Mens-FiveFingers-V-Trail-Running/dp/B07QLZ39HH',
  'https://www.amazon.com/Vibram-FiveFingers-V-Run-Retro-Shoes/dp/B0BGJJ8LX9',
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
applyUrlOverrides('endurance-athlete-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'endurance-athlete-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/endurance-athlete-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
