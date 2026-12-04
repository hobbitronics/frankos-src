// Picks a plausible Referer header for the first page of a site visit.
// Real page loads mostly don't come out of nowhere -- they follow a
// search result, a social link, or (a good chunk of the time) nothing at
// all because it was a bookmark or a typed-in URL. Shared by the engine
// (lib/persona-runtime.js) and the harness (harness/capture.js) so both
// stop showing every single visit as a referrer-less direct load, which
// is itself an unusual, bot-like pattern.
//
// This only sets the Referer header value Playwright sends with the
// request -- it never actually navigates through the picked source.

const SEARCH_ENGINES = [
  'https://www.google.com/search?q=',
  'https://www.bing.com/search?q=',
  'https://duckduckgo.com/?q=',
];

const SOCIAL_REFERRERS = [
  'https://www.reddit.com/',
  'https://old.reddit.com/',
  'https://twitter.com/',
  'https://x.com/',
];

// Turns a hostname into a plausible-looking search query --
// "shop.petsmart.com" becomes "petsmart", "railwayage.com" becomes
// "railwayage". Not a real guess at page content, just enough that the
// search URL isn't obviously empty.
//
// Takes the label right before the TLD, not just the first label --
// stripping "www." isn't enough on its own for any other subdomain
// ("shop.petsmart.com" was coming out as "shop" instead of "petsmart",
// the exact opposite of the example above) since split('.')[0] just grabs
// whatever happens to be first.
function queryWordsForUrl(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const parts = host.split('.');
  const label = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  return label.replace(/[-_]+/g, ' ');
}

// Roughly matches how real traffic breaks down: a lot of direct/bookmarked
// visits, a solid chunk from search, a smaller slice from social links.
// Returns null for "direct" -- no Referer header at all, the same as
// typing a URL in or opening a bookmark.
function pickReferrer(url) {
  const roll = Math.random();
  if (roll < 0.45) return null;
  if (roll < 0.80) {
    const engine = SEARCH_ENGINES[Math.floor(Math.random() * SEARCH_ENGINES.length)];
    return `${engine}${encodeURIComponent(queryWordsForUrl(url))}`;
  }
  return SOCIAL_REFERRERS[Math.floor(Math.random() * SOCIAL_REFERRERS.length)];
}

module.exports = { pickReferrer, queryWordsForUrl };
