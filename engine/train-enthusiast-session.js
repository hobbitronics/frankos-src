// Standalone, manual-only script for one persona (the train enthusiast).
// No idle trigger, no scheduling, no other personas — just open the
// profile, browse the list below, close.
//
// Run with: node engine/train-enthusiast-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'train-enthusiast');

// This persona's own device fingerprint — an Android tablet, distinct
// from every other persona's so the six don't all look like the same
// physical device to a fingerprinting script. Must stay Chrome-based
// (never an iPhone/Safari descriptor): this always launches real Chrome,
// so a Safari-flavored user agent out of a Chromium engine would be a
// mismatch a sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Galaxy Tab S9'], platform: 'Linux armv8l' };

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
  // News & magazines
  'https://www.trains.com/',
  'https://www.railwayage.com/',
  'https://www.railjournal.com/',
  'https://www.classictrains.com/',
  'https://www.railfan.com/',
  // Model railroading
  'https://mrr.trains.com/',
  'https://model-railroad-hobbyist.com/',
  'https://www.rrmodelcraftsman.com/',
  'https://www.nmra.org/',
  'https://www.walthers.com/',
  // Spotting, photography & forums
  'https://www.trainorders.com/',
  'https://www.railroadfan.com/',
  'https://www.railpictures.net/',
  'https://www.rrpicturearchives.net/',
  'https://www.openrailwaymap.org/',
  // Museums
  'https://www.californiarailroad.museum/',
  'https://www.borail.org/',
  'https://www.railwaymuseum.org.uk/',
  'https://www.coloradorailroadmuseum.org/',
  'https://www.nps.gov/stea/',
  // Heritage & scenic railroads
  'https://www.durangotrain.com/',
  'https://www.cumbrestoltec.com/',
  'https://www.strasburgrailroad.com/',
  'https://www.thetrain.com/',
  // Advocacy & official rail
  'https://www.railpassengers.org/',
  'https://www.amtrak.com/',
  'https://railroads.dot.gov/',
  'https://uic.org/',
  // Preservation community
  'https://www.rypn.org/',
  'https://www.national-preservation.com/',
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
applyUrlOverrides('train-enthusiast-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'train-enthusiast-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/train-enthusiast-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
