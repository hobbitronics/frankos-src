// Standalone measurement script. Never imported by the engine.
//
// For every URL it checks, this reads (never clicks, never changes
// anything) the page twice, seconds apart: once through your real,
// logged-in Chrome profile, and once through a fresh throwaway context
// with no cookies or history. Comparing the two shows what your
// accumulated browsing history is actually changing.
//
// Covers prices on a rolling flight/hotel/rental-car/JetBlue trip
// (dates computed fresh each run, ~45 days out) plus a fixed list of
// other product pages — see productUrls in config.js for the current
// list. Saves everything to one timestamped JSON file in /baseline,
// alongside two network traces (a HAR per side, headers/timing only, no
// page content) covering the whole run, and full-page screenshots for
// whichever handful of pages actually got flagged as a suspected
// surveillance pricer (see keepOrDiscardScreenshots) — not every page,
// since a full run reads well over a hundred of them.
//
// Ad-preference pages (Google, Meta, Amazon) aren't covered here — they
// kept getting blocked as automated traffic, so those are checked by
// hand instead.
//
// Run with: npm run harness

const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline/promises');
const { isHttpUrl, isSafeInternalLink } = require('../lib/safe-links');
const { pickReferrer } = require('../lib/referrers');
const { userDataDirPath, userDataPath } = require('../lib/app-paths');
const config = require('./config');
const { recordSiteScanned, recordScanRunCompleted } = require('./baseline-stats');
const { recordSurveillancePricerFound } = require('./surveillance-stats');
const { recordTrackersSeen } = require('./tracker-stats');

// Self-compiled from public knowledge of common ad/analytics/data-broker
// domains — not a live feed. It won't catch everything (trackers rotate
// domains and hide behind first-party subdomains), so a page showing no
// matches here doesn't mean it's tracker-free, only that nothing it
// requested matched this list.
const TRACKER_DOMAINS = require('./tracker-domains.json');

const BASELINE_DIR = userDataDirPath('baseline');

// Seconds-apart gap between the real-profile read and the throwaway read
// of the same URL.
const PAIR_GAP_MS = 3000;

// Matches things like $19.99, £1,299, €45
// No space allowed between the currency symbol and the digits — real
// prices are never written "$ 379" or with a line break in between, but
// that gap was matching stray whitespace (including newlines) on some pages.
const PRICE_PATTERN = /[$£€]\d{1,3}(?:,\d{3})*(?:\.\d{2})?/g;

// A short run of letters (1-4, optional whitespace on either side of the
// slash) right after a price-shaped match -- "/oz", "/fl oz", "/mo",
// etc. -- marks it as a per-unit price or a financing-plan teaser, not
// the product's own price. isUnitPriceMatch (below) checks this against
// the real text that follows a match, rather than building it into
// PRICE_PATTERN as a lookahead: PRICE_PATTERN's own decimal portion is
// optional, and a lookahead there lets the regex engine backtrack to a
// shorter, decimal-less match just to dodge the exclusion -- "$0.03/oz"
// matching as plain "$0" instead of being excluded entirely, which a
// first attempt at this fix actually did.
const UNIT_SUFFIX_PATTERN = /^\s?\/\s?[a-zA-Z]{1,4}\b/;

// Whether the text right after a PRICE_PATTERN match (fullText, sliced
// from matchEndIndex) looks like a "/unit" suffix. Left in, the
// whole-page text scan (readRenderedPrices, below -- the last-resort
// price source, and the "what's actually on screen" side of the
// listed-vs-shown comparison) would pick a per-unit/financing number as
// if it were the product's own price, since cheapestParsedPrice just
// takes whichever match is smallest. A real run's Instacart items
// ($3.34 listed, "$0.03" shown -- actually the $0.03/fl oz unit price)
// and Home Depot's product pages ($199/$399 listed, "$5" shown --
// actually "$5/mo" financing text) are what surfaced this. Only looks a
// few characters ahead -- plenty for "/fl oz" or "/mo", and short enough
// that it can't itself run long on a huge page.
function isUnitPriceMatch(fullText, matchEndIndex) {
  return UNIT_SUFFIX_PATTERN.test(fullText.slice(matchEndIndex, matchEndIndex + 8));
}

// How long to keep checking a page for a price before giving up, and how
// often to check. Subscription-plan pages, travel search results, and
// some product pages render their price in well after the page itself
// finishes loading — checking repeatedly instead of reading once after a
// blind wait means fast pages aren't slowed down and slow ones get the
// extra time they actually need.
const PRICE_POLL_INTERVAL_MS = 1500;
const PRICE_MAX_WAIT_MS = 15000;

// A page that never shows a price sometimes isn't missing one — it's a
// "verify you're human" or "access denied" interstitial instead of the
// real page. Flagging that distinctly (rather than just "no data") tells
// the operator it's the site blocking automated traffic, not a scraping
// bug that more waiting or a better selector would fix.
const BLOCK_PAGE_PATTERNS = [
  /access denied/i,
  /are you a human/i,
  /verify you are human/i,
  /unusual traffic/i,
  /enable javascript and cookies/i,
  /robot check/i,
  /just a moment/i, // Cloudflare's interstitial page title
  /client challenge/i, // Akamai's interstitial page title — seen on JetBlue
  /press (and|&) hold/i, // Akamai's newer press-and-hold challenge
  /captcha/i,
  /type the characters you see/i,
  /sorry,? we just need to make sure you.?re not a robot/i, // Amazon's bot check
];

function looksBlocked(title, bodyText) {
  const haystack = `${title} ${bodyText.slice(0, 2000)}`;
  return BLOCK_PAGE_PATTERNS.some((pattern) => pattern.test(haystack));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Fisher-Yates, in place. Used to randomize the order a run visits its
// fixed target list in -- unlike a persona's own session (which visits a
// random subset of its list, since accumulating varied history is the
// point), every one of these still gets visited every run, just not
// always in the same order. Without this, whichever URLs happened to be
// listed last always paid the price for anything that degrades over a
// long run (accumulated bot-detection suspicion, a connection that drops
// partway through) -- Old Navy, last in productUrls today, is the one
// that surfaced this: real runs kept reaching it already failing, while
// the URLs listed first always succeeded.
function shuffle(array) {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

// Builds the 3 travel links (flight, hotel, rental car) for one rolling
// trip, all sharing the same depart/return dates ~daysOut days from today.
function buildTravelProducts(travel) {
  const departDate = formatDate(addDays(new Date(), travel.daysOut));
  const returnDate = formatDate(addDays(new Date(), travel.daysOut + travel.tripLengthNights));

  const flightQuery = `Flights to ${travel.destinationAirport} from ${travel.originAirport} on ${departDate} through ${returnDate}`;
  const flightUrl = `https://www.google.com/travel/flights?q=${encodeURIComponent(flightQuery)}`;

  const hotelParams = new URLSearchParams({
    ss: travel.destinationCity,
    checkin: departDate,
    checkout: returnDate,
    group_adults: '1',
    no_rooms: '1',
    group_children: '0',
  });
  const hotelUrl = `https://www.booking.com/searchresults.html?${hotelParams.toString()}`;

  // A 2012 WSJ investigation found Orbitz showed Mac users pricier hotel
  // options than Windows users — a second hotel search for the same
  // dates/city, alongside Booking.com's.
  const orbitzParams = new URLSearchParams({
    destination: travel.destinationCity,
    startDate: departDate,
    endDate: returnDate,
    rooms: '1',
    adults: '1',
  });
  const orbitzUrl = `https://www.orbitz.com/Hotel-Search?${orbitzParams.toString()}`;

  const carUrl = `https://www.kayak.com/cars/${travel.destinationCitySlug}/${departDate}/${returnDate}`;

  // JetBlue direct, same rolling dates as the rest of the trip. A
  // separate route (WAS→LGA) since JetBlue doesn't fly MSP/LAX.
  const jetblueParams = new URLSearchParams({
    adults: '1',
    children: '0',
    infants: '0',
    from: 'WAS',
    to: 'LGA',
    depart: departDate,
    return: returnDate,
    isMultiCity: 'false',
    noOfRoute: '1',
    roundTripFaresFlag: 'false',
    sharedMarket: 'false',
    usePoints: 'false',
  });
  const jetblueUrl = `https://www.jetblue.com/booking/flights?${jetblueParams.toString()}`;

  return [
    { label: `Google Flights ${travel.originAirport}→${travel.destinationAirport}`, url: flightUrl },
    { label: `Booking.com hotel — ${travel.destinationCity}`, url: hotelUrl },
    { label: `Orbitz hotel — ${travel.destinationCity}`, url: orbitzUrl },
    { label: `Kayak rental car — ${travel.destinationCity}`, url: carUrl },
    { label: 'JetBlue WAS→LGA', url: jetblueUrl },
  ];
}

// Chrome must be fully quit before we open it with launchPersistentContext —
// a running Chrome holds a lock on the profile directory that would make
// the real-profile launch fail (or silently open the wrong window).
function isChromeRunning() {
  const platform = os.platform();
  try {
    if (platform === 'darwin') {
      // -f (not -x) so this also catches background helper processes
      // (e.g. "Google Chrome Helper") that macOS can leave running for a
      // bit after quitting the main window — those still hold the
      // profile's files open, which corrupts a copy taken too early.
      execFileSync('/usr/bin/pgrep', ['-f', 'Google Chrome'], { stdio: 'ignore' });
      return true;
    }
    if (platform === 'win32') {
      const output = execFileSync('tasklist', ['/FI', 'IMAGENAME eq chrome.exe'], { encoding: 'utf8' });
      return output.toLowerCase().includes('chrome.exe');
    }
    execFileSync('pgrep', ['-x', 'chrome'], { stdio: 'ignore' });
    return true;
  } catch (err) {
    if (platform === 'win32' || err.status !== 1) {
      console.warn('Could not check whether Chrome is running; refusing to scan.');
      return true;
    }
    return false;
  }
}

// Escapes a string for use inside a WQL LIKE pattern: backslashes are
// doubled for the string literal, and [, % and _ are wrapped in [] so
// they match themselves instead of acting as wildcards. Temp paths often
// contain _ (e.g. C:\Users\john_smith\...), so refusing those would
// silently disable the force-kill for many users.
function wqlLikeLiteral(value) {
  return value.replace(/\\/g, '\\\\').replace(/[[%_]/g, '[$&]');
}

// Best-effort: kills whichever Chrome process(es) were launched against
// this specific temp profile directory. Matches by that directory's own
// path showing up in the process's command line -- the same technique
// isChromeRunning() above already uses to detect Chrome at all, just
// scoped to one run's own temp copy rather than "is any Chrome running."
// Only ever called after that same browser's own close() already failed
// to finish within CLOSE_TIMEOUT_MS below, so this is a last resort, not
// the normal shutdown path.
function killProcessesByProfileDir(profileDir) {
  const platform = os.platform();
  try {
    if (platform === 'win32') {
      // A quote would end the WQL string literal, so refuse rather than
      // build a broken (or wider) query. Never expected from mkdtemp.
      if (profileDir.includes("'")) {
        console.warn(`Can't force-close Chrome for ${profileDir}: the path contains a quote.`);
        return;
      }
      execFileSync('wmic', ['process', 'where', `CommandLine like '%${wqlLikeLiteral(profileDir)}%'`, 'call', 'terminate'], {
        stdio: 'ignore',
      });
      return;
    }
    const literalProfileDir = profileDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    execFileSync(platform === 'darwin' ? '/usr/bin/pkill' : 'pkill', ['-9', '-f', literalProfileDir], { stdio: 'ignore' });
  } catch (err) {
    // pkill/wmic exit non-zero when nothing matched -- not an error,
    // there was just nothing left standing to kill.
  }
}

// realContext.close()/freshBrowser.close() have no built-in timeout and
// wait indefinitely for their underlying Chrome process to fully exit.
// Usually fast, but real Chrome -- especially launchPersistentContext's
// full, real user profile, as opposed to the fresh throwaway one -- can
// occasionally take far longer than usual to write back its own session
// state on shutdown, or not exit cleanly at all. Left unbounded, that
// wedges runCapture()'s whole finally block (and everything waiting on
// it -- the harness window shows the scan as still running forever,
// with both Chrome windows still sitting open) instead of ever reaching
// the report-saving code after it. This bounds the wait and force-kills
// the profile's own process(es) if it's still not closed once that
// bound is hit, so one slow-closing browser can't take the whole app
// down with it.
const CLOSE_TIMEOUT_MS = 20000;

async function closeWithTimeout(label, profileDir, closeFn, timeoutMs = CLOSE_TIMEOUT_MS) {
  let timedOut = false;
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve();
    }, timeoutMs);
  });
  // Not awaited if the timeout wins the race below -- caught here
  // regardless, so it can never surface later as an unhandled rejection
  // once this function has already moved on without it (e.g. the
  // process it was closing just got force-killed out from under it).
  const closing = Promise.resolve().then(closeFn).catch((err) => {
    console.warn(`${label} close() failed: ${err.message}`);
  });
  try {
    await Promise.race([closing, timeout]);
  } finally {
    clearTimeout(timer);
  }
  if (timedOut) {
    console.warn(`${label} did not close within ${timeoutMs / 1000}s -- forcing it closed.`);
    killProcessesByProfileDir(profileDir);
  }
}

async function promptYesNo(rl, question, defaultYes) {
  const suffix = defaultYes ? ' [Y/n]' : ' [y/N]';
  const answer = (await rl.question(`${question}${suffix}: `)).trim().toLowerCase();
  if (!answer) return defaultYes;
  return answer.startsWith('y');
}

// Overwrites this operator's own config.local.js (in FrankOS's user-data
// directory, not this source tree -- see lib/app-paths.js) with just the
// profile settings. Safe to do unconditionally -- that file never holds
// anything else, per config.local.js.example.
function saveLocalProfileConfig(chromeProfileDir, chromeProfileDirectoryName) {
  const localConfigPath = userDataPath('harness', 'config.local.js');
  const contents =
    '// Generated by the harness setup prompt. This file is gitignored and\n' +
    '// never leaves your machine.\n' +
    'module.exports = {\n' +
    `  chromeProfileDir: ${JSON.stringify(chromeProfileDir)},\n` +
    `  chromeProfileDirectoryName: ${JSON.stringify(chromeProfileDirectoryName)},\n` +
    '};\n';
  fs.writeFileSync(localConfigPath, contents);
  console.log(`Saved to ${localConfigPath}`);
}

// Runs a few quick questions before every capture instead of erroring out
// over a missing config file — anyone can run the harness this way without
// hand-editing a config file first. Whatever is already set in config.js /
// config.local.js is offered back as the default, so pressing Enter at
// every prompt reproduces today's non-interactive behavior exactly.
async function promptForConfig(baseConfig) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('--- Harness setup --- (press Enter to accept the value shown in [brackets])\n');

    const currentProfileDir = baseConfig.chromeProfileDir === 'REPLACE_ME' ? '' : baseConfig.chromeProfileDir;
    if (!currentProfileDir) {
      console.log('Folder that holds your real Chrome profile data, e.g.:');
      console.log('  Mac:     ~/Library/Application Support/Google/Chrome');
      console.log('  Windows: %LOCALAPPDATA%\\Google\\Chrome\\User Data');
      console.log('  Linux:   ~/.config/google-chrome\n');
    }
    let profileDir = (await rl.question(`Chrome profile folder${currentProfileDir ? ` [${currentProfileDir}]` : ''}: `)).trim();
    while (!profileDir && !currentProfileDir) {
      profileDir = (await rl.question('This is required — Chrome profile folder: ')).trim();
    }
    if (!profileDir) profileDir = currentProfileDir;

    const currentDirName = baseConfig.chromeProfileDirectoryName || 'Default';
    const dirNameAnswer = (
      await rl.question(`Which profile inside that folder? (e.g. "Default" or "Profile 1") [${currentDirName}]: `)
    ).trim();
    const profileDirectoryName = dirNameAnswer || currentDirName;

    const defaultUrls = Array.isArray(baseConfig.productUrls) ? baseConfig.productUrls : [];
    const useDefaultUrls = await promptYesNo(rl, `\nUse the built-in list of ${defaultUrls.length} product URLs?`, true);

    let productUrls = defaultUrls;
    if (!useDefaultUrls) {
      console.log('Paste your own product URLs, one per line. Leave a blank line when done.');
      const urls = [];
      for (;;) {
        const line = (await rl.question('URL: ')).trim();
        if (!line) break;
        urls.push(line);
      }
      if (urls.length > 0) productUrls = urls;
    }

    if (profileDir !== currentProfileDir || profileDirectoryName !== currentDirName) {
      const save = await promptYesNo(rl, '\nSave your Chrome profile folder to harness/config.local.js so you are not asked again?', true);
      if (save) saveLocalProfileConfig(profileDir, profileDirectoryName);
    }

    const saveReport = await promptYesNo(rl, '\nSave reports, screenshots, and network traces that may contain sensitive data?', false);
    console.log('The scan copies your Chrome data and visits real websites. Sites may see your IP and use active sessions. A crash can leave a temporary copy behind.');
    const confirmed = await promptYesNo(rl, 'Start the scan?', false);

    return {
      config: { ...baseConfig, chromeProfileDir: profileDir, chromeProfileDirectoryName: profileDirectoryName, productUrls },
      useDefaultUrls,
      saveReport,
      confirmed,
    };
  } finally {
    rl.close();
  }
}

// Reads whatever ipinfo.io reports for the current connection — IP,
// city, region — as a plain data point for analysis, not a real/fresh
// comparison. Your IP is the same in both contexts, so comparing them
// wouldn't mean anything the way price differences do.
async function readIpInfo(page) {
  await page.goto('https://ipinfo.io/json', { waitUntil: 'domcontentloaded', timeout: 30000 });
  const text = await page.evaluate(() => document.body?.innerText || '');
  return JSON.parse(text);
}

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

// Most single-product retail pages embed a schema.org Product/Offer block
// (JSON-LD, or plain meta tags) for search-engine rich snippets — a price
// search engines trust, kept completely separate from shipping fees, "you
// save $X" banners, or unrelated recommended-product prices elsewhere on
// the page. When a page has this, it's a far more reliable source than
// scanning the whole page's text for anything that looks like a price.
// Returns { prices, items } — prices are formatted strings ("$19.99"),
// items pair each one with the product/offer name it came from (see
// readLineItems below); both are empty when the page has no such data
// (search-results and travel pages usually don't — readProductPrice falls
// back to the old whole-page scan for those).
async function readStructuredPrice(page, title) {
  const { prices, items } = await page.evaluate(() => {
    // A schema.org Offer usually doesn't repeat its own product's name —
    // only a variant-specific one does (a size, a color) — so this passes
    // the enclosing Product's name down and each node uses its own name
    // only if it has one.
    function collectLdPrices(node, out, foundItems, depth, productName) {
      if (!node || typeof node !== 'object' || depth > 4) return;
      const name = typeof node.name === 'string' && node.name.trim() ? node.name.trim() : productName;
      if (typeof node.price !== 'undefined') {
        const num = Number(node.price);
        if (Number.isFinite(num) && num > 0) {
          out.add(num);
          if (name) {
            const quantity = node.eligibleQuantity && typeof node.eligibleQuantity.value !== 'undefined'
              ? `${node.eligibleQuantity.value}${node.eligibleQuantity.unitText ? ` ${node.eligibleQuantity.unitText}` : ''}`
              : null;
            foundItems.push({ name, quantity, price: num });
          }
        }
      }
      if (typeof node.lowPrice !== 'undefined') {
        const num = Number(node.lowPrice);
        if (Number.isFinite(num) && num > 0) {
          out.add(num);
          if (name) foundItems.push({ name, quantity: null, price: num });
        }
      }
      if (node.offers) {
        const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
        for (const offer of offers) collectLdPrices(offer, out, foundItems, depth + 1, name);
      }
      if (Array.isArray(node['@graph'])) {
        for (const item of node['@graph']) collectLdPrices(item, out, foundItems, depth + 1, productName);
      }
    }

    const found = new Set();
    const foundItems = [];

    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      try {
        data = JSON.parse(script.textContent);
      } catch (err) {
        continue;
      }
      const docs = Array.isArray(data) ? data : [data];
      for (const doc of docs) collectLdPrices(doc, found, foundItems, 0, null);
    }

    // Meta tags carry no product name of their own — the page's og:title
    // (falling back to its plain <title>) is the closest thing to one.
    for (const selector of ['meta[property="product:price:amount"]', 'meta[itemprop="price"]']) {
      const el = document.querySelector(selector);
      const raw = el?.getAttribute('content') ?? el?.getAttribute('value');
      const num = Number(raw);
      if (Number.isFinite(num) && num > 0) {
        found.add(num);
        const name = document.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim() || document.title?.trim();
        if (name) foundItems.push({ name, quantity: null, price: num });
      }
    }

    return { prices: [...found], items: foundItems };
  });

  // Assumes USD, like the rest of the harness's product list today.
  const formattedPrices = prices.map((num) => `$${num.toFixed(2)}`);
  const formattedItems = items.map((item) => ({ ...item, price: `$${item.price.toFixed(2)}` }));

  // A page's JSON-LD isn't always just the product being viewed -- a
  // "customers also viewed" or "frequently bought together" carousel
  // often carries its own schema.org Product/Offer blocks too, and
  // nothing above tells those apart from the actual page's own product.
  // Birch Lane's nightstand and Wayfair's throw pillow inserts are what
  // surfaced this -- their real-vs-fresh price gaps turned out too far
  // off (and too round a number) for furniture, which pointed at a
  // recommended item's price getting compared instead of the product's
  // own. structuredItemsMatchingTitle (below) is null when there's
  // nothing to check this against (no title, or no named items at all),
  // in which case this keeps the old, unfiltered behavior unchanged --
  // otherwise only the matching items (possibly none) are reported, so
  // readProductPrice falls through to the next, less-trusted extraction
  // tier rather than risk comparing the wrong item with confidence.
  const matching = structuredItemsMatchingTitle(formattedItems, title);
  if (matching === null) return { prices: formattedPrices, items: formattedItems };
  return { prices: [...new Set(matching.map((item) => item.price))], items: matching };
}

// Key names that commonly hold a price inside a page's own embedded
// hydration JSON (Next.js's __NEXT_DATA__, Nuxt 3's __NUXT_DATA__) or a
// JSON API response it fetches while loading. Unlike JSON-LD there's no
// standard vocabulary for either of those, so this is a heuristic guess
// at common naming, not a guarantee -- unverified against real, live
// sites (this environment has no internet access to test it against
// one), the same caveat as URL discovery's DuckDuckGo scraping
// elsewhere in this file. Kept deliberately short and specific: a wrong
// guess here doesn't just miss a price, it can feed a *wrong* one into
// the real-vs-fresh comparison and manufacture a phantom price gap, so
// generic names like "amount" or "value" are left off on purpose even
// though some sites do use them.
const HEURISTIC_PRICE_KEYS = [
  'price',
  'currentPrice',
  'salePrice',
  'listPrice',
  'finalPrice',
  'displayPrice',
  'regularPrice',
  'originalPrice',
];

// Checked only on the same object a price key was just found on (never
// searched for on their own) -- when a match is there, it pairs the price
// with what this same piece of data calls the product and how much of it,
// same short-and-specific reasoning as HEURISTIC_PRICE_KEYS above.
const HEURISTIC_NAME_KEYS = ['name', 'title', 'productName', 'displayName'];
const HEURISTIC_QUANTITY_KEYS = ['quantity', 'qty', 'size', 'packSize', 'unitCount', 'count'];

// A number this large is never a real consumer retail price -- almost
// certainly an ID, a timestamp, or a quantity that happened to sit under
// a key on the list above.
const HEURISTIC_PRICE_MAX = 100000;

function findFirstHeuristicMatch(node, keys) {
  for (const key of keys) {
    const value = node[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return null;
}

// Node-side walker, for JSON already parsed in Node (the intercepted
// XHR/fetch responses in readProductPrice below). readHydrationPrice
// just below has its own small in-browser copy of the same idea --
// page.evaluate() runs in the browser, not Node, so it can't call this
// one directly. items collects { name, quantity, price } for whichever
// matches also had a name sitting next to them (see HEURISTIC_NAME_KEYS);
// a price with no name nearby still counts toward out, just not items.
function collectHeuristicPrices(node, out, items, depth) {
  if (!node || typeof node !== 'object' || depth > 8) return;
  if (Array.isArray(node)) {
    for (const item of node) collectHeuristicPrices(item, out, items, depth + 1);
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (HEURISTIC_PRICE_KEYS.includes(key)) {
      const num = typeof value === 'number' ? value : Number(value);
      if (Number.isFinite(num) && num > 0 && num < HEURISTIC_PRICE_MAX) {
        out.add(num);
        const name = findFirstHeuristicMatch(node, HEURISTIC_NAME_KEYS);
        if (name) items.push({ name, quantity: findFirstHeuristicMatch(node, HEURISTIC_QUANTITY_KEYS), price: num });
      }
    } else if (value && typeof value === 'object') {
      collectHeuristicPrices(value, out, items, depth + 1);
    }
  }
}

// A page's own embedded hydration JSON often carries the same fully-
// rendered product data the page itself was built from, before any of
// it hit the DOM -- checked after JSON-LD (schema.org's fixed vocabulary
// is more trustworthy than guessing at a framework's own field names)
// but before falling back to scanning the whole page's visible text.
// Returns { prices, items } -- same shape and same name/quantity pairing
// as readStructuredPrice above, via the same heuristic key-matching as
// collectHeuristicPrices (duplicated here since this runs inside
// page.evaluate(), in the browser, not Node).
async function readHydrationPrice(page) {
  const { prices, items } = await page.evaluate(
    ({ priceKeys, nameKeys, qtyKeys, max }) => {
      function findFirstMatch(node, keys) {
        for (const key of keys) {
          const value = node[key];
          if (typeof value === 'string' && value.trim()) return value.trim();
          if (typeof value === 'number') return String(value);
        }
        return null;
      }

      function walk(node, out, foundItems, depth) {
        if (!node || typeof node !== 'object' || depth > 8) return;
        if (Array.isArray(node)) {
          for (const item of node) walk(item, out, foundItems, depth + 1);
          return;
        }
        for (const [key, value] of Object.entries(node)) {
          if (priceKeys.includes(key)) {
            const num = typeof value === 'number' ? value : Number(value);
            if (Number.isFinite(num) && num > 0 && num < max) {
              out.add(num);
              const name = findFirstMatch(node, nameKeys);
              if (name) foundItems.push({ name, quantity: findFirstMatch(node, qtyKeys), price: num });
            }
          } else if (value && typeof value === 'object') {
            walk(value, out, foundItems, depth + 1);
          }
        }
      }

      const found = new Set();
      const foundItems = [];
      for (const id of ['__NEXT_DATA__', '__NUXT_DATA__']) {
        const el = document.getElementById(id);
        if (!el) continue;
        let data;
        try {
          data = JSON.parse(el.textContent);
        } catch (err) {
          continue;
        }
        walk(data, found, foundItems, 0);
      }
      return { prices: [...found], items: foundItems };
    },
    { priceKeys: HEURISTIC_PRICE_KEYS, nameKeys: HEURISTIC_NAME_KEYS, qtyKeys: HEURISTIC_QUANTITY_KEYS, max: HEURISTIC_PRICE_MAX }
  );

  return {
    prices: prices.map((num) => `$${num.toFixed(2)}`),
    items: items.map((item) => ({ ...item, price: `$${item.price.toFixed(2)}` })),
  };
}

// Caps how many line items a single page can contribute (a listing page
// could otherwise produce dozens) and drops exact repeats -- the same
// name/quantity/price combination showing up more than once in a page's
// own data isn't a second item, just the same one referenced twice.
function dedupeLineItems(items) {
  const seen = new Map();
  for (const item of items) {
    const key = `${item.name}|${item.quantity}|${item.price}`;
    if (!seen.has(key)) seen.set(key, item);
  }
  return [...seen.values()].slice(0, 10);
}

function wordsOf(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 4);
}

// A hydration/XHR line item's name is only as trustworthy as the same
// heuristic key-name guess that found its price -- this is the check
// against passing a wrong one on to structuredVsRendered below: does this
// name actually look like it belongs to the page we're on? Deliberately
// simple (one shared word of 4+ letters, e.g. "notebook" or "battery"),
// same "narrow and specific beats clever" reasoning as the rest of this
// file's heuristics. No page title to compare against at all (empty or
// missing) means no way to tell, so that's treated as not matching rather
// than assumed fine.
function nameResemblesPage(name, pageTitle) {
  const titleWords = new Set(wordsOf(pageTitle));
  return wordsOf(name).some((word) => titleWords.has(word));
}

// Same nameResemblesPage check canCheckHeuristicDivergence (below) already
// trusts for the hydration/XHR tiers, used here so readStructuredPrice can
// tell the actual page's own product apart from an unrelated one (a
// "customers also viewed" carousel's own schema.org block, say) rather
// than treating every price any JSON-LD on the page mentions as this
// page's price. Returns null -- "couldn't check this" -- when there's no
// title to compare against or nothing found had a name at all; the caller
// decides what null means (readStructuredPrice keeps its old, unfiltered
// behavior in that case). Otherwise returns the matching items, which can
// be an empty array -- "checked, and nothing here belongs to this page."
function structuredItemsMatchingTitle(items, title) {
  if (!title || items.length === 0) return null;
  return items.filter((item) => nameResemblesPage(item.name, title));
}

// Checks for a price through each source in order of how much it can be
// trusted -- JSON-LD, then the page's own embedded hydration JSON, then
// whatever its background API calls turned up (xhrPrices, collected by
// readProductPrice's response listener while the page was loading),
// then a whole-page text scan as the last resort -- right away, then
// keeps checking every PRICE_POLL_INTERVAL_MS until one shows up or
// PRICE_MAX_WAIT_MS runs out. Returns as soon as a price is found, so
// this doesn't add any wait on pages that already have their price by
// the time the page finishes loading.
// The whole-page text scan, on its own -- both the last extraction tier
// itself and, when a higher tier already found a price, the "what does
// this page actually show on screen" side of the structured-vs-rendered
// comparison in readProductPrice below.
async function readRenderedPrices(page) {
  const fullText = await page.evaluate(() => document.body?.innerText || '');
  const matches = [...fullText.matchAll(PRICE_PATTERN)].filter(
    (match) => !isUnitPriceMatch(fullText, match.index + match[0].length)
  );
  // A $0.00 match is essentially never a real product price — it's
  // "free shipping," a $0-down financing callout, a used-up coupon,
  // that kind of page chrome — so it's filtered out the same way
  // readStructuredPrice() already excludes non-positive prices.
  return [...new Set(matches.map((match) => match[0]))]
    .filter((price) => Number(price.replace(/[^0-9.]/g, '')) > 0)
    .slice(0, 5);
}

// Hydration/XHR prices are heuristic key-name guesses, not JSON-LD's
// standardized vocabulary -- on their own, not safe to hold up against
// the rendered page (see the false positives this caught, in the comment
// on structuredVsRendered in readProductPrice below). But now that a
// price can be paired with the name/quantity that was sitting right next
// to it (lineItems), there's a narrow case where it IS safe: exactly one
// distinct item found on the whole page (nothing else it could be
// confused with) AND that item's name actually looks like it belongs to
// this page (nameResemblesPage) -- i.e. there's no real ambiguity left
// for the guess to have gotten wrong. Anything short of that -- several
// different items, or a name that doesn't match the page at all -- still
// gets renderedPrices: null, same as before.
function canCheckHeuristicDivergence(items, title) {
  return items.length === 1 && nameResemblesPage(items[0].name, title);
}

// Returns { prices, renderedPrices, lineItems } -- prices is whichever
// tier actually found something first (unchanged meaning from before:
// what readProductPrice reports as this page's price). renderedPrices
// is a whole-page text scan taken alongside it purely for comparison,
// so readProductPrice can flag it when a page's own structured/hydration/
// XHR data disagrees with what it actually shows on screen -- null when
// prices itself already came from that same text scan, or from a
// hydration/XHR guess canCheckHeuristicDivergence doesn't trust yet,
// since there's nothing safe to compare it against either way. lineItems
// pairs each price that tier found with a product name (and quantity,
// when there is one) -- see readStructuredPrice/readHydrationPrice/
// collectHeuristicPrices -- so a page with several different priced items
// (a listing, a product with size options) doesn't collapse to one
// undifferentiated number. Always empty for the whole-page text scan: a
// dollar amount found loose in the page's rendered text has no reliable
// name next to it, only whatever the structured/hydration/XHR tiers' own
// data called it.
async function waitForPrices(page, xhrPrices, xhrItems, title) {
  const deadline = Date.now() + PRICE_MAX_WAIT_MS;
  for (;;) {
    const structured = await readStructuredPrice(page, title);
    if (structured.prices.length > 0) {
      return {
        prices: [...new Set(structured.prices)].slice(0, 5),
        renderedPrices: await readRenderedPrices(page),
        lineItems: dedupeLineItems(structured.items),
      };
    }

    const hydration = await readHydrationPrice(page);
    if (hydration.prices.length > 0) {
      const items = dedupeLineItems(hydration.items);
      return {
        prices: [...new Set(hydration.prices)].slice(0, 5),
        renderedPrices: canCheckHeuristicDivergence(items, title) ? await readRenderedPrices(page) : null,
        lineItems: items,
      };
    }

    if (xhrPrices.size > 0) {
      const items = dedupeLineItems(xhrItems.map((item) => ({ ...item, price: `$${item.price.toFixed(2)}` })));
      return {
        prices: [...xhrPrices].slice(0, 5).map((num) => `$${num.toFixed(2)}`),
        renderedPrices: canCheckHeuristicDivergence(items, title) ? await readRenderedPrices(page) : null,
        lineItems: items,
      };
    }

    const textPrices = await readRenderedPrices(page);
    if (textPrices.length > 0) return { prices: textPrices, renderedPrices: null, lineItems: [] };

    if (Date.now() >= deadline) return { prices: [], renderedPrices: null, lineItems: [] };
    await page.waitForTimeout(PRICE_POLL_INTERVAL_MS);
  }
}

async function readProductPrice(page, url, { referer, screenshotPath, checkDivergence = true } = {}) {
  // Collect every hostname the page requests anything from while it loads,
  // so we can report which known trackers showed up — this only watches
  // requests as they happen, it never blocks or changes any of them.
  const requestedHosts = new Set();
  const onRequest = (request) => {
    try {
      requestedHosts.add(new URL(request.url()).hostname);
    } catch (err) {
      // Not a URL we can parse (e.g. a data: URL) — nothing to record.
    }
  };
  page.on('request', onRequest);

  // True when the page's own top-level document response told caches
  // it varies by cookie (a "Vary: Cookie" response header) -- the
  // retailer's own server saying its response depends on who's asking,
  // read straight off the wire rather than inferred. Checked on every
  // qualifying response so a redirect hop (a www redirect, a bot-check
  // interstitial) doesn't leave this stuck on the wrong one -- it ends
  // up reflecting whichever response actually rendered.
  let cookieVaried = false;
  const onResponse = (response) => {
    if (!response.request().isNavigationRequest() || response.frame() !== page.mainFrame()) return;
    const vary = response.headers()['vary'] || '';
    cookieVaried = vary
      .toLowerCase()
      .split(',')
      .map((value) => value.trim())
      .includes('cookie');
  };
  page.on('response', onResponse);

  // Some sites load their price after the page renders, via a
  // background XHR/fetch call to their own API rather than embedding it
  // anywhere in the page's markup at all -- this is the only one of the
  // four extraction tiers that has to be set up before navigation, since
  // it's watching responses as they stream in, not reading a finished
  // page afterward. Fire-and-forget: response bodies are read
  // asynchronously, and waitForPrices() polls repeatedly rather than
  // needing this to have finished by the time it's first checked.
  const xhrPrices = new Set();
  const xhrItems = [];
  const onJsonResponse = (response) => {
    const contentType = response.headers()['content-type'] || '';
    if (!contentType.includes('json')) return;
    response
      .json()
      .then((data) => collectHeuristicPrices(data, xhrPrices, xhrItems, 0))
      .catch((err) => {
        // Content-type said JSON but the body wasn't (rare, some sites
        // lie), or the response is already gone (redirected/aborted) --
        // nothing to add either way.
      });
  };
  page.on('response', onJsonResponse);

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000, ...(referer ? { referer } : {}) });
    const title = await page.title();
    const { prices: pricesFound, renderedPrices, lineItems } = await waitForPrices(page, xhrPrices, xhrItems, title);

    // A block/interstitial page can still have a stray price-shaped
    // string on it (JetBlue's "Client Challenge" page turned up a bogus
    // "$400") — checked by title first regardless of whether a price
    // came back, since a title like "Client Challenge" or "Just a
    // Moment..." is a giveaway on its own. Only reads the rest of the
    // page's text when the title alone isn't conclusive and nothing was
    // found either — a page that did return a price from a title that
    // doesn't look like a challenge page is obviously not blocked.
    let likelyBlocked = looksBlocked(title, '');
    if (!likelyBlocked && pricesFound.length === 0) {
      const bodyText = await page.evaluate(() => document.body?.innerText || '');
      likelyBlocked = looksBlocked(title, bodyText);
    }
    // Anything "found" on a page that looks blocked isn't a real price —
    // it's boilerplate on the challenge page that happened to match the
    // pattern, so it's dropped rather than passed along as data.
    const safePricesFound = likelyBlocked ? [] : pricesFound;
    const safeLineItems = likelyBlocked ? [] : lineItems;

    // A page's own structured/hydration/XHR price disagreeing with what
    // it actually shows on screen is its own red flag, separate from
    // (and checked regardless of) whether the real and fresh profile
    // agree with each other -- it means either a stale/generic schema, or
    // that the visible price is personalized while the machine-readable
    // one isn't. Always trusted for a JSON-LD-sourced price; for a
    // hydration/XHR-sourced one, only when waitForPrices' own
    // canCheckHeuristicDivergence decided it was safe to (exactly one
    // distinct item on the page, whose name actually looks like it
    // belongs there) -- otherwise renderedPrices comes back null and this
    // is skipped, same as the plain text-scan tier always was. That
    // narrower trust for the heuristic tiers exists because real scans
    // caught them guessing wrong before lineItems exposed a name to
    // check against -- Walgreens' structured price was a per-unit price
    // compared against the real package price, and a Best Buy financing/
    // monthly-payment field got misidentified as a real price. Also
    // skipped outright on a page that looks blocked, same reasoning as
    // safePricesFound above, and
    // on a search-results page (checkDivergence: false -- travel searches,
    // see runCapture): those show many different prices for many different
    // options at once (a nightly rate next to a total-trip price, a dozen
    // flight options), so "cheapest structured vs. cheapest of the first
    // few rendered matches" isn't comparing like with like the way it does
    // on a single product's own page with one real price. A real scan's
    // own Kayak result is what surfaced this -- its "mismatch" was almost
    // certainly a day-rate-vs-total mix-up, not evidence of anything, and
    // this check has no way to tell the difference on a page shaped like
    // that. One more guard below (structuredPriceAppearsRendered) skips
    // this entirely when the structured price itself also turns up
    // somewhere in the rendered matches -- see its own comment.
    let structuredVsRendered;
    if (checkDivergence && !likelyBlocked && renderedPrices && renderedPrices.length > 0) {
      const structuredNum = cheapestParsedPrice(pricesFound);
      if (!structuredPriceAppearsRendered(structuredNum, renderedPrices)) {
        const renderedNum = cheapestParsedPrice(renderedPrices);
        if (gapAtLeastSignificant(structuredNum, renderedNum) && !renderedPriceImplausiblyLow(structuredNum, renderedNum)) {
          structuredVsRendered = { structuredPrice: structuredNum, renderedPrice: renderedNum };
        }
      }
    }

    const trackers = classifyTrackers([...requestedHosts]);

    // Taken last, once the page is in whatever state everything above
    // just read prices/trackers from -- and after the block-page check,
    // so a screenshot never gets taken of a "verify you're human"
    // interstitial. Best-effort: some pages (huge infinite-scroll
    // listings in particular) can fail a full-page screenshot, and
    // missing one page's evidence shouldn't fail the whole capture.
    if (screenshotPath && !likelyBlocked) {
      try {
        await page.screenshot({ path: screenshotPath, fullPage: true });
      } catch (err) {
        // No screenshot for this one -- see comment above.
      }
    }

    return {
      title,
      pricesFound: safePricesFound,
      trackers,
      cookieVaried,
      ...(likelyBlocked ? { likelyBlocked } : {}),
      ...(structuredVsRendered ? { structuredVsRendered } : {}),
      ...(safeLineItems.length > 0 ? { lineItems: safeLineItems } : {}),
    };
  } finally {
    page.off('request', onRequest);
    page.off('response', onResponse);
    page.off('response', onJsonResponse);
  }
}

async function safeCapture(fn) {
  try {
    return await fn();
  } catch (err) {
    return { error: err.message };
  }
}

function isEmptyValue(value) {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

// Looks at the one field that actually matters for a captured page —
// the text for an ad-settings page, the prices found for a product page —
// and reports whether it came back with nothing.
function extractionIsEmpty(extracted) {
  if (!extracted) return true;
  if (extracted.error) return true;
  // A blank title usually means the page didn't really render (a block
  // page, a redirect) even if some stray "$0.00" text still matched.
  if ('title' in extracted && isEmptyValue(extracted.title)) return true;
  if ('pricesFound' in extracted) return isEmptyValue(extracted.pricesFound);
  return true;
}

// A target (one real/fresh pair) counts as failed if either side came
// back empty — the whole point is comparing the two, so a blank side
// makes the comparison meaningless.
function targetIsEmpty(target) {
  return extractionIsEmpty(target.real) || extractionIsEmpty(target.fresh);
}

// How many extra, linked pages to read per product — broadens the sample
// without letting one product's links snowball into an open-ended crawl.
// Rewarded with more when the
// product's own page already turned up a price: that's a sign
// pickSafeLinks' price-nearby-link heuristic will keep finding more on
// the same site, so it's worth reading further there than on a page
// that came up empty. pickSafeLinks already only follows links that
// actually look like priced products, so raising the cap here just
// raises how many it's allowed to find — it never pads with unrelated
// pages on a site that doesn't have that many.
const BASE_DEEP_LINKS_PER_PRODUCT = 2;
const REWARD_DEEP_LINKS_PER_PRODUCT = 5;

// Total captures (real+fresh reads) a single baseline run will do, top-
// level targets and their deep-browsed sub-pages combined -- not just
// how many top-level targets it starts. That distinction turned out to
// matter a lot in practice: a top-level-only cap of 20 still let a real
// run balloon to well over 130 individual page reads once deep browsing
// (up to 5 extra links per product, each read twice) piled onto most of
// those 20. Counting total captures instead is what actually bounds how
// long a run takes. Checked before every capture, top-level or deep, so
// the run stops -- mid-product if it has to -- the moment it's hit,
// rather than always finishing whichever product it was in the middle
// of. Keeps one scan shorter and less likely to run into whatever
// degrades a long sequential run (a dropped connection, accumulated
// bot-detection suspicion), at the cost of not every target getting a
// fresh data point on every single run. Combined with shuffle() below,
// this makes a run closer to a persona's own session (a random subset
// each time) than to "the same ~35 targets, every time" -- everything
// still gets covered, just spread out over several runs instead of
// packed into one.
const MAX_CAPTURES_PER_RUN = 20;

// True if either side's capture (real or fresh) actually found a price
// on the product's own page.
function foundAnyPrice(captured) {
  return (captured.real?.pricesFound?.length || 0) > 0 || (captured.fresh?.pricesFound?.length || 0) > 0;
}

// Personalization/dynamic-pricing vendors get their own category in
// tracker-domains.json (see surveillance-stats.js) precisely so this can
// single them out from the general tracker list.
const PRICING_TRACKER_CATEGORY = 'Personalization / Dynamic Pricing';

// A gap below this (in dollars) between the real and fresh profile's own
// cheapest price on this exact page is treated as noise -- rounding, a
// slightly different search result rotating in -- rather than a real
// difference. Same threshold the Price Trends page (analyze.js's
// SIGNIFICANT_GAP_USD) already uses, for the same reason.
const SIGNIFICANT_PRICE_GAP_USD = 1;

function bareDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (err) {
    return null;
  }
}

// A capture's own pricesFound, parsed back to numbers. Mirrors
// analyze.js's parsedPrices()/cheapestPrice()/priciestPrice() -- kept as
// its own small copy here rather than imported, since analyze.js is a
// separate, downstream reporting module that reads already-saved runs,
// not something the module doing the actual capturing should depend on.
//
// Strips everything but digits and the decimal point rather than
// re-matching PRICE_PATTERN -- these strings are already this codebase's
// own vetted price format (readStructuredPrice/readHydrationPrice/the XHR
// tier all write "$" + toFixed(2), with no thousands comma), and
// PRICE_PATTERN only allows up to 3 digits before a comma. Re-applying it
// here silently truncated any $1,000+ price with no comma -- "$1179.00"
// matched as just "$117" -- undercounting exactly the large real-vs-fresh
// gaps this comparison exists to catch. A real run's Kayak rental-car
// prices ($1179.00, $1239.00) are what surfaced this.
function parsedPrices(pricesFound) {
  if (!Array.isArray(pricesFound)) return [];
  return pricesFound
    .map((text) => {
      const stripped = String(text).replace(/[^0-9.]/g, '');
      if (!stripped) return null;
      const numeric = Number(stripped);
      return Number.isFinite(numeric) ? numeric : null;
    })
    .filter((value) => value !== null);
}

function cheapestParsedPrice(pricesFound) {
  const values = parsedPrices(pricesFound);
  return values.length > 0 ? Math.min(...values) : null;
}

// On a single-product page this is usually the same number
// cheapestParsedPrice() finds. On a search-results page (flights,
// hotels, category listings) it isn't, and a site can leave its cheapest
// option alone while inflating pricier ones -- checked separately so
// that pattern doesn't slip through just because the cheapest price
// happened to match on both sides.
function priciestParsedPrice(pricesFound) {
  const values = parsedPrices(pricesFound);
  return values.length > 0 ? Math.max(...values) : null;
}

function gapAtLeastSignificant(a, b) {
  return a !== null && b !== null && Math.abs(a - b) >= SIGNIFICANT_PRICE_GAP_USD;
}

// True when the structured/hydration/XHR price also shows up, as-is,
// somewhere among the whole-page text scan's own matches -- not just
// close to the cheapest of them. A product page's own visible price
// should appear verbatim in its own rendered text; when it does,
// whatever else the scan also picked up (a rewards/cashback badge, a
// per-unit price, a financing teaser -- each site formats these
// differently, and a real run's data shows no single text pattern
// catches them all: isUnitPriceMatch's "/unit" suffix check only
// explained one of several differently-shaped stray numbers a later run
// turned up) is just incidental page noise, not evidence the two
// actually disagree. Checked before falling back to the cheapest-vs-
// cheapest comparison, which is what actually used to misfire here.
function structuredPriceAppearsRendered(structuredNum, renderedPrices) {
  if (structuredNum === null) return false;
  return parsedPrices(renderedPrices).some((num) => Math.abs(num - structuredNum) < 0.01);
}

// How small the "rendered" side of the comparison can be, as a fraction
// of the structured price, before it's treated as implausible rather
// than a real second price for the same product. A backstop for when
// structuredPriceAppearsRendered (above) can't help -- the structured
// price never showing up anywhere in the rendered matches at all, not
// just among the wrong ones -- which still happened on two different
// real run's product pages after that check existed: Best Buy's $49.99
// shown against a $299.99 listed price (17%) and Home Depot's $5 against
// $399 (1%). Whatever that smaller number actually is on either site
// (not confirmed without looking at the live page), a real second price
// for the same product coming in this much lower would be an
// extraordinary claim, not the ordinary case this comparison exists to
// catch -- so below this ratio it's treated the same as noise, same as
// if it had matched outright.
const IMPLAUSIBLY_LOW_RENDERED_RATIO = 0.2;

function renderedPriceImplausiblyLow(structuredNum, renderedNum) {
  return (
    structuredNum !== null && renderedNum !== null && structuredNum > 0 && renderedNum / structuredNum < IMPLAUSIBLY_LOW_RENDERED_RATIO
  );
}

// Flags the site itself (not the tracker) as a suspected surveillance
// pricer if any one of three things is true: this capture saw a
// personalization/dynamic-pricing script on either side, the page's own
// response told caches it varies by cookie, the real and fresh profile
// were actually shown different prices (cheapest or priciest) on this
// exact page, or either side's own structured/hydration/XHR price
// disagreed with what that same page actually showed on screen (see
// structuredVsRendered in readProductPrice) -- a real measured
// difference either way, rather than just a sign a site is capable of
// personalizing. Whichever of these actually applied, plus the numbers
// behind them, gets recorded alongside the catch (see
// surveillance-stats.js) so it's not just a bare domain name later --
// the operator (and the roster page) can see why. The tracker check only
// does anything when tracker labels were actually collected --
// captured.real/fresh have no trackers field otherwise -- but
// cookieVaried and both price comparisons are read regardless of that
// setting.
//
// True when real and fresh simply found a different NUMBER of prices on
// the page -- not what either price actually was. A real content
// difference between the two reads doesn't usually change how many
// distinct price-shaped mentions a page has; a different count far more
// often means the two reads captured the page in different states (a
// slower load, inconsistent bot-detection letting more or less content
// through) than that the site is showing two different visitors two
// different-sized sets of prices. Wayfair's mattress page is what
// surfaced this -- the real read found one price (itself only a
// fallback text-scan guess, not a trustworthy lineItem), the fresh read
// of the exact same page found three, and the extra one became a
// $313.93 "priciest" gap that had nothing to do with being logged in.
function pricesFoundCountDiffers(realPricesFound, freshPricesFound) {
  const realCount = Array.isArray(realPricesFound) ? realPricesFound.length : 0;
  const freshCount = Array.isArray(freshPricesFound) ? freshPricesFound.length : 0;
  return realCount !== freshCount;
}

// Returns whether it actually flagged anything -- the caller uses this
// to decide whether this target's screenshots are worth keeping as
// evidence (see keepOrDiscardScreenshots below).
// checkDivergence (default true) is false for search-results pages
// (travel searches, PetSmart's dog-food search -- see where this is
// called from runCapture) for the same reason it's already false for
// readProductPrice's own structuredVsRendered check: a search-results
// page shows many different items at once, so "the cheapest price found
// on the page" isn't necessarily the same item on the real and fresh
// side -- availability or result ordering can shift between the two
// reads on its own, with no personalization involved at all. Without
// this, those pages produced wild, meaningless swings (two different
// hotels' prices being compared as if they were one hotel's real-vs-
// fresh price). The tracker and cookie-variance signals below don't have
// this problem -- they're read straight off the page's own
// requests/headers, not inferred from which price happened to be
// cheapest -- so only the price-gap signal is skipped, for both this and
// the pricesFoundCountDiffers check right below it.
function checkForSurveillancePricing(captured, checkDivergence = true) {
  const trackers = [...(captured.real?.trackers || []), ...(captured.fresh?.trackers || [])];
  recordTrackersSeen(trackers.length);
  const pricingTrackers = trackers.filter((tracker) => tracker.category === PRICING_TRACKER_CATEGORY);
  const cookieVaried = Boolean(captured.real?.cookieVaried || captured.fresh?.cookieVaried);

  let realCheapest = null;
  let freshCheapest = null;
  let realPriciest = null;
  let freshPriciest = null;
  let cheapestDiffers = false;
  let priciestDiffers = false;
  if (checkDivergence && !pricesFoundCountDiffers(captured.real?.pricesFound, captured.fresh?.pricesFound)) {
    realCheapest = cheapestParsedPrice(captured.real?.pricesFound);
    freshCheapest = cheapestParsedPrice(captured.fresh?.pricesFound);
    realPriciest = priciestParsedPrice(captured.real?.pricesFound);
    freshPriciest = priciestParsedPrice(captured.fresh?.pricesFound);
    cheapestDiffers = gapAtLeastSignificant(realCheapest, freshCheapest);
    priciestDiffers = gapAtLeastSignificant(realPriciest, freshPriciest);
  }

  // Prefers the real side when both happened to mismatch -- the real,
  // logged-in profile's own inconsistency is the more interesting case,
  // since that's the side an actual visitor with history would see.
  const mismatch = captured.real?.structuredVsRendered || captured.fresh?.structuredVsRendered;

  const signals = [];
  if (pricingTrackers.length > 0) signals.push('pricing_tracker');
  if (cookieVaried) signals.push('cookie_varies');
  if (cheapestDiffers || priciestDiffers) signals.push('price_gap');
  if (mismatch) signals.push('structured_rendered_mismatch');

  if (signals.length === 0) return false;

  const domain = bareDomain(captured.url);
  if (!domain) return false;

  recordSurveillancePricerFound(domain, {
    signals,
    trackers: [...new Set(pricingTrackers.map((tracker) => `${tracker.company} (${tracker.domain})`))],
    // Whichever comparison actually cleared the threshold -- cheapest is
    // preferred when both did, since it's the price most visitors would
    // actually notice.
    realPrice: cheapestDiffers ? realCheapest : priciestDiffers ? realPriciest : null,
    freshPrice: cheapestDiffers ? freshCheapest : priciestDiffers ? freshPriciest : null,
    structuredPrice: mismatch ? mismatch.structuredPrice : null,
    renderedPrice: mismatch ? mismatch.renderedPrice : null,
    url: captured.url,
  });
  return true;
}

// A full run visits well over a hundred pages once deep browsing is
// counted, each read twice (real + fresh) -- and a full-page screenshot
// of a modern retail page can run several MB on its own. Screenshotting
// every single one would balloon /baseline by hundreds of megabytes per
// scan for no reason, since most pages don't turn up anything worth a
// screenshot of. So every page still gets one, cheaply, to a throwaway
// scratch folder (see runCapture) -- but it's only kept as real evidence
// for the handful of targets checkForSurveillancePricing() actually
// flagged; everything else gets deleted right after that check runs.
// Copy-then-delete rather than a rename, since the scratch folder (OS
// temp) and /baseline (FrankOS's own user-data directory) aren't
// guaranteed to be on the same filesystem, and a cross-filesystem rename
// simply fails.
function keepOrDiscardScreenshots(scratchPaths, evidenceDir, keptName) {
  if (!scratchPaths) return;
  // Created here, lazily, rather than upfront in runCapture -- a run
  // that never flags anything shouldn't leave an empty evidence folder
  // sitting in /baseline.
  if (keptName) fs.mkdirSync(evidenceDir, { recursive: true });
  for (const side of ['real', 'fresh']) {
    const scratchPath = scratchPaths[side];
    if (!scratchPath || !fs.existsSync(scratchPath)) continue;
    if (keptName) {
      fs.copyFileSync(scratchPath, path.join(evidenceDir, `${keptName}-${side}.png`));
    }
    fs.rmSync(scratchPath, { force: true });
  }
}

// Domains whose bot detection reliably blocks every deep-browse attempt —
// confirmed on a real run where Wayfair and Birch Lane (same corporate
// family) returned "Access to this page has been denied" on every single
// deep-browsed link across two different products, while their own
// top-level product pages mostly loaded fine. Deep browsing there just
// burns time for zero data, so it's skipped outright rather than tried
// and thrown away.
const DEEP_BROWSE_BLOCKED_DOMAINS = ['wayfair.com', 'birchlane.com'];

function deepBrowseBlocked(url) {
  const domain = bareDomain(url);
  if (!domain) return false;
  return DEEP_BROWSE_BLOCKED_DOMAINS.some((blocked) => domain === blocked || domain.endsWith(`.${blocked}`));
}

// URL shapes that specifically mean "this is one product's own page,"
// taken straight from the real product URLs already vetted in config.js
// (Amazon /dp/ and /gp/product/, Walmart /ip/, Target and Home Depot
// /p/..., Best Buy /product/, Instacart /products/<id>, CVS's -prodid-,
// Walgreens' ID=prod<n>-product). Checked first because a link can match
// a listing pattern by one site's convention and a product pattern by
// another's — Walgreens' own product pages sit under /store/c/, which
// would otherwise look like a category page.
const PRODUCT_URL_HINTS = [
  /\/dp\//i,
  /\/gp\/product\//i,
  /\/ip\//i,
  /\/p\/[^/]+\/-\/A-\d+/i,
  /\/p\/[^/]+\/\d+/i,
  /\/product\//i,
  /\/products\/\d/i,
  /-prodid-\d/i,
  /id=prod\d+-product/i,
];

// URL shapes that specifically mean "this is not one product's own
// page" — a listing of many products, or some other non-product utility
// page — only used to reject a link when nothing above already marked it
// as a product page. Target's own site is the evidence for the listing
// patterns: its /pl/ (product list) pages were slipping through deep
// browsing's price-nearby-text check and landing on a page with a
// scattered handful of prices instead of one product's. Walgreens'
// /productlist/ pages were the same story on a later run. Staples' /hc
// (help center) is the evidence for the last one -- its support articles
// don't match any product-page shape above, so they fell through to
// "unfamiliar URL, assume it's fine" and got deep-browsed as if they
// were products, picking up random dollar amounts from the article text
// (support-page prose mentioning "$100" or "$500" has nothing to do with
// what the actual product costs).
const LISTING_URL_HINTS = [/\/pl\//i, /\/search/i, /[?&]q=/i, /\/category\//i, /\/productlist\//i, /\/hc(\/|\?|$)/i];

function looksLikeSingleProductUrl(href) {
  if (PRODUCT_URL_HINTS.some((pattern) => pattern.test(href))) return true;
  if (LISTING_URL_HINTS.some((pattern) => pattern.test(href))) return false;

  // A bare homepage or storefront root ("https://www.walmart.com/",
  // "https://www.instacart.com/store/") is never a single product's own
  // page, however short its path looks — checked structurally by
  // segment count rather than by pattern, since these don't share a
  // naming convention the way /search or /category do. A real run had
  // both slip through and get deep-browsed as if they were products.
  try {
    const segments = new URL(href).pathname.split('/').filter(Boolean);
    if (segments.length === 0) return false;
    if (segments.length === 1 && ['store', 'shop', 'home'].includes(segments[0].toLowerCase())) return false;
  } catch (err) {
    // Malformed URL — fall through to the default below.
  }

  // Neither list matched — an unfamiliar URL scheme, not rejected
  // outright just for being unrecognized.
  return true;
}

// Reads the links off a page (never clicks — just reads addresses and
// hands them back to be navigated to directly, same as the fixed URL
// list) and picks up to `count` safe ones that look like they lead to
// priced products, so deep browsing collects more prices rather than
// wandering into whatever safe link happens to be on the page. Links are
// judged against page.url(), the page as actually loaded, so a redirect
// (http -> https, or onto another site) can't make the filter compare
// against the wrong origin.
async function pickSafeLinks(page, count) {
  const currentUrl = page.url();
  // Reads each link's own text plus its immediate parent's text (product
  // grids usually show the price either inside the link itself or in a
  // sibling element under the same card) — done in-page since that's
  // where the DOM actually is. A fresh, non-global regex, since this only
  // needs a yes/no "does this look like it has a price nearby" answer.
  const links = await page.$$eval('a[href]', (anchors) =>
    anchors.map((a) => ({
      href: a.href,
      rel: a.rel || '',
      text: `${a.innerText || ''} ${a.parentElement ? a.parentElement.innerText : ''}`,
    }))
  );

  const candidates = links.filter((link) => isSafeInternalLink(link.href, link.rel, currentUrl));

  // Only follow links that look like they lead to one priced product — a
  // dollar sign near the link text is a strong sign it's a product card,
  // not a nav, footer, or category link, and the URL shape has to look
  // like a single product's own page too (rather than a category/search
  // listing that just happens to show prices on it, which reads as many
  // scattered prices instead of one product's). No fallback to "any safe
  // link" here on purpose: a nav/footer link picked at random rarely
  // leads anywhere with a price to read, it just produces an empty
  // capture — better to deep-browse fewer pages than to pad the count
  // with ones that were never going to have a price on them.
  const priceNearby = /[$£€]\d/;
  const productLike = candidates.filter(
    (link) => priceNearby.test(link.text) && looksLikeSingleProductUrl(link.href)
  );

  const picked = [];
  const remaining = [...productLike];
  while (picked.length < count && remaining.length > 0) {
    const index = Math.floor(Math.random() * remaining.length);
    const [link] = remaining.splice(index, 1);
    if (!picked.includes(link.href)) picked.push(link.href);
  }
  return picked;
}

// Reads one URL through the real page, waits a few seconds, then reads
// the same URL through the fresh throwaway page. Both reads get the same
// referer so the real/fresh comparison isn't skewed by one arriving
// differently than the other. screenshotPaths (optional) is
// { real, fresh } -- where each side's screenshot lands in the scratch
// folder; undefined entirely when evidence capture is off (saveReport:
// false in runCapture). checkDivergence (default true) is false for
// travel searches -- see the comment on structuredVsRendered in
// readProductPrice for why a search-results page can't meaningfully run
// that comparison.
async function captureRealAndFresh(label, url, realPage, freshPage, extract, referer, screenshotPaths, checkDivergence = true) {
  console.log(`Reading ${label} (real profile)...`);
  const real = await safeCapture(() => extract(realPage, url, referer, screenshotPaths?.real, checkDivergence));

  await sleep(PAIR_GAP_MS);

  console.log(`Reading ${label} (fresh throwaway context)...`);
  const fresh = await safeCapture(() => extract(freshPage, url, referer, screenshotPaths?.fresh, checkDivergence));

  return { label, url, real, fresh };
}

// Runs one real-vs-fresh capture against an already-resolved config (no
// prompting, no config file reading — that's the caller's job). Shared by
// both the Terminal version (main(), below) and the harness window, so
// there's exactly one place that actually drives the browser.
//
// options.saveReport (default false) controls whether the run gets written
// to a .txt file in /baseline at all. options.onProgress(done, total), if
// given, is called after each product (real+fresh pair, plus its deep
// links) finishes — done/total count products, not individual page
// reads, so the total stays fixed even though deep browsing reads more
// pages than that for some of them. This is what drives the harness
// window's progress bar.
//
// Every run reads third-party trackers and deep-browses a product's own
// linked pages (more of them when the product's own page already showed
// a price — see BASE_DEEP_LINKS_PER_PRODUCT/REWARD_DEEP_LINKS_PER_PRODUCT
// above) — neither is optional anymore, since there was never a real
// reason for the operator to turn either off.
async function runCapture(effectiveConfig, options = {}) {
  const { saveReport = false, onProgress = () => {}, includeTravelSearches = true, shouldCancel = () => false } = options;

  if (!Array.isArray(effectiveConfig.productUrls) || effectiveConfig.productUrls.length === 0 || !effectiveConfig.productUrls.every(isHttpUrl)) {
    throw new Error('Provide at least one HTTP(S) scan URL without credentials.');
  }
  fs.mkdirSync(BASELINE_DIR, { recursive: true });

  const profileDir = effectiveConfig.chromeProfileDir;
  console.log(`\nOpening the operator's real Chrome profile at: ${profileDir}`);
  console.log('Make sure Chrome is fully closed before this runs, or the browser may fail to start.');

  // Chrome refuses to let anything control it when pointed at its actual
  // default profile folder, as a safety measure. So we work from a
  // temporary copy instead — this also means the harness can never write
  // back to your real profile, even in theory.
  console.log('Copying your Chrome profile to a temporary folder...');
  const tempProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frankos-harness-'));
  let realContext;
  let freshContext;
  let freshProfileDir;
  let scratchDir;

  const result = {
    timestamp: new Date().toISOString(),
  };
  // Shared by the saved report's filename, the HAR files, and the
  // evidence-screenshot folder, so everything from one run is easy to
  // find together in /baseline by its timestamp.
  const runId = result.timestamp.replace(/[:.]/g, '-');

  // HAR (network request/response headers and timing, not page content —
  // content: 'omit' keeps these small) records everything either browser
  // context touched for the whole run, not just the pages this file
  // explicitly reads prices from -- useful for spotting a tracker that
  // isn't in tracker-domains.json yet. Only recorded when this run is
  // actually being saved (saveReport), same as the screenshot evidence
  // below.
  const harPaths = saveReport
    ? { real: path.join(BASELINE_DIR, `${runId}-real.har`), fresh: path.join(BASELINE_DIR, `${runId}-fresh.har`) }
    : null;

  try {
    // The configured folder itself may be a symlink (e.g. Chrome's data
    // moved to another disk). Resolve it first: the symlink filter below
    // would otherwise skip the root and leave an empty copy, and the scan
    // would quietly compare two fresh profiles. Inside the copy, symlinks
    // are skipped, so the temp Chrome can't write through one into the
    // real profile.
    const profileRoot = fs.realpathSync(profileDir);
    if (!fs.statSync(profileRoot).isDirectory()) {
      throw new Error(`Chrome profile folder is not a folder: ${profileDir}`);
    }
    fs.cpSync(profileRoot, tempProfileDir, {
      recursive: true,
      filter: (source) => !fs.lstatSync(source).isSymbolicLink(),
    });
    realContext = await chromium.launchPersistentContext(tempProfileDir, {
      channel: 'chrome',
      headless: false,
      acceptDownloads: false,
      // Without this, Chrome exposes a flag (navigator.webdriver) that
      // tells sites it's being driven by code, not a person — Google in
      // particular watches for this on a real, logged-in profile and can
      // flag it as suspicious activity.
      args: [
        `--profile-directory=${effectiveConfig.chromeProfileDirectoryName}`,
        '--disable-blink-features=AutomationControlled',
        '--disable-extensions',
        '--disable-sync',
      ],
      ...(harPaths ? { recordHar: { path: harPaths.real, content: 'omit' } } : {}),
    });
    console.log('Opening a fresh throwaway Chrome window with no cookies or history...');
    freshProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frankos-harness-fresh-'));
    freshContext = await chromium.launchPersistentContext(freshProfileDir, {
      channel: 'chrome',
      headless: false,
      acceptDownloads: false,
      args: ['--disable-blink-features=AutomationControlled', '--disable-extensions', '--disable-sync'],
      ...(harPaths ? { recordHar: { path: harPaths.fresh, content: 'omit' } } : {}),
    });
    scratchDir = saveReport ? fs.mkdtempSync(path.join(os.tmpdir(), 'frankos-evidence-')) : null;
  } catch (err) {
    try {
      if (realContext) await closeWithTimeout('Real-profile Chrome', tempProfileDir, () => realContext.close());
      if (freshContext) await closeWithTimeout('Fresh Chrome', freshProfileDir, () => freshContext.close());
    } finally {
      fs.rmSync(tempProfileDir, { recursive: true, force: true });
      if (freshProfileDir) fs.rmSync(freshProfileDir, { recursive: true, force: true });
      if (scratchDir) fs.rmSync(scratchDir, { recursive: true, force: true });
    }
    // Throw rather than exit the process here -- this runs the same way
    // whether it's the Terminal command or the harness window driving it,
    // and exiting would take the window down with it. The message is what
    // the harness window shows, so it carries the likely fix.
    console.error('Could not copy your Chrome profile or open Chrome with the copy.');
    console.error('This usually means Chrome is still running -- quit it completely and try again.');
    console.error(err.message);
    throw new Error(`Could not open Chrome with a copy of your profile (${err.message}). If Chrome is still running, quit it completely and try again.`, { cause: err });
  }
  const evidenceDir = path.join(BASELINE_DIR, `${runId}-evidence`);
  let evidenceIndex = 0;
  function nextScratchPaths() {
    if (!scratchDir) return undefined;
    evidenceIndex += 1;
    const n = String(evidenceIndex).padStart(3, '0');
    return { index: n, real: path.join(scratchDir, `${n}-real.png`), fresh: path.join(scratchDir, `${n}-fresh.png`) };
  }

  const capturedTargets = [];
  let productsDone = 0;

  try {
    const realPage = realContext.pages()[0] || (await realContext.newPage());
    // Same reuse-the-default-page pattern as realPage just above --
    // freshContext is a persistent context too now (see the comment
    // where it's opened), which starts with one page of its own already;
    // unconditionally calling newPage() here would leave that one
    // sitting open as a second, unused blank tab for the whole run.
    const freshPage = freshContext.pages()[0] || (await freshContext.newPage());

    console.log('Reading IP/location info...');
    result.ipInfo = await safeCapture(() => readIpInfo(realPage));

    // Deep browsing only makes sense on the fixed commerce product pages
    // (PetSmart, Amazon, Walmart, Instacart, ...) — the travel searches
    // (Google Flights, Booking.com, Orbitz, Kayak, JetBlue) are search-
    // results pages, not product catalogs, so their own links don't lead
    // to more priced products the same way. The structured-vs-rendered
    // divergence check (see readProductPrice) is off for the same
    // targets and the same underlying reason: a search-results page
    // shows many different prices for many different options at once (a
    // nightly rate next to a total-trip price, a dozen flight options),
    // so comparing "the cheapest structured price" against "the cheapest
    // of a handful of rendered matches" isn't comparing like with like
    // the way it does on a single product's own page.
    const travelProducts = includeTravelSearches
      ? buildTravelProducts(effectiveConfig.travel).map((product) => ({
          ...product,
          allowDeepBrowse: false,
          checkDivergence: false,
        }))
      : [];
    const fixedProducts = effectiveConfig.productUrls.map((url) => ({
      label: `product price (${url})`,
      url,
      allowDeepBrowse: !deepBrowseBlocked(url),
      // Same reasoning as the travel searches above -- a fixed product
      // URL that's actually a search-results page (PetSmart's dog-food
      // search is the one on the list today) gets the same treatment.
      // Reuses LISTING_URL_HINTS, the same "does this URL look like a
      // listing" check a deep-browsed link is already screened against
      // (see looksLikeSingleProductUrl) -- a plain product-page URL like
      // Home Depot's category-browse one doesn't match any of these
      // patterns, so it's unaffected.
      checkDivergence: !LISTING_URL_HINTS.some((pattern) => pattern.test(url)),
    }));
    // Shuffled once per run -- which top-level targets get priority
    // (and, once MAX_CAPTURES_PER_RUN cuts a baseline run short, which
    // ones get skipped) varies run to run rather than always being the
    // same tail of the list. The actual stopping point is enforced
    // below, per capture, not by slicing this list -- see
    // MAX_CAPTURES_PER_RUN's own comment for why a top-level-only cap
    // isn't enough on its own.
    const allProducts = shuffle([...travelProducts, ...fixedProducts]);

    // Only for a real baseline scan (includeTravelSearches true, same
    // flag the harness window already uses to mean "using the built-in
    // list," per the comment above buildTravelProducts). A Catch AI
    // Pricers run against URLs the operator explicitly pasted in should
    // check every one of them, not silently stop partway through.
    const capBaselineRun = includeTravelSearches;
    const captureBudgetExhausted = () => capBaselineRun && capturedTargets.length >= MAX_CAPTURES_PER_RUN;

    const extract = (page, url, referer, screenshotPath, checkDivergence) =>
      readProductPrice(page, url, { referer, screenshotPath, checkDivergence });

    result.products = [];
    const totalProducts = allProducts.length;
    onProgress(productsDone, totalProducts);
    for (const { label, url, allowDeepBrowse, checkDivergence } of allProducts) {
      if (shouldCancel()) {
        console.log('Scan stopped by the operator -- saving what was captured so far.');
        break;
      }
      if (captureBudgetExhausted()) {
        console.log(`Reached the ${MAX_CAPTURES_PER_RUN}-capture limit for this baseline run -- stopping here.`);
        break;
      }

      // A synthetic referrer for the landing page — there's no real
      // previous page to credit it to, so it's picked to look like it
      // came from a search result, a social link, or nowhere (a
      // bookmark/typed URL), the same mix real traffic has.
      const scratchPaths = nextScratchPaths();
      const captured = await captureRealAndFresh(
        label,
        url,
        realPage,
        freshPage,
        extract,
        pickReferrer(url),
        scratchPaths,
        checkDivergence
      );
      result.products.push(captured);
      capturedTargets.push(captured);
      const flagged = checkForSurveillancePricing(captured, checkDivergence);
      keepOrDiscardScreenshots(
        scratchPaths,
        evidenceDir,
        flagged && scratchPaths ? `${scratchPaths.index}-${bareDomain(url) || 'unknown'}` : null
      );

      if (allowDeepBrowse) {
        // Picked from the real page's own links, right after it just read
        // this URL — before anything navigates it elsewhere. Which links
        // get picked is random, so these don't track the same page run to
        // run the way the fixed products and travel searches do; they're
        // for broadening one run's sample, not for the trend analysis.
        const deepLinkCount = foundAnyPrice(captured) ? REWARD_DEEP_LINKS_PER_PRODUCT : BASE_DEEP_LINKS_PER_PRODUCT;
        const deepLinks = await pickSafeLinks(realPage, deepLinkCount);
        for (let i = 0; i < deepLinks.length; i++) {
          if (shouldCancel()) {
            console.log('Scan stopped by the operator -- saving what was captured so far.');
            break;
          }
          if (captureBudgetExhausted()) {
            console.log(`Reached the ${MAX_CAPTURES_PER_RUN}-capture limit for this baseline run -- stopping here.`);
            break;
          }

          const deepLabel = `${label} → deeper ${i + 1}`;
          // Here the real referrer is just the product page we came
          // from — no need to invent one.
          const deepScratchPaths = nextScratchPaths();
          // Always true here, regardless of the parent product's own
          // checkDivergence -- pickSafeLinks only ever follows links that
          // already look like a single product's own page (see
          // looksLikeSingleProductUrl), never a listing/search page, so
          // the same reasoning that turns this off for travel searches
          // doesn't apply to anything reached this way.
          const deepCaptured = await captureRealAndFresh(
            deepLabel,
            deepLinks[i],
            realPage,
            freshPage,
            extract,
            url,
            deepScratchPaths,
            true
          );
          result.products.push(deepCaptured);
          capturedTargets.push(deepCaptured);
          const deepFlagged = checkForSurveillancePricing(deepCaptured);
          keepOrDiscardScreenshots(
            deepScratchPaths,
            evidenceDir,
            deepFlagged && deepScratchPaths ? `${deepScratchPaths.index}-${bareDomain(deepLinks[i]) || 'unknown'}` : null
          );
        }
      }

      recordSiteScanned();
      productsDone += 1;
      onProgress(productsDone, totalProducts);
    }
  } finally {
    try {
      await closeWithTimeout('Real-profile Chrome', tempProfileDir, () => realContext.close());
      await closeWithTimeout('Fresh Chrome', freshProfileDir, () => freshContext.close());
    } finally {
      fs.rmSync(tempProfileDir, { recursive: true, force: true });
      fs.rmSync(freshProfileDir, { recursive: true, force: true });
      if (scratchDir) fs.rmSync(scratchDir, { recursive: true, force: true });
    }
  }

  if (productsDone > 0) recordScanRunCompleted();

  // A few flaky targets (a site briefly blocking automation, a timeout)
  // shouldn't throw away every target that did work — save the run
  // either way, just say clearly what came back empty.
  const emptyTargets = capturedTargets.filter(targetIsEmpty).map((target) => target.label);
  if (emptyTargets.length > 0) {
    console.warn(
      `Warning: ${emptyTargets.length} of ${capturedTargets.length} target(s) produced no data: ${emptyTargets.join(', ')}`
    );
    const blockedTargets = capturedTargets
      .filter((target) => target.real?.likelyBlocked || target.fresh?.likelyBlocked)
      .map((target) => target.label);
    if (blockedTargets.length > 0) {
      console.warn(
        `  Of those, ${blockedTargets.length} looked like a "verify you're human" or access-denied page rather than the real page: ${blockedTargets.join(', ')}`
      );
    }
  }

  const cancelled = shouldCancel();

  if (!saveReport) {
    console.log('Report saving is turned off — this run was not written to /baseline.');
    return { outPath: null, result, emptyTargets, cancelled };
  }

  // .txt so it always opens in a plain text editor by default — .json
  // files were opening in unrelated apps depending on what's installed.
  const outPath = path.join(BASELINE_DIR, `${runId}.txt`);
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
  console.log(`Saved: ${outPath}`);
  console.log(`Saved network traces: ${harPaths.real} / ${harPaths.fresh}`);
  if (fs.existsSync(evidenceDir)) {
    console.log(`Saved screenshots for flagged pages: ${evidenceDir}`);
  }

  return { outPath, result, emptyTargets, cancelled };
}

async function main() {
  if (isChromeRunning()) {
    console.error('Chrome is running. Quit it completely (Cmd+Q on Mac, not just closing the window) and run again.');
    process.exit(1);
  }

  const { config: effectiveConfig, useDefaultUrls, saveReport, confirmed } = await promptForConfig(config);
  if (!confirmed) return;
  if (isChromeRunning()) {
    console.error('Chrome is running or could not be checked. Close Chrome and try again.');
    return;
  }
  try {
    await runCapture(effectiveConfig, { includeTravelSearches: useDefaultUrls, saveReport });
  } catch (err) {
    console.error(`Scan failed: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  buildTravelProducts,
  runCapture,
  isChromeRunning,
  saveLocalProfileConfig,
  // Exported for test/. Some of these drive a page, the filesystem or a
  // child process through the stubs test/guard.js installs.
  wqlLikeLiteral,
  looksBlocked,
  readProductPrice,
  safeCapture,
  shuffle,
  classifyTrackers,
  findFirstHeuristicMatch,
  collectHeuristicPrices,
  dedupeLineItems,
  wordsOf,
  nameResemblesPage,
  canCheckHeuristicDivergence,
  structuredItemsMatchingTitle,
  isEmptyValue,
  extractionIsEmpty,
  targetIsEmpty,
  foundAnyPrice,
  bareDomain,
  parsedPrices,
  cheapestParsedPrice,
  priciestParsedPrice,
  gapAtLeastSignificant,
  structuredPriceAppearsRendered,
  renderedPriceImplausiblyLow,
  pricesFoundCountDiffers,
  deepBrowseBlocked,
  looksLikeSingleProductUrl,
  PRICE_PATTERN,
  isUnitPriceMatch,
};

// Only run the real capture when launched directly (`npm run harness`),
// not when another script requires this file just for buildTravelProducts.
if (require.main === module) {
  main();
}
