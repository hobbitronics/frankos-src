// Standalone, manual-only script for one persona (can't NOT poop). No
// idle trigger, no scheduling, no other personas — just open the
// profile, browse the list below, close.
//
// Run with: node engine/cant-not-poop-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'cant-not-poop');

// This persona's own device fingerprint — a different Android phone
// than any other persona, so the eight don't all look like the same
// physical device to a fingerprinting script. Must stay Chrome-based
// (never an iPhone/Safari descriptor): this always launches real Chrome,
// so a Safari-flavored user agent out of a Chromium engine would be a
// mismatch a sophisticated fingerprint could catch.
const DEVICE = { playwright: devices['Pixel 7'], platform: 'Linux armv8l' };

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
  'https://www.mayoclinic.org/diseases-conditions/diarrhea/symptoms-causes/syc-20352241',
  'https://www.mayoclinic.org/diseases-conditions/travelers-diarrhea/symptoms-causes/syc-20352182',
  'https://www.mayoclinic.org/diseases-conditions/travelers-diarrhea/diagnosis-treatment/drc-20352188',
  'https://www.mayoclinic.org/diseases-conditions/antibiotic-associated-diarrhea/symptoms-causes/syc-20352231',
  'https://newsnetwork.mayoclinic.org/discussion/mayo-clinic-q-and-a-could-this-be-the-cause-of-your-persistent-diarrhea/',
  'https://www.niddk.nih.gov/health-information/digestive-diseases/diarrhea/symptoms-causes',
  'https://www.webmd.com/digestive-disorders/travelers-diarrhea',
  'https://en.wikipedia.org/wiki/Travelers%27_diarrhea',
  'https://www.cdc.gov/cyclosporiasis/about/index.html',
  'https://www.cdc.gov/cyclosporiasis/hcp/clinical-overview/',
  'https://www.cdc.gov/cyclosporiasis/outbreaks/index.html',
  'https://www.cdc.gov/cyclosporiasis/cases/index.html',
  'https://www.cdc.gov/han/php/notices/han00531.html',
  'https://www.ama-assn.org/public-health/infectious-diseases/cyclospora',
  'https://www.health.ny.gov/diseases/communicable/cyclosporiasis/fact_sheet.htm',
  // Product pages
  'https://www.amazon.com/Imodium-Diarrhea-Loperamide-Hydrochloride-Anti-Diarrheal/dp/B01ASIAW4W',
  'https://www.amazon.com/Imodium-Anti-Diarrheal-Medicine-Loperamide-Hydrochloride/dp/B01M18I3IN',
  'https://www.amazon.com/clp/B01EMZ4HES',
  'https://www.walgreens.com/store/c/pepto-bismol-caplets-for-nausea,-heartburn,-indigestion,-upset-stomach,-and-diarrhea/ID=prod2670-product',
  'https://www.walgreens.com/store/c/pepto-bismol-liquid,-fast-5-symptom-stomach-relief-original/ID=prod2665-product',
  'https://www.walgreens.com/store/c/pepto-bismol-max-5-symptom-medicine-original/ID=prod2661-product',
  'https://www.amazon.com/Kaopectate-Strawberry-Soft-Chews-Count/dp/B0911TNTB6',
  'https://www.amazon.com/Kaopectate-Multi-Symptom-Diarrhea-Stomach-Vanilla/dp/B000GCEDD2',
  'https://www.amazon.com/Kaopectate-Multi-Symptom-Anti-Diarrheal-Stomach-Reliever/dp/B00K6E6BMG',
  'https://www.amazon.com/Kaopectate-Multi-Symptom-Diarrhea-Stomach-Peppermint/dp/B0031C8QPA',
  'https://www.amazon.com/clp/B08YBB29SM',
  'https://www.walgreens.com/store/c/diarrhea-relief/ID=361505-tier3',
  'https://www.walgreens.com/store/c/productlist/imodium-digestive-health-and-nausea/N=360543-307922',
  'https://www.amazon.com/stores/IMODIUM%C2%AE/page/5A493C16-E152-466F-8A39-4524899D2DB7',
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
applyUrlOverrides('cant-not-poop-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'cant-not-poop-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/cant-not-poop-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
