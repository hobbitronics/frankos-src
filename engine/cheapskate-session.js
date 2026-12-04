// Standalone, manual-only script for one persona (the cheapskate). No
// idle trigger, no scheduling, no other personas — just open the
// profile, browse the list below, close.
//
// Run with: node engine/cheapskate-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'cheapskate');

// This persona's own device fingerprint — an older, budget Android
// phone, distinct from every other persona's so the six don't all look
// like the same physical device to a fingerprinting script. Must stay
// Chrome-based (never an iPhone/Safari descriptor): this always launches
// real Chrome, so a Safari-flavored user agent out of a Chromium engine
// would be a mismatch a sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Moto G4'], platform: 'Linux armv8l' };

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
  'https://slickdeals.net/deals/',
  'https://www.retailmenot.com/',
  'https://www.woot.com/',
  'https://www.dealnews.com/',
  'https://www.rakuten.com/',
  'https://www.ebay.com/sch/i.html?_nkw=clearance&_sop=15',
  'https://www.amazon.com/deals',
  'https://www.dollartree.com/',
  'https://www.freecycle.org/',
  'https://www.ollies.us/',
  'https://www.overstock.com/',
  'https://camelcamelcamel.com/',
  'https://www.joinhoney.com/',
  'https://www.thredup.com/',
  'https://poshmark.com/',
  // Frugal-living blogs & FI community
  'https://www.mrmoneymustache.com/2012/03/07/frugality-the-new-fanciness/',
  'https://www.mrmoneymustache.com/2012/10/24/frugal-vs-cheap/',
  'https://www.mrmoneymustache.com/2014/11/23/not-extreme-frugality/',
  'https://www.mrmoneymustache.com/2024/07/23/656000-of-frugal-things-i-still-love-doing/',
  'https://www.mrmoneymustache.com/',
  'https://www.frugalwoods.com/2018/03/06/my-book-meet-the-frugalwoods-achieving-financial-independence-through-simple-living-publishes-today/',
  'https://choosefi.com/podcast-episode/012-living-frugal',
  'https://choosefi.com/podcast-episode/065-meet-the-frugalwoods-simple-living',
  'https://choosefi.com/blog',
  'https://en.wikipedia.org/wiki/Mr._Money_Mustache',
  // Coupons & deal aggregation
  'https://thekrazycouponlady.com',
  'https://slickdeals.net',
  'https://www.offermate.us/',
  'https://www.theweeklyad.com/',
  'https://www.weeklyadlist.com/',
  // Discount grocery & retail
  'https://www.aldi.us/en/weekly-specials/our-weekly-ads/',
  'https://www.aldi.us/store/aldi/pages/upcoming-aldi-finds',
  'https://www.dollargeneral.com/deals/weekly-ads',
  'https://www.ladysavings.com/groceryoutlet-weekly-ad/',
  'https://www.costco.com',
  // Thrift & secondhand
  'https://shopgoodwill.com/',
  'https://apps.apple.com/us/app/shopgoodwill/id1590146817',
  'https://www.mercari.com',
  // Budgeting tools
  'https://www.ynab.com',
  'https://en.wikipedia.org/wiki/YNAB',
  'https://www.amazon.com/Meet-Frugalwoods-Achieving-Financial-Independence/dp/0062668137',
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
applyUrlOverrides('cheapskate-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'cheapskate-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/cheapskate-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
