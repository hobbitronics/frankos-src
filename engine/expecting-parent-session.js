// Standalone, manual-only script for one persona (the expecting/new
// parent). No idle trigger, no scheduling, no other personas — just
// open the profile, browse the list below, close.
//
// Run with: node engine/expecting-parent-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'expecting-parent');

// This persona's own device fingerprint — a different Android phone
// than any other persona, so they don't all look like the same physical
// device to a fingerprinting script. Must stay Chrome-based (never an
// iPhone/Safari descriptor, or an old-Android descriptor whose user
// agent predates Chrome entirely): this always launches real Chrome, so
// a non-Chrome user agent out of a Chromium engine would be a mismatch a
// sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Pixel 9'], platform: 'Linux armv8l' };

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
  // Pregnancy tracking & medical info
  'https://www.thebump.com/pregnancy-week-by-week',
  'https://americanpregnancy.org/pregnancy/week-by-week/',
  'https://www.marchofdimes.org/pregnancy-week-week',
  'https://kidshealth.org/en/parents/pregnancy-calendar-intro.html',
  'https://www.healthline.com/health/pregnancy/week-by-week-calendar',
  'https://www.mayoclinic.org/healthy-lifestyle/pregnancy-week-by-week/basics/healthy-pregnancy/hlv-20049471',
  'https://www.acog.org/womens-health/pregnancy',
  'https://www.whattoexpect.com',
  'https://www.babycenter.com',
  'https://www.pampers.com/en-us/pregnancy/pregnancy-calendar',
  // Registries
  'https://www.babylist.com',
  'https://www.amazon.com/baby-reg',
  'https://www.target.com/gift-registry/baby',
  // Strollers & car seats
  'https://uppababy.com/strollers/full-size/vista-v3/',
  'https://www.babylist.com/gp/uppababy-vista-v3-stroller/54909/2036880',
  'https://www.babylist.com/gp/uppababy-vista-v3-stroller-v3-bassinet-bundle/55801/2096167',
  'https://www.amazon.com/Graco-4Ever-Convertible-Seat-Azalea/dp/B00Y2869VK',
  'https://www.amazon.com/Baby-Products-Graco/s?rh=n%3A165796011%2Cp_4%3AGraco',
  // Baby monitors
  'https://www.nanit.com/products/smart-baby-monitor',
  'https://www.nanit.com/',
  'https://www.nanit.com/pages/registry',
  'https://www.nanit.com/pages/registry-target',
  'https://www.nanit.com/pages/authorized-retailers',
  'https://www.babylist.com/hello-baby/nanit-baby-monitor',
  'https://www.target.com/c/baby-monitors-health-safety/nanit/-/N-5xth3Zyf0z8',
  // Background
  'https://en.wikipedia.org/wiki/Nanit',
  'https://www.babymed.com/pregnancy-due-date-conception-calendar-and-calculator-week-by-week',
  'https://www.nyp.org/womens/pregnancy-and-birth/timeline',
  'https://slickdeals.net/f/13789679-uppababy-2018-2019-vista-stroller-720-cruz-stroller-440-20-off-additional-15-with-prime-with-registry-coupon-amazon-com',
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
applyUrlOverrides('expecting-parent-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'expecting-parent-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/expecting-parent-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
