// Records which known trackers (see lib/page-trackers.js) showed up on
// each URL a persona actually visited. Pure observation -- this file
// doesn't change which pages get visited, in what order, or how often.
// It just builds up a record for later work to use: comparing this
// against what the harness's own measurements say is actually watching
// this household, so persona/page selection can eventually lean toward
// the pages that matter more, instead of picking every page with equal
// odds regardless of what shows up on it.
//
// Same load/save-a-JSON-file pattern as persona-url-health.js and
// persona-removed-tracker.js.

const fs = require('fs');
const { userDataPath } = require('./app-paths');

const OBSERVATIONS_FILE = userDataPath('engine', 'persona-tracker-observations.json');

function loadTrackerObservations() {
  try {
    return JSON.parse(fs.readFileSync(OBSERVATIONS_FILE, 'utf8'));
  } catch (err) {
    return {};
  }
}

function saveTrackerObservations(observations) {
  fs.writeFileSync(OBSERVATIONS_FILE, JSON.stringify(observations, null, 2));
}

// trackers is the array classifyTrackers() returns -- only the domain
// names are kept here, since each one's company/category is already
// available from tracker-domains.json and would only go stale sitting
// duplicated in this file too.
function recordTrackersObserved(file, url, trackers) {
  const observations = loadTrackerObservations();
  const fileObservations = observations[file] || {};
  fileObservations[url] = trackers.map((tracker) => tracker.domain);
  observations[file] = fileObservations;
  saveTrackerObservations(observations);
}

module.exports = { loadTrackerObservations, recordTrackersObserved };
