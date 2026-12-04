// Standalone, manual-only script for one persona (can't poop). No idle
// trigger, no scheduling, no other personas — just open the profile,
// browse the list below, close.
//
// Run with: node engine/cant-poop-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'cant-poop');

// This persona's own device fingerprint — a current-generation Android
// phone, distinct from every other persona's so the seven don't all look
// like the same physical device to a fingerprinting script. Must stay
// Chrome-based (never an iPhone/Safari descriptor): this always launches
// real Chrome, so a Safari-flavored user agent out of a Chromium engine
// would be a mismatch a sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Galaxy S24'], platform: 'Linux armv8l' };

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
  'https://www.mayoclinic.org/diseases-conditions/constipation/symptoms-causes/syc-20354253',
  'https://mcpress.mayoclinic.org/healthygut/understanding-constipation-why-it-happens-and-how-to-treat-it/',
  'https://www.mayoclinic.org/healthy-lifestyle/nutrition-and-healthy-eating/in-depth/fiber/art-20043983',
  'https://my.clevelandclinic.org/health/diseases/4059-constipation',
  'https://www.healthline.com/health/constipation',
  'https://www.webmd.com/digestive-disorders/constipation-remedies',
  'https://www.webmd.com/digestive-disorders/water-a-fluid-way-to-manage-constipation',
  'https://www.webmd.com/ibs/features/chronic-constipation-tips',
  'https://www.niddk.nih.gov/health-information/digestive-diseases/constipation/definition-facts',
  'https://www.niddk.nih.gov/health-information/digestive-diseases/constipation/symptoms-causes',
  'https://www.niddk.nih.gov/health-information/digestive-diseases/constipation/treatment',
  'https://medlineplus.gov/ency/patientinstructions/000120.htm',
  'https://www.buzzrx.com/blog/benefiber-benefits-side-effects-and-interactions',
  'https://www.consumerreports.org/home-garden/bathroom/squatty-potty-review-a2214126410/',
  'https://en.wikipedia.org/wiki/Constipation',
  // Product pages
  'https://www.walgreens.com/store/c/miralax-laxative-powder-unflavored/ID=prod6387844-product',
  'https://www.walgreens.com/store/c/dulcolax-stimulant-laxative-tablets-for-constipation-relief/ID=prod5782-product',
  'https://www.walgreens.com/store/c/dulcolax-stool-softener-laxative-liquid-gel-capsules/ID=prod387577-product',
  'https://www.walmart.com/ip/460083169',
  'https://www.amazon.com/Metamucil-Probiotics-Supplement-Plant-Based-Strawberry/dp/B0CQF4PBGC',
  'https://www.metamucil.com/en-us/products/gummies/fiber-probiotics-gummies',
  'https://www.amazon.com/Benefiber-Supplement-Powder-Digestive-Health/dp/B015VBRIXE',
  'https://www.walmart.com/ip/Benefiber-Original-Fiber-Supplement-Powder-Taste-Free-8-7-oz-2-pack/125864493',
  'https://www.amazon.com/Align-Probiotic-Supplement-Packaging-Vary/dp/B01AGHKUQK',
  'https://www.amazon.com/Align-Probiotic-Probiotics-Occasional-Recommended/dp/B0DQM28HFC',
  'https://www.amazon.com/Squatty-Potty-Original-Bathroom-Toilet/dp/B007BISCT0',
  'https://www.amazon.com/Squatty-Potty-Adjustable-2-0-White/dp/B06Y2JMP7B',
  'https://www.walgreens.com/store/c/productlist/miralax-laxatives/N=361501-306140',
  'https://www.walgreens.com/store/c/productlist/calmol-laxatives/N=361501-217-364201',
  'https://www.amazon.com/stores/Metamucil/page/7C94ABD3-05C6-43AE-80A2-C16965349EF3',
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
applyUrlOverrides('cant-poop-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'cant-poop-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/cant-poop-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
