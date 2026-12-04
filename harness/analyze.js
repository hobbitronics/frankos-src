// Reads every capture already saved in /baseline and looks for price
// trends over time — the same product, across multiple runs. Never opens
// a browser or touches a live page; this only reads files capture.js
// already wrote.

const fs = require('fs');
const path = require('path');
const { userDataDirPath, userDataPath } = require('../lib/app-paths');

const BASELINE_DIR = userDataDirPath('baseline');

// Where analyzeTrackers() saves its realOnlyTrackers finding -- the
// trackers that only ever showed up on the real, logged-in profile, never
// the fresh throwaway one -- every time it runs (i.e. every time the
// operator opens the Trackers tab). Same user-data directory as the
// harness's other saved-stats files. Not read by anything in this file;
// it's here so the engine side can read which domains are actually
// watching this household without importing harness code (see
// CLAUDE.md: harness is never imported by the engine) -- a later feature
// reads this file through plain fs, same as this file only ever writes
// it.
const PRIORITY_TRACKERS_FILE = userDataPath('harness', 'priority-trackers.json');

// A gap below this (in dollars) is treated as noise -- rounding, a
// slightly different search result rotating in, that sort of thing --
// and left out of the highlights list rather than clutter it with
// differences too small to mean anything.
const SIGNIFICANT_GAP_USD = 1;

// How much history a persistence claim needs before it means anything,
// and how consistently the gap has to land on the same side to call it a
// pattern rather than noise -- see gapPersistence() below.
const MIN_RUNS_FOR_PERSISTENCE = 2;
const PERSISTENCE_AGREEMENT_RATIO = 0.6;

// Strips everything but digits and the decimal point rather than
// re-matching PRICE_PATTERN -- these strings are already capture.js's own
// vetted price format (no thousands comma on anything it formats itself),
// and PRICE_PATTERN only allows up to 3 digits before a comma. Re-applying
// it here silently truncated any $1,000+ price with no comma ("$1179.00"
// matched as just "$117"), undercounting real-vs-fresh gaps on exactly
// the pages this trend page exists to flag. See the matching fix and
// comment on capture.js's own parsedPrices().
function parsePrice(text) {
  const stripped = String(text).replace(/[^0-9.]/g, '');
  if (!stripped) return null;
  const numeric = Number(stripped);
  return Number.isFinite(numeric) ? numeric : null;
}

function parsedPrices(pricesFound) {
  if (!Array.isArray(pricesFound)) return [];
  return pricesFound.map(parsePrice).filter((value) => value !== null);
}

// The cheapest of the (up to 5) prices capture.js found on one page read,
// used as that reading's one representative price.
function cheapestPrice(pricesFound) {
  const values = parsedPrices(pricesFound);
  return values.length > 0 ? Math.min(...values) : null;
}

// The priciest of the same set. On a single-product page this is usually
// the same number as cheapestPrice. On a search-results page (Kayak,
// Orbitz, Google Flights) it isn't, and a real-vs-fresh gap can show up
// here even when the cheapest option matches on both sides — a
// dynamic-pricing scheme that only inflates the higher-end options,
// still shown as "steady" if only the cheapest price were compared.
function priciestPrice(pricesFound) {
  const values = parsedPrices(pricesFound);
  return values.length > 0 ? Math.max(...values) : null;
}

function loadRuns() {
  if (!fs.existsSync(BASELINE_DIR)) return [];
  const files = fs.readdirSync(BASELINE_DIR).filter((file) => file.endsWith('.txt'));

  const runs = [];
  for (const file of files) {
    const outPath = path.join(BASELINE_DIR, file);
    try {
      const parsed = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      // outPath rides along with the parsed run so callers can link back
      // to the actual saved file, not just describe what's in it.
      if (parsed.timestamp && Array.isArray(parsed.products)) runs.push({ ...parsed, outPath });
    } catch (err) {
      // Not a run file this can make sense of — skip it rather than
      // failing the whole analysis over one bad file.
    }
  }
  runs.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  return runs;
}

function describeTrend(first, last) {
  if (first === null || last === null) return 'not enough data';
  const diff = last - first;
  if (Math.abs(diff) < 0.01) return 'steady';
  return diff > 0 ? 'up' : 'down';
}

// Tells a one-off blip apart from a repeating pattern: looks at a
// product's whole history for one kind of gap ("gap" for the cheapest
// option found, "highestGap" for the priciest) and checks whether it
// keeps landing on the same side (real higher, or fresh higher) run
// after run, rather than just being different today. Needs at least
// MIN_RUNS_FOR_PERSISTENCE runs with a significant gap, and
// PERSISTENCE_AGREEMENT_RATIO of every run with data agreeing on the
// direction, before calling it persistent -- a single lucky/unlucky
// search result shouldn't read as a pattern.
function gapPersistence(history, gapField) {
  const withGap = history.filter((h) => h[gapField] !== null);
  if (withGap.length < MIN_RUNS_FOR_PERSISTENCE) {
    return { runsWithData: withGap.length, significantRuns: 0, persistent: false };
  }

  const significant = withGap.filter((h) => Math.abs(h[gapField]) >= SIGNIFICANT_GAP_USD);
  const realHigherCount = significant.filter((h) => h[gapField] > 0).length;
  const freshHigherCount = significant.length - realHigherCount;
  const majorityDirection = realHigherCount >= freshHigherCount ? 'real' : 'fresh';
  const majorityCount = Math.max(realHigherCount, freshHigherCount);
  const agreementRatio = majorityCount / withGap.length;

  return {
    runsWithData: withGap.length,
    significantRuns: significant.length,
    majorityDirection,
    majorityCount,
    persistent: significant.length >= MIN_RUNS_FOR_PERSISTENCE && agreementRatio >= PERSISTENCE_AGREEMENT_RATIO,
  };
}

// Groups every product reading across every run by its label. Labels stay
// stable across runs even for the rolling travel searches (only the dates
// in the URL change day to day, not the label), so this is the key that
// actually lines up "the same product" over time.
function analyzeBaseline() {
  const runs = loadRuns();
  const byLabel = new Map();

  for (const run of runs) {
    for (const product of run.products) {
      if (!byLabel.has(product.label)) byLabel.set(product.label, []);

      const realPrice = product.real && !product.real.error ? cheapestPrice(product.real.pricesFound) : null;
      const freshPrice = product.fresh && !product.fresh.error ? cheapestPrice(product.fresh.pricesFound) : null;
      const realHighest = product.real && !product.real.error ? priciestPrice(product.real.pricesFound) : null;
      const freshHighest = product.fresh && !product.fresh.error ? priciestPrice(product.fresh.pricesFound) : null;

      byLabel.get(product.label).push({
        timestamp: run.timestamp,
        outPath: run.outPath,
        url: product.url,
        realPrice,
        freshPrice,
        // Real minus fresh: positive means the real, logged-in profile
        // was shown a higher price than the anonymous one.
        gap: realPrice !== null && freshPrice !== null ? realPrice - freshPrice : null,
        // Same comparison, but for the priciest option found rather than
        // the cheapest — catches a real-vs-fresh split on search-results
        // pages even when both sides' cheapest option happens to match.
        highestGap: realHighest !== null && freshHighest !== null ? realHighest - freshHighest : null,
      });
    }
  }

  const products = [...byLabel.entries()].map(([label, history]) => {
    const withReal = history.filter((h) => h.realPrice !== null);
    const withFresh = history.filter((h) => h.freshPrice !== null);
    const withGap = history.filter((h) => h.gap !== null);

    return {
      label,
      runCount: history.length,
      latest: history[history.length - 1],
      realTrend: withReal.length >= 2 ? describeTrend(withReal[0].realPrice, withReal[withReal.length - 1].realPrice) : 'not enough data',
      freshTrend: withFresh.length >= 2 ? describeTrend(withFresh[0].freshPrice, withFresh[withFresh.length - 1].freshPrice) : 'not enough data',
      gapTrend: withGap.length >= 2 ? describeTrend(withGap[0].gap, withGap[withGap.length - 1].gap) : 'not enough data',
      history,
    };
  });

  // The actual point of running real vs. fresh side by side: which
  // products showed a real difference in the most recent run, and how
  // big — plus, now that there's more than one run to look back on,
  // whether that difference is a repeating pattern or just today's
  // reading. Sorted with persistent findings first (a small but
  // consistent gap says more than a single large one-off), then by
  // size within each group, so the signal that matters most is right at
  // the top instead of buried in a scroll through every product.
  const highlights = products
    .map(({ label, latest, history }) => ({
      label,
      cheapestGap: latest.gap,
      highestGap: latest.highestGap,
      cheapestGapPersistence: gapPersistence(history, 'gap'),
      highestGapPersistence: gapPersistence(history, 'highestGap'),
      // The run this gap was actually read from -- lets the UI link
      // straight to that saved report instead of just describing a number.
      outPath: latest.outPath,
    }))
    .filter(
      ({ cheapestGap, highestGap }) =>
        (cheapestGap !== null && Math.abs(cheapestGap) >= SIGNIFICANT_GAP_USD) ||
        (highestGap !== null && Math.abs(highestGap) >= SIGNIFICANT_GAP_USD)
    )
    .sort((a, b) => {
      const isPersistent = (h) => h.cheapestGapPersistence.persistent || h.highestGapPersistence.persistent;
      if (isPersistent(a) !== isPersistent(b)) return isPersistent(a) ? -1 : 1;
      const biggest = (h) => Math.max(Math.abs(h.cheapestGap || 0), Math.abs(h.highestGap || 0));
      return biggest(b) - biggest(a);
    });

  // Every saved run, most recent first, so the page can list them with a
  // link to open each one's actual saved file.
  const runList = [...runs]
    .reverse()
    .map((run) => ({ timestamp: run.timestamp, outPath: run.outPath, productCount: run.products.length }));

  return { runCount: runs.length, generatedAt: new Date().toISOString(), products, highlights, runs: runList };
}

// Plain-language explanation for each category tracker-domains.json uses
// — one per category rather than one per domain (66 domains, only 9
// categories between them), so the operator sees what a tracker actually
// does instead of just that it showed up.
const CATEGORY_DESCRIPTIONS = {
  Advertising: 'Serves or targets ads to you based on your browsing.',
  'Ad Exchange': 'Auctions off the ad space on the page in real time, often bidding based on data about you.',
  Analytics: 'Records how you use the site — pages viewed, clicks, time spent — for the site\'s own use.',
  'Data Broker': 'Collects and resells a profile about you that follows you across many unrelated sites.',
  'Tag Management': 'Loads the rest of a page\'s other trackers — a delivery system, not usually a tracker itself.',
  'Session Replay / Heatmaps': 'Records your mouse movement, clicks, and scrolling to play back or map how you used the page.',
  'Social Media': 'Ties your visit back to a social media account, for ad targeting or a "like"/"share" button.',
  'Marketing Automation': 'Feeds your activity into email or push-notification campaign tools tied to your identity.',
  'A/B Testing': 'Tracks which version of the page you were shown and how you responded, to test design or pricing changes.',
};

// Saves just the domain names of realOnlyTrackers -- the company/category/
// description on each is already in tracker-domains.json and would only
// go stale sitting duplicated in a second file. Not fatal if this can't be
// written (a read-only disk, a missing harness folder on a fresh clone):
// the operator's own Trackers tab doesn't depend on this file existing,
// only the not-yet-built persona-selection feature will.
function savePriorityTrackers(realOnlyTrackers) {
  try {
    fs.writeFileSync(
      PRIORITY_TRACKERS_FILE,
      JSON.stringify(
        { generatedAt: new Date().toISOString(), domains: realOnlyTrackers.map((tracker) => tracker.domain) },
        null,
        2
      )
    );
  } catch (err) {
    console.error('Could not save priority-trackers.json:', err.message);
  }
}

// Looks at every tracker recorded across every saved run (only present on
// runs captured with "Include third-party tracker labels" turned on — a
// product read from a run where that was off just has no trackers array,
// and is skipped here, not counted as zero).
function analyzeTrackers() {
  const runs = loadRuns();

  // domain -> { domain, company, category, realCount, freshCount } — counts
  // how many separate page reads that tracker showed up on, real vs fresh.
  const domainStats = new Map();
  const perRunAverage = [];

  for (const run of runs) {
    let realTrackerTotal = 0;
    let realPagesWithData = 0;

    for (const product of run.products) {
      const realTrackers = product.real && Array.isArray(product.real.trackers) ? product.real.trackers : null;
      const freshTrackers = product.fresh && Array.isArray(product.fresh.trackers) ? product.fresh.trackers : null;

      if (realTrackers) {
        realTrackerTotal += realTrackers.length;
        realPagesWithData += 1;
        for (const tracker of realTrackers) {
          const stat = domainStats.get(tracker.domain) || {
            domain: tracker.domain,
            company: tracker.company,
            category: tracker.category,
            realCount: 0,
            freshCount: 0,
          };
          stat.realCount += 1;
          domainStats.set(tracker.domain, stat);
        }
      }

      if (freshTrackers) {
        for (const tracker of freshTrackers) {
          const stat = domainStats.get(tracker.domain) || {
            domain: tracker.domain,
            company: tracker.company,
            category: tracker.category,
            realCount: 0,
            freshCount: 0,
          };
          stat.freshCount += 1;
          domainStats.set(tracker.domain, stat);
        }
      }
    }

    if (realPagesWithData > 0) {
      perRunAverage.push({ timestamp: run.timestamp, average: realTrackerTotal / realPagesWithData });
    }
  }

  const allTrackers = [...domainStats.values()];

  // The standout signal: trackers that only ever showed up while logged
  // into the real profile, never on the fresh throwaway one — a sign
  // they're recognizing the operator specifically, not just the page.
  const realOnlyTrackers = allTrackers
    .filter((tracker) => tracker.realCount > 0 && tracker.freshCount === 0)
    .sort((a, b) => b.realCount - a.realCount)
    .map((tracker) => ({ ...tracker, description: CATEGORY_DESCRIPTIONS[tracker.category] || null }));

  savePriorityTrackers(realOnlyTrackers);

  const categoryTotals = new Map();
  for (const tracker of allTrackers) {
    const entry = categoryTotals.get(tracker.category) || { category: tracker.category, realCount: 0, freshCount: 0 };
    entry.realCount += tracker.realCount;
    entry.freshCount += tracker.freshCount;
    categoryTotals.set(tracker.category, entry);
  }
  const categoryBreakdown = [...categoryTotals.values()]
    .sort((a, b) => b.realCount + b.freshCount - (a.realCount + a.freshCount))
    .map((entry) => ({ ...entry, description: CATEGORY_DESCRIPTIONS[entry.category] || null }));

  return {
    runCount: runs.length,
    generatedAt: new Date().toISOString(),
    uniqueTrackerCount: allTrackers.length,
    realOnlyTrackers,
    categoryBreakdown,
    latestAvgTrackersPerPage: perRunAverage.length > 0 ? perRunAverage[perRunAverage.length - 1].average : null,
    avgTrackersPerPageTrend:
      perRunAverage.length >= 2
        ? describeTrend(perRunAverage[0].average, perRunAverage[perRunAverage.length - 1].average)
        : 'not enough data',
  };
}

module.exports = { analyzeBaseline, analyzeTrackers };
