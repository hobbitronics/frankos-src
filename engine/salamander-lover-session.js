// Standalone, manual-only script for one persona (the salamander lover). No
// idle trigger, no scheduling, no other personas — just open the
// profile, browse the list below, close.
//
// Run with: node engine/salamander-lover-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'salamander-lover');

// This persona's own device fingerprint — a different Android phone
// than any other persona, so they don't all look like the same physical
// device to a fingerprinting script. Must stay Chrome-based (never an
// iPhone/iPad/Safari descriptor, or an old-Android descriptor whose user
// agent predates Chrome entirely): this always launches real Chrome, so
// a non-Chrome user agent out of a Chromium engine would be a mismatch a
// sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Galaxy Z Flip 7'], platform: 'Linux armv8l' };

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

// Real target URLs -- this persona's actual site list, built around the
// Cheat Mountain salamander (found only in West Virginia's high
// red-spruce forest). Live now: ACTIVE_URLS (below) points here.
// Gathered from search results and checked against every other
// persona's list and the harness's measurement basket, but not yet
// load-tested -- run `npm run persona-smoke-test` to confirm each one
// opens.
const REAL_URLS = [
  // Articles
  'https://www.fws.gov/species/cheat-mountain-salamander-plethodon-nettingi',
  'https://en.wikipedia.org/wiki/Cheat_Mountain_salamander',
  'https://nwf.org/Educational-Resources/Wildlife-Guide/Amphibians/Cheat-Mountain-Salamander',
  'https://animaldiversity.org/accounts/Plethodon_nettingi',
  'https://research.fs.usda.gov/treesearch/36355',
  'https://research.fs.usda.gov/treesearch/69427',
  'https://fs.usda.gov/r09/monongahela/newsroom/stories/mower-tract-restoration-project',
  'https://www.wri.org/insights/once-degraded-west-virginias-monongahela-national-forest-restored-glory',
  'https://www.usgs.gov/programs/climate-adaptation-science-centers/news/project-spotlight-trees-act-their-size-not-their',
  'https://bioone.org/journals/journal-of-herpetology/volume-48/issue-3/13-002/Decline-of-the-Cheat-Mountain-Salamander-over-a-32-Year/10.1670/13-002.full',
  'https://www.encyclopedia.com/environment/science-magazines/cheat-mountain-salamander',
  'https://www.earth.com/endangered-species/plethodon-nettingi',
  'https://www.fws.gov/locations/canaan-valley-national-wildlife-refuge/our-work',
  'https://nationalzoo.si.edu/node/16905',
  'https://beardsleyzoo.org/about-us/blog/stories-from-the-field-salamander-surveys-in-southeast-ohio/',
  'https://endeavors.unc.edu/?p=4652',
  'https://highlandsbiological.org/?p=31779',
  'https://www.oriannesociety.org/?p=32545',
  // Product / tool pages
  'https://mitpressbookstore.mit.edu/book/9780820354583',
  'https://www.thriftbooks.com/w/a-field-guide-to-reptiles--amphibians-of-eastern--central-north-america-peterson-field-guide-series_joseph-t-collins/283184',
  'https://bookoutlet.com/book/field-guide-to-reptiles-and-amphibians-of-eastern-and-central-north-america-peterson-4th-edition/powell-robert/9780544129979B',
  'https://hamiltonbook.com/peterson-field-guide-to-reptiles-and-amphibians-of-eastern-and-central-north-america-fourth-edition-paperbound',
  'https://www.betterworldbooks.com/product/detail/-0395583896',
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
applyUrlOverrides('salamander-lover-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'salamander-lover-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/salamander-lover-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
