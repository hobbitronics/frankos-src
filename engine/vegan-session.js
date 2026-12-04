// Standalone, manual-only script for one persona (the strict vegan /
// plant-based eater). No idle trigger, no scheduling, no other personas
// — just open the profile, browse the list below, close.
//
// Run with: node engine/vegan-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'vegan');

// This persona's own device fingerprint — an Android tablet, distinct
// from every other persona's so they don't all look like the same
// physical device to a fingerprinting script. Must stay Chrome-based
// (never an iPhone/Safari descriptor, or a descriptor whose user agent
// isn't really Chrome at all, like the Kindle Fire's own Silk browser):
// this always launches real Chrome, so a non-Chrome user agent out of a
// Chromium engine would be a mismatch a sophisticated fingerprint could
// catch.
const DEVICE = { playwright: devices['Nexus 7'], platform: 'Linux armv8l' };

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
  'https://www.forksoverknives.com/what-to-eat/',
  'https://forksoverknives.com/7-tips-succeed-healthy-vegan-diet',
  'https://www.forksoverknives.com/',
  'https://www.health.harvard.edu/blog/impossible-and-beyond-how-healthy-are-these-meatless-burgers-2019081517448',
  'https://www.pcrm.org/good-nutrition/plant-based-diets/ffl/classes/132568',
  // Product pages
  'https://www.beyondmeat.com/en-US/products',
  'https://impossiblefoods.com/',
  'https://www.futurekind.com/products/vegan-multivitamin',
  'https://www.futurekind.com/',
  'https://www.amazon.com/Organic-Vegan-Plant-Based-Protein-Powder-Vanilla/dp/B0912J1382',
  'https://www.bragg.com/products/bragg-nutritional-yeast',
  'https://www.amazon.com/Bragg-Premium-Nutritional-Yeast-Seasoning/dp/B09HJNL75R',
  'https://www.amazon.com/Bragg-Nutritional-Yeast-Seasoning-Premium/dp/B00OK0IAOO',
  'https://www.bragg.com/products/nutritional-yeast',
  'https://www.amazon.com/Bragg-Nutritional-Seasoning-Premium-Bottles/dp/B01DMQLV9W',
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
applyUrlOverrides('vegan-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'vegan-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/vegan-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
