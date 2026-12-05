// Lets a persona occasionally grow its own URL list on its own, instead
// of staying fixed at whatever was hand-picked when it was created.
//
// Once per session (see lib/persona-runtime.js and harness/ui/main.js),
// after its normal page visits are done, a persona picks one of its own
// existing sites at random and searches DuckDuckGo's plain, no-JS HTML
// results page for "<that site> alternatives" -- never Google: Google's
// aggressive bot detection and frequently-changing, ad-heavy markup make
// it a much worse fit for something that must never risk following a
// sponsored result. One of the first RESULTS_TO_CONSIDER organic results
// whose domain is new to this persona AND every other persona -- picked
// at random among whichever of those are actually safe, not always the
// top-ranked one -- gets added straight to that persona's own REAL_URLS,
// via lib/persona-url-overrides.js -- the same module the harness
// window's manual "Add a URL" control uses.
//
// This never fills in or submits an on-page search box -- it builds the
// results-page URL directly and navigates to it, the same technique
// harness/capture.js already uses for its own Google Flights links. No
// <form> is ever touched, so this doesn't cross the engine's absolute
// "never submit a form" rule.
//
// A failure here (DuckDuckGo blocks the request, the page doesn't match
// what this expects, no safe result comes back) is a normal, silent
// no-op -- never something that should take the rest of a persona's
// session down with it.
//
// Confirmed against a real run by the operator (this markup could never
// be checked from within this development environment -- outbound access
// to duckduckgo.com is blocked here by network policy). If DuckDuckGo's
// markup ever moves on, expect the .result / a.result__a / /l/?uddg=
// selectors below to need adjusting, the same as this codebase's other
// bot-detection/page-shape heuristics (see harness/capture.js's
// BLOCK_PAGE_PATTERNS) get tuned when a real site changes shape.

const fs = require('fs');
const path = require('path');
const { addOverrideUrl, MAX_REAL_URLS } = require('./persona-url-overrides');
const { clearRemovedCount } = require('./persona-removed-tracker');
const { classifyTrackers } = require('./page-trackers');
const { isHttpUrl } = require('./safe-links');

const ENGINE_DIR = path.join(__dirname, '..', 'engine');

// Only the first this-many results ever get considered -- a page far
// down the results list is a much weaker "alternative" match, and this
// also bounds how much of the page needs to be checked.
const RESULTS_TO_CONSIDER = 15;

// Search engines and social platforms are never a useful "similar site"
// result, and a search engine turning up itself would just be circular.
const NEVER_DISCOVER_DOMAINS = [
  'duckduckgo.com',
  'google.com',
  'bing.com',
  'yahoo.com',
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'reddit.com',
];

function bareDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch (err) {
    return null;
  }
}

// True if `domain` is, or is a subdomain of, anything in `list`.
function domainMatches(domain, list) {
  return list.some((entry) => domain === entry || domain.endsWith(`.${entry}`));
}

// DuckDuckGo's HTML results page wraps every organic result's real
// destination in its own /l/?uddg=<encoded-url> redirect -- the actual
// site is the uddg query parameter, not the href itself.
function unwrapDuckDuckGoLink(href) {
  try {
    const wrapped = new URL(href, 'https://duckduckgo.com');
    const real = wrapped.searchParams.get('uddg');
    return real ? decodeURIComponent(real) : null;
  } catch (err) {
    return null;
  }
}

// Reads every result off DuckDuckGo's plain HTML results page for
// `query`, flagging anything that looks like a sponsored result rather
// than silently treating it as organic. Two independent signals, either
// one enough to flag a result as an ad: a class name containing "ad" on
// the result's own container, or a small badge/label element whose text
// is exactly "Ad" -- the visible, legally-required ad-disclosure text is
// less likely to disappear even if internal class names get renamed.
async function searchDuckDuckGo(page, query) {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });

  return page.$$eval('.result', (nodes) =>
    nodes.map((node) => {
      const link = node.querySelector('a.result__a');
      if (!link) return null;
      const classIsAd = /\bad\b/i.test(node.className);
      const badgeText = [...node.querySelectorAll('span, div')]
        .map((el) => el.textContent.trim())
        .some((text) => /^ad$/i.test(text));
      return { href: link.getAttribute('href'), isAd: classIsAd || badgeText };
    })
  );
}

// Every domain any *other* persona's REAL_URLS already has -- read live
// off each engine/*-session.js file (Node's own require cache returns the
// already-loaded module when the full app already has all 20 required,
// same as engine/main.js does; a standalone `node engine/x-session.js`
// run just loads whichever of the other 19 aren't cached yet, exactly
// like any other require). Keeps a discovered URL from landing two
// personas on the same site, the same way CLAUDE.md already requires the
// harness's own measurement basket to never overlap a persona's list.
function otherPersonaDomains(excludeFile) {
  const domains = new Set();
  for (const filename of fs.readdirSync(ENGINE_DIR)) {
    if (!filename.endsWith('-session.js') || filename === excludeFile) continue;
    const { REAL_URLS } = require(path.join(ENGINE_DIR, filename));
    for (const url of REAL_URLS) {
      const domain = bareDomain(url);
      if (domain) domains.add(domain);
    }
  }
  return domains;
}

// Every organic, safe candidate among the first RESULTS_TO_CONSIDER
// results: not already one of this persona's own domains, not a search
// engine or social platform, not a known tracker/ad domain.
function safeCandidates(results, existingDomains) {
  const candidates = [];
  for (const searchResult of results.slice(0, RESULTS_TO_CONSIDER)) {
    if (!searchResult || searchResult.isAd) continue;

    const realUrl = unwrapDuckDuckGoLink(searchResult.href);
    if (!realUrl || !isHttpUrl(realUrl)) continue;

    const domain = bareDomain(realUrl);
    if (!domain) continue;
    if (existingDomains.includes(domain)) continue;
    if (domainMatches(domain, NEVER_DISCOVER_DOMAINS)) continue;
    if (classifyTrackers([domain]).length > 0) continue;

    candidates.push(realUrl);
  }
  return candidates;
}

// Tries once to find and add one brand-new URL to this persona's own
// REAL_URLS -- based on a domain it already has, not anything hand-typed
// or looked up outside its own list, and never a domain any *other*
// persona already has either (see otherPersonaDomains above). Silent
// no-op on any failure, or if nothing safe turns up. `urls` is the
// persona's own live ACTIVE_URLS
// array (the same array engine/*-session.js exports) and gets the new
// URL pushed onto it in place on success, so the change takes effect
// immediately rather than only after a restart.
//
// The discovered URL is never visited itself this session -- only its
// search-result listing is read. A URL that turns out to be dead or
// broken gets caught the normal way, the same 3-strikes check every
// other URL in the list already goes through (lib/persona-url-health.js).
async function discoverNewUrl(context, urls, file) {
  try {
    const seedUrl = urls[Math.floor(Math.random() * urls.length)];
    const seedDomain = bareDomain(seedUrl);
    if (!seedDomain) return null;

    const query = `${seedDomain} alternatives`;
    console.log(`Searching for a new URL for ${file} (searching "${query}")...`);

    const page = context.pages()[0] || (await context.newPage());
    const results = await searchDuckDuckGo(page, query);
    const existingDomains = urls
      .map(bareDomain)
      .filter(Boolean)
      .concat([...otherPersonaDomains(file)]);
    const candidates = safeCandidates(results, existingDomains);

    if (candidates.length === 0) {
      console.log(
        `No safe new URL found for ${file} this time (searched "${query}", ${Math.min(results.length, RESULTS_TO_CONSIDER)} result(s) checked).`
      );
      return null;
    }

    const chosenUrl = candidates[Math.floor(Math.random() * candidates.length)];

    const evicted = addOverrideUrl(file, chosenUrl, urls);
    if (evicted === null) {
      // Already in the list somehow, despite the domain-level check
      // above -- treated the same as finding nothing safe this time,
      // rather than trying another candidate.
      console.log(`No safe new URL found for ${file} this time (searched "${query}", already had ${chosenUrl}).`);
      return null;
    }

    clearRemovedCount(file);
    console.log(`Discovered a new URL for ${file}: ${chosenUrl} (searched "${query}", picked from ${candidates.length} safe result(s))`);
    if (evicted.length > 0) {
      console.log(`  ${file} was at the ${MAX_REAL_URLS}-URL cap -- dropped the oldest: ${evicted.join(', ')}`);
    }
    return chosenUrl;
  } catch (err) {
    console.error(`Discovery search failed for ${file}: ${err.message}`);
    return null;
  }
}

module.exports = {
  discoverNewUrl,
  // Pure logic, exported for test/ — discoverNewUrl itself needs a real
  // page to search DuckDuckGo with, so it's exercised by hand instead
  // (see SPEC.md's "No automated regression tests" note).
  bareDomain,
  domainMatches,
  unwrapDuckDuckGoLink,
  safeCandidates,
  otherPersonaDomains,
};
