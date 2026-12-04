// Shared by harness/capture.js and lib/persona-runtime.js so both can spot
// which known trackers showed up on a page, without either directory
// importing the other's code (see CLAUDE.md: harness is never imported by
// the engine). tracker-domains.json here is a duplicate of harness's own
// copy -- static reference data, not harness code, so keeping a second
// copy in lib/ doesn't cross that line.
const TRACKER_DOMAINS = require('./tracker-domains.json');

// Matches a requested hostname against the tracker list by exact match or
// subdomain (e.g. "px.ads.linkedin.com" requesting from "ads.linkedin.com"
// still matches the "ads.linkedin.com" entry).
function classifyTrackers(hosts) {
  const matched = new Map();
  for (const host of hosts) {
    for (const [domain, info] of Object.entries(TRACKER_DOMAINS)) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        matched.set(domain, { domain, company: info.company, category: info.category });
        break;
      }
    }
  }
  return [...matched.values()];
}

// Watches every request a page makes while `fn` runs -- this only listens,
// it never blocks or changes a request -- then classifies whichever
// hostnames it saw against the known tracker list. Returns whatever `fn`
// resolved to, alongside the trackers observed while it ran.
async function detectTrackers(page, fn) {
  const requestedHosts = new Set();
  const onRequest = (request) => {
    try {
      requestedHosts.add(new URL(request.url()).hostname);
    } catch (err) {
      // Not a URL we can parse (e.g. a data: URL) — nothing to record.
    }
  };
  page.on('request', onRequest);
  try {
    const value = await fn();
    return { value, trackers: classifyTrackers([...requestedHosts]) };
  } finally {
    page.off('request', onRequest);
  }
}

module.exports = { classifyTrackers, detectTrackers };
