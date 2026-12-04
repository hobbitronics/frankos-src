// Standalone, manual-only script for one persona (the strict carnivore).
// No idle trigger, no scheduling, no other personas — just open the
// profile, browse the list below, close.
//
// Run with: node engine/carnivore-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'carnivore');

// This persona's own device fingerprint — a different Android phone
// than any other persona, so they don't all look like the same physical
// device to a fingerprinting script. Must stay Chrome-based (never an
// iPhone/Safari descriptor, or an old-Android descriptor whose user
// agent predates Chrome entirely, like the Galaxy Note 3): this always
// launches real Chrome, so a non-Chrome user agent out of a Chromium
// engine would be a mismatch a sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Pixel 6 Pro'], platform: 'Linux armv8l' };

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
  'https://health.usnews.com/wellness/food/articles/carnivore-diet-reviews-everything-you-need-to-know',
  'https://honehealth.com/edge/paul-saladino-quit-carnivore-diet/',
  'https://optimisingnutrition.com/dr-paul-saladino/',
  'https://wellnesspulse.com/nutrition/heart-and-soil-supplements-review/',
  'https://heartandsoil.co/blog/category/carnivore-diet/',
  // Product pages
  'https://shop.heartandsoil.co/products/beef-organs',
  'https://www.amazon.com/Heart-Soil-Finished-Regenerative-Supplement/dp/B08B3GXD7G',
  'https://ancestralsupplements.com/products/grass-fed-beef-organs-liver-heart-kidney-pancreas-spleen-1',
  'https://snakeriverfarms.com/products/ribeye-steak-drr-ribeye-stk',
  'https://snakeriverfarms.com/collections/new-products',
  'https://shop.butcherbox.com/market/products/ribeyes',
  'https://www.butcherbox.com/',
  'https://www.butcherbox.com/collections/product-list',
  'https://repprovisions.com/products/rep-the-butchers-box',
  'https://www.amazon.com/stores/HeartSoil/page/924D0602-2566-4E27-87A0-52FE387419A0',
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
applyUrlOverrides('carnivore-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'carnivore-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/carnivore-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
