// Standalone, manual-only script for one persona (the yacht bro). No idle
// trigger, no scheduling, no other personas — just open the profile,
// browse the list below, close.
//
// Run with: node engine/yacht-bro-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'yacht-bro');

// This persona's own device fingerprint — a higher-end, high-DPI
// Windows desktop, distinct from every other persona's so the six don't
// all look like the same physical device to a fingerprinting script.
// Must stay Chrome-based (never an iPhone/Safari descriptor): this
// always launches real Chrome, so a Safari-flavored user agent out of a
// Chromium engine would be a mismatch a sophisticated fingerprint could
// catch.
const DEVICE = { playwright: devices['Desktop Chrome HiDPI'], platform: 'Win32' };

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
  // Financial / stock trading
  'https://www.bloomberg.com/',
  'https://www.wsj.com/',
  'https://www.cnbc.com/',
  'https://finance.yahoo.com/',
  'https://www.marketwatch.com/',
  'https://www.barrons.com/',
  'https://www.morningstar.com/',
  'https://seekingalpha.com/',
  'https://www.interactivebrokers.com/',
  'https://www.schwab.com/',
  'https://www.fidelity.com/',
  'https://us.etrade.com/',
  'https://robinhood.com/',
  'https://www.ft.com/',
  // Luxury watches
  'https://www.hodinkee.com/',
  'https://www.chrono24.com/',
  'https://www.thewatchbox.com/',
  'https://www.bobswatches.com/',
  'https://www.crownandcaliber.com/',
  'https://www.watchuseek.com/',
  'https://www.rolex.com/',
  'https://www.patek.com/',
  'https://www.audemarspiguet.com/',
  'https://www.omegawatches.com/',
  'https://www.acollectedman.com/',
  // Boating & yachts
  'https://www.yachtworld.com/',
  'https://www.boattrader.com/',
  'https://www.superyachttimes.com/',
  'https://www.boatinternational.com/',
  'https://robbreport.com/',
  'https://www.boatus.com/',
  'https://www.marinetraffic.com/',
  'https://www.vikingyachts.com/',
  'https://www.searay.com/',
  'https://www.cruisersyachts.com/',
  'https://www.yachtingmagazine.com/',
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
applyUrlOverrides('yacht-bro-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'yacht-bro-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/yacht-bro-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
