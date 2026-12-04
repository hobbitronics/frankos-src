// Standalone, manual-only script for one persona (the North Oaks
// resident). No idle trigger, no scheduling, no other personas — just
// open the profile, browse the list below, close.
//
// Run with: node engine/north-oaks-session.js

const { devices } = require('playwright');
const { userDataDirPath } = require('../lib/app-paths');
const { runPersonaSession } = require('../lib/persona-runtime');
const { applyUrlOverrides } = require('../lib/persona-url-overrides');

const PROFILE_DIR = userDataDirPath('profiles', 'north-oaks');

// This persona's own device fingerprint — a Windows desktop with a
// larger external monitor, distinct from every other persona's so they
// don't all look like the same physical device to a fingerprinting
// script. Same real-Chrome-on-Windows user agent as Rancher and Yacht
// Bro's desktops (that's genuinely what real Chrome on Windows reports),
// just a bigger, non-Retina resolution than either of theirs.
const DEVICE = { playwright: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } }, platform: 'Win32' };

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
  // City government
  'https://www.northoaksmn.gov/',
  'https://www.northoaksmn.gov/296/About-North-Oaks',
  'https://www.northoaksmn.gov/166/City-Offices',
  'https://www.northoaksmn.gov/164/How-Do-I',
  'https://www.northoaksmn.gov/172/City-Development',
  'https://www.northoaksmn.gov/residents/pages/helpful-links',
  'https://www.northoaksmn.gov/home/news/welcome-our-new-website',
  'https://www.northoaksmn.gov/294/North-Oaks-Home-Owners-Association',
  'https://www.facebook.com/cityofnorthoaks/',
  // Home Owners' Association (NOHOA)
  'https://www.nohoa.org/home/',
  'https://www.nohoa.org/about/',
  'https://www.nohoa.org/nohoa-public-files/',
  'https://www.nohoa.org/login/',
  'https://www.mystatemls.com/communities/mn/north-oaks/north-oaks-home-owners-associationinc/108590/',
  // Private schools nearby
  'https://stodiliaschool.org',
  'https://www.hill-murray.org',
  'https://www.concordiaacademy.com',
  'https://www.totinograce.org',
  'https://www.moundsparkacademy.org',
  'https://www.niche.com/k12/search/best-private-schools/t/north-oaks-ramsey-mn/',
  // North Oaks Golf Club
  'https://northoaksgolfclub.com/',
  'https://northoaksgolfclub.com/about-us',
  'https://members.northoaksgolfclub.com/',
  'https://www.facebook.com/northoaksgolfclub/',
  'https://course.bluegolf.com/bluegolf/course/course/northoaksgc/news.htm',
  'https://directory.pga.org/facility/detail/132623868',
  // Background & civic
  'https://en.wikipedia.org/wiki/North_Oaks,_Minnesota',
  'https://en.wikipedia.org/wiki/North_Oaks_Golf_Club',
  'https://www.doylerealestateteam.com/communities/north-oaks/',
  'https://www.ramseycounty.us',
  'https://www.sos.state.mn.us/elections-voting/',
  'https://nextdoor.com',
  'https://www.startribune.com',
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
applyUrlOverrides('north-oaks-session.js', REAL_URLS);

const ACTIVE_URLS = REAL_URLS;

async function runSession() {
  return runPersonaSession(PROFILE_DIR, ACTIVE_URLS, DEVICE, 'north-oaks-session.js');
}

module.exports = { runSession, PROFILE_DIR, DEV_URLS, REAL_URLS, ACTIVE_URLS, DEVICE };

// Only run immediately when launched directly (`node engine/north-oaks-session.js`),
// not when main.js requires this file to call runSession() itself.
if (require.main === module) {
  runSession();
}
