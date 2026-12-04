// Standalone, manual-only script for one persona (the loud car guy). No
// idle trigger, no scheduling, no other personas — just open the
// profile, browse the list below, close.
//
// Run with: node engine/car-guy-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'car-guy');

// This persona's own device fingerprint — a different Android phone
// than any other persona, so they don't all look like the same physical
// device to a fingerprinting script. Must stay Chrome-based (never an
// iPhone/Safari descriptor, or an old-Android descriptor whose user
// agent predates Chrome entirely, like the Galaxy Note II): this always
// launches real Chrome, so a non-Chrome user agent out of a Chromium
// engine would be a mismatch a sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Pixel 2 XL'], platform: 'Linux armv8l' };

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
  'https://www.jegs.com/tech-articles/borla-vs-flowmaster-exhaust-system/',
  'https://www.americantrucks.com/magnaflow-vs-borla-which-exhaust-performs-and-sounds-the-best-at-tech-guide.html',
  'https://theroadinsider.com/magnaflow-vs-flowmaster-vs-borla-exhaust-comparison/',
  'https://www.hptuners.com/articles/a-beginners-guide-to-engine-tuning/',
  'https://trail4runner.com/2017/11/07/4runner-exhaust-magnaflow-borla-gibson/',
  // Product pages
  'https://www.amazon.com/Borla-Cat-Back-Exhaust-System-S-Type/dp/B0B8NBJ513',
  'https://www.amazon.com/Borla-140424-Cat-Back-System/dp/B005GBIU46',
  'https://hhtruckaccessories.com/brand/borla/category/exhaust/series/cat-back-exhaust-systems',
  'https://hhtruckaccessories.com/brand/magnaflow-exhaust-products/category/exhaust',
  'https://www.automotiveexhaust.com/borla',
  'https://www.automotiveexhaust.com/product/140747',
  'https://www.knfilters.com/cold-air-intakes',
  'https://www.knfilters.com/',
  'https://www.amazon.com/Cold-Air-Intake-Kit-Performance/dp/B08XDWZ9M1',
  'https://www.amazon.com/Cold-Air-Intake-Kit-Performance/dp/B097WG7YRK',
  'https://www.amazon.com/Cold-Air-Intake-Kit-Acceleration/dp/B003NDI6V6',
  'https://www.hptuners.com/product/core-ecu-bundle/',
  'https://www.hptuners.com/product-tag/ecu/',
  'https://www.dragtimes.com/exhaust-systems.php',
  'https://en.wikipedia.org/wiki/Engine_tuning',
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
applyUrlOverrides('car-guy-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'car-guy-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/car-guy-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
