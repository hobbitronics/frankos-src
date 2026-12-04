// Standalone, manual-only script for one persona (the early retiree /
// FIRE community). No idle trigger, no scheduling, no other personas —
// just open the profile, browse the list below, close.
//
// Run with: node engine/early-retiree-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'early-retiree');

// This persona's own device fingerprint — an Android tablet, distinct
// from every other persona's so they don't all look like the same
// physical device to a fingerprinting script. Must stay Chrome-based
// (never an iPad/Safari descriptor, or a descriptor whose user agent
// isn't really Chrome at all, like the Kindle Fire's own Silk browser):
// this always launches real Chrome, so a non-Chrome user agent out of a
// Chromium engine would be a mismatch a sophisticated fingerprint could
// catch.
const DEVICE = { playwright: devices['Nexus 10'], platform: 'Linux armv8l' };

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
  'https://www.financialsamurai.com/why-i-failed-at-early-retirement-a-love-story/',
  'https://www.financialsamurai.com/the-fundamentals-of-fire-financial-independence-retire-early/',
  'https://www.financialsamurai.com/the-risks-of-fire-financial-independence-retire-early/',
  'https://www.financialsamurai.com/early-retirement-fire-is-becoming-obsolete/',
  'https://www.financialsamurai.com/in-search-of-fire-financial-samurai-retirement-portfolio-review/',
  // Tools & communities
  'https://firecalc.com/',
  'https://cfiresim.com',
  'https://www.bogleheads.org/forum/viewtopic.php?t=403975',
  'https://www.bogleheads.org/wiki/Main_Page',
  'https://www.early-retirement.org/',
  'https://www.empower.com',
  'https://www.newretirement.com/',
  'https://www.financialsamurai.com/forums/index.php?board=26.20',
  'https://fireproofme.com/',
  'https://en.wikipedia.org/wiki/Personal_Capital',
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
applyUrlOverrides('early-retiree-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'early-retiree-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/early-retiree-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
