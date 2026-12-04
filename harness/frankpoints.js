// FrankPoints is the one combined number for "how much chaos have you
// caused data brokers" -- it adds up things the harness and the persona
// runner both already track separately: sites scanned, surveillance-
// pricing domains caught, third-party trackers seen, and persona pages
// visited (run individually or via The Confuser). A surveillance-pricing
// catch is direct evidence of being personally targeted, so it counts
// for far more than an ordinary scanned site; a tracker sighting is
// common (dozens per run), so it counts for very little each. A persona
// page visit counts the same as a scanned site -- both are one real
// piece of noise/measurement, just for the two different halves of what
// this app does.

const { loadBaselineStats } = require('./baseline-stats');
const { loadSurveillanceStats } = require('./surveillance-stats');
const { loadTrackerStats } = require('./tracker-stats');
const { loadPersonaStats } = require('../lib/persona-stats');
const { loadFrankSubmitStats } = require('./frank-submit-stats');

const POINTS_PER_SITE_SCANNED = 10;
const POINTS_PER_SURVEILLANCE_ALERT = 100;
const POINTS_PER_TRACKER_SEEN = 2;
const POINTS_PER_PERSONA_PAGE_VISITED = 10;
// Awarded once per domain the first time it's actually sent to Frank --
// see frank-submit-stats.js for how repeat sends of the same domain are
// kept from earning this twice.
const POINTS_PER_FRANK_SUBMISSION = 50;

// Domains here get the normal per-alert points but not the "unexpected"
// bonus below -- for cases already known to run dynamic-pricing scripts
// going in, where a catch just confirms what was expected rather than
// being a surprise. Empty for now: JetBlue, Cult Beauty, and Electrolux
// used to be listed here, but every AI pricer caught earns full points.
const SURVEILLANCE_BONUS_EXEMPT_DOMAINS = [];
const POINTS_BONUS_UNEXPECTED_SURVEILLANCE = 150;

function isExpectedSurveillanceDomain(domain) {
  return SURVEILLANCE_BONUS_EXEMPT_DOMAINS.some((expected) => domain === expected || domain.endsWith(`.${expected}`));
}

function computeFrankPoints() {
  const baseline = loadBaselineStats();
  const surveillance = loadSurveillanceStats();
  const trackers = loadTrackerStats();
  const persona = loadPersonaStats();
  const frankSubmit = loadFrankSubmitStats();

  const unexpectedSurveillanceCount = surveillance.flaggedDomains.filter(
    (domain) => !isExpectedSurveillanceDomain(domain)
  ).length;

  const fromScans = baseline.sitesScannedAllTime * POINTS_PER_SITE_SCANNED;
  const fromSurveillance =
    surveillance.flaggedDomains.length * POINTS_PER_SURVEILLANCE_ALERT +
    unexpectedSurveillanceCount * POINTS_BONUS_UNEXPECTED_SURVEILLANCE;
  const fromTrackers = trackers.trackersSeenAllTime * POINTS_PER_TRACKER_SEEN;
  const fromPersonaPages = persona.pagesVisitedAllTime * POINTS_PER_PERSONA_PAGE_VISITED;
  const fromFrankSubmissions = frankSubmit.sentDomains.length * POINTS_PER_FRANK_SUBMISSION;

  return {
    total: fromScans + fromSurveillance + fromTrackers + fromPersonaPages + fromFrankSubmissions,
    fromScans,
    fromSurveillance,
    fromTrackers,
    fromPersonaPages,
    fromFrankSubmissions,
  };
}

// Which persona unlocks at which FrankPoints milestone, in the order the
// operator earns them: Cheapskate first, then North Oaks Resident (with
// Bat Fan and Salamander Lover, added later and placed early on purpose
// so new operators see them quickly), then the rest three at a time.
// Used to unlock in two big waves (5, then 13 at once) -- split into
// steady groups of 3 instead so it isn't one
// giant clump landing all at once. The Confuser (CONFUSER_UNLOCK_POINTS,
// below) no longer has to land after every one of these -- it unlocks at
// 10,000, which falls between the 8,000 and 10,500 tiers, so the last
// two persona groups actually finish unlocking after Confuser does.
const PERSONA_UNLOCK_TIERS = [
  { points: 1500, personas: ['Cheapskate'] },
  { points: 3000, personas: ['North Oaks Resident', 'Bat Fan', 'Salamander Lover'] },
  { points: 4500, personas: ['Rancher', 'Comedian', 'Yacht Bro'] },
  { points: 6000, personas: ['Jetsetter', 'Train Enthusiast', "Can't Poop"] },
  { points: 7500, personas: ["Can't Not Poop", 'Bodybuilder', 'Endurance Athlete'] },
  { points: 8000, personas: ['Tech Maximalist', 'Luddite', 'Strict Carnivore'] },
  { points: 10500, personas: ['Strict Vegan', 'Loud Car Guy', 'Birdwatcher'] },
  { points: 12000, personas: ['New To Welding', 'Early Retiree', 'Expecting Parent'] },
];
const CONFUSER_UNLOCK_POINTS = 10000;

// One combined snapshot the UI needs: the current point total, per-persona
// unlock state, and whether The Confuser is unlocked yet.
function getUnlockStatus() {
  const { total } = computeFrankPoints();

  const personas = {};
  for (const tier of PERSONA_UNLOCK_TIERS) {
    for (const name of tier.personas) {
      personas[name] = { unlocked: total >= tier.points, pointsNeeded: tier.points };
    }
  }

  return {
    totalPoints: total,
    personas,
    confuserUnlocked: total >= CONFUSER_UNLOCK_POINTS,
    confuserPointsNeeded: CONFUSER_UNLOCK_POINTS,
  };
}

module.exports = {
  computeFrankPoints,
  getUnlockStatus,
  POINTS_PER_SITE_SCANNED,
  POINTS_PER_SURVEILLANCE_ALERT,
  POINTS_PER_TRACKER_SEEN,
  POINTS_PER_PERSONA_PAGE_VISITED,
  POINTS_PER_FRANK_SUBMISSION,
  POINTS_BONUS_UNEXPECTED_SURVEILLANCE,
  SURVEILLANCE_BONUS_EXEMPT_DOMAINS,
  PERSONA_UNLOCK_TIERS,
  CONFUSER_UNLOCK_POINTS,
};
