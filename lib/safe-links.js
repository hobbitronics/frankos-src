// Shared by the persona scripts (engine/rancher-session.js,
// engine/cheapskate-session.js) and the harness (harness/capture.js) —
// both read links off a page and navigate to them directly (never an
// actual click), and both need the same answer to "is this link safe to
// follow on its own?" Lives outside both engine/ and harness/ on purpose:
// CLAUDE.md keeps those two components separate, and this way neither one
// has to depend on the other to get this filter.
//
// Per CLAUDE.md, the engine must never click ads, affiliate links,
// sponsored results, or anything commerce-related (cart, checkout,
// accounts, forms), and the harness must stay strictly read-only. This is
// a conservative filter, not a guarantee — it only allows following a
// link if none of these checks flag it:
//   - it leaves the current site entirely (ad/affiliate links almost
//     always redirect off-domain)
//   - its rel attribute marks it "sponsored" or "nofollow", which sites
//     are required to use on paid/affiliate links
//   - a path segment is an exact match for something like "ad", "cart",
//     or "login" (checked as a whole segment, so it doesn't misfire on
//     ordinary words like "adidas" or "gadget" that merely contain "ad")
//   - the path or query string contains an unambiguous word like
//     "sponsor", "affiliate", or "doubleclick"
function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password;
  } catch (err) {
    return false;
  }
}

function isSafeInternalLink(href, rel, currentPageUrl) {
  let target;
  let current;
  try {
    target = new URL(href);
    current = new URL(currentPageUrl);
  } catch (err) {
    return false;
  }

  if (!isHttpUrl(href) || !isHttpUrl(currentPageUrl)) return false;
  if (target.origin !== current.origin) return false;
  if (target.href === current.href) return false;

  if (/sponsored|nofollow/i.test(rel || '')) return false;

  let path;
  let query;
  try {
    path = decodeURIComponent(target.pathname).toLowerCase();
    query = decodeURIComponent(target.search).toLowerCase();
  } catch (err) {
    return false;
  }

  const blockedSegments = [
    'ad', 'ads', 'sponsored', 'affiliate', 'affiliates', 'cart', 'checkout',
    'login', 'signin', 'sign-in', 'signup', 'sign-up', 'register', 'account',
    // Amazon's own path segment for a sponsored-product-ad click
    // redirect ("sspa" = sponsored product ads) — a real run turned up
    // several of these slipping through, since nothing else here
    // matches Amazon's naming for them.
    'sspa',
  ];
  const segments = path.split('/').filter(Boolean);
  if (segments.some((segment) => blockedSegments.includes(segment))) return false;

  const blockedSubstrings = ['advert', 'sponsor', 'affiliate', 'doubleclick', 'partner', 'utm_source', 'clickid'];
  if (blockedSubstrings.some((word) => path.includes(word) || query.includes(word))) return false;

  return true;
}

module.exports = { isHttpUrl, isSafeInternalLink };
