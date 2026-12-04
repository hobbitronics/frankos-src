// Persists changes to a persona's REAL_URLS list -- a discovered URL
// added (lib/persona-discovery.js), a manually-added one (the harness
// window's "Add a URL"), a dead one dropped after 3 strikes
// (lib/persona-url-health.js) -- separately from the persona's own
// engine/*-session.js file, which stays exactly as shipped.
//
// Why: those three call sites used to rewrite REAL_URLS directly inside
// the persona's own source file. That only works when the file is
// sitting on a real, writable filesystem, which is true in development
// but not once this ships -- packaged, engine/ lives inside app.asar
// (read-only at runtime; electron-builder.yml doesn't unpack it), and
// even if it weren't, writing into the installed app's own bundle would
// invalidate a code signature and get silently overwritten by the very
// next auto-update anyway. So the shipped file is left untouched, and
// every change since gets tracked here instead -- the same userData-
// JSON pattern this app already uses for persona-stats.json,
// persona-url-failures.json, and persona-removed-since-add.json -- then
// folded back onto that file's own REAL_URLS every time it loads
// (applyUrlOverrides, called once from each engine/*-session.js, right
// after it defines its own REAL_URLS).

const fs = require('fs');
const { userDataPath } = require('./app-paths');

// However a persona's effective list grows -- a manual "Add a URL", or a
// persona discovering one on its own -- it never grows past this many.
// Accumulated history is still the point (see CLAUDE.md's locked
// decisions), so this isn't a cleanup; it's a ceiling on how large any
// one list gets.
const MAX_REAL_URLS = 50;

const OVERRIDES_FILE = userDataPath('engine', 'persona-url-overrides.json');

function loadOverrides() {
  try {
    return JSON.parse(fs.readFileSync(OVERRIDES_FILE, 'utf8'));
  } catch (err) {
    return {};
  }
}

function saveOverrides(overrides) {
  fs.writeFileSync(OVERRIDES_FILE, JSON.stringify(overrides, null, 2));
}

function entryFor(overrides, file) {
  return overrides[file] || { added: [], removed: [] };
}

// Called once, right after a persona file defines its own baseline
// REAL_URLS, to fold in whatever's changed since -- so REAL_URLS (and
// anything pointing at it, like ACTIVE_URLS) reflects the persona's
// real, current list from the moment the file is first required.
// Mutates the array in place rather than returning a new one, so an
// existing `const ACTIVE_URLS = REAL_URLS` still ends up pointing at
// the live list once this returns.
function applyUrlOverrides(file, realUrls) {
  const { added, removed } = entryFor(loadOverrides(), file);
  for (const url of removed) {
    const index = realUrls.indexOf(url);
    if (index !== -1) realUrls.splice(index, 1);
  }
  for (const url of added) {
    if (!realUrls.includes(url)) realUrls.push(url);
  }
}

// Adds `url` to `file`'s persona list -- both `realUrls` itself (pushed
// directly, so it's live immediately) and this persona's own override
// record, so it survives a restart. Returns null without changing
// anything if `url` is already in the list. Otherwise caps the list at
// MAX_REAL_URLS by evicting from the front -- baseline entries first,
// since they're always older than anything discovered or added since,
// the same "oldest goes first" rule the list rewriting this replaces
// already had -- and returns whichever URL(s) got evicted (usually
// none, or just the one at the front), purely for the caller to log,
// since realUrls has already had them removed by the time this returns.
function addOverrideUrl(file, url, realUrls) {
  if (realUrls.includes(url)) return null;

  const overrides = loadOverrides();
  const entry = entryFor(overrides, file);
  entry.added.push(url);
  entry.removed = entry.removed.filter((removedUrl) => removedUrl !== url);
  realUrls.push(url);

  const evicted = [];
  while (realUrls.length > MAX_REAL_URLS) {
    const oldest = realUrls.shift();
    evicted.push(oldest);
    if (entry.added.includes(oldest)) {
      entry.added = entry.added.filter((addedUrl) => addedUrl !== oldest);
    } else if (!entry.removed.includes(oldest)) {
      entry.removed.push(oldest);
    }
  }

  overrides[file] = entry;
  saveOverrides(overrides);
  return evicted;
}

// Persists that `url` was removed from `file`'s list (a dead link, 3
// strikes) -- the caller already splices its own in-memory copy based
// on this same signal, so this only has to record the fact for next
// launch. Two cases: `url` was one of the persona's original, shipped
// URLs (goes on `removed`, so applyUrlOverrides keeps filtering it back
// out every time this persona file loads from here on), or it was
// itself a previously-discovered/added one (just comes back off
// `added` -- it was never in the shipped file's REAL_URLS to filter out
// in the first place).
function removeOverrideUrl(file, url) {
  const overrides = loadOverrides();
  const entry = entryFor(overrides, file);
  if (entry.added.includes(url)) {
    entry.added = entry.added.filter((addedUrl) => addedUrl !== url);
  } else if (!entry.removed.includes(url)) {
    entry.removed.push(url);
  }
  overrides[file] = entry;
  saveOverrides(overrides);
}

module.exports = { MAX_REAL_URLS, applyUrlOverrides, addOverrideUrl, removeOverrideUrl };
