// Soft-weights persona/page selection toward whichever pages have shown
// trackers that the harness's own real-vs-fresh measurements say are
// actually watching this household -- closing the loop between:
//
//   engine/persona-tracker-observations.json  (lib/persona-runtime.js,
//     phase 1) -- which known trackers showed up on each page a persona
//     actually visited.
//
//   harness/priority-trackers.json  (harness/analyze.js, phase 2) --
//     which known trackers only ever showed up on the operator's real,
//     logged-in profile, never the fresh throwaway one.
//
// Both are read straight off disk with plain fs, never required as code,
// so reading harness-produced data here doesn't cross CLAUDE.md's rule
// that the harness is never imported by the engine.
//
// The weighting is deliberately soft, per the operator's own choice when
// this was scoped: every persona/page keeps some chance of being picked
// no matter its overlap count, and one heavily-tracked page can't
// dominate selection -- see MAX_OVERLAP_BONUS below. A cold start (either
// file missing, or nothing overlaps yet) isn't a special case to code
// around: everything just gets a weight of 1, which is today's plain-
// random behavior.

const fs = require('fs');
const { userDataPath } = require('./app-paths');

const PRIORITY_TRACKERS_FILE = userDataPath('harness', 'priority-trackers.json');
const OBSERVATIONS_FILE = userDataPath('engine', 'persona-tracker-observations.json');

// Caps how much one heavily-tracked persona/page can outweigh everything
// else -- an overlap of 5 known-watching trackers gets the same bonus as
// an overlap of 50, so this stays a lean toward the pages that matter
// more rather than a lock-in on just a few of them.
const MAX_OVERLAP_BONUS = 5;

function loadPriorityDomains() {
  try {
    const data = JSON.parse(fs.readFileSync(PRIORITY_TRACKERS_FILE, 'utf8'));
    return new Set(Array.isArray(data.domains) ? data.domains : []);
  } catch (err) {
    // No priority-trackers.json yet -- the harness's Trackers tab has
    // never been run. Nothing to weight toward yet.
    return new Set();
  }
}

function loadObservations() {
  try {
    return JSON.parse(fs.readFileSync(OBSERVATIONS_FILE, 'utf8'));
  } catch (err) {
    // No observations yet -- no persona has visited a page since phase 1
    // started recording them.
    return {};
  }
}

// Which priority trackers have shown up anywhere across the given file's
// own observed URLs -- each one counted once even if it showed up on
// several of that persona's pages, so a persona with one page hit by 5
// priority trackers doesn't outscore a persona with 5 different pages
// each hit by a different one.
function overlappingDomains(fileObservations, priorityDomains) {
  const seen = new Set();
  if (!fileObservations || priorityDomains.size === 0) return seen;
  for (const domains of Object.values(fileObservations)) {
    for (const domain of domains) {
      if (priorityDomains.has(domain)) seen.add(domain);
    }
  }
  return seen;
}

function weightFromOverlap(count) {
  return 1 + Math.min(count, MAX_OVERLAP_BONUS);
}

// Weight for picking a whole persona (engine/main.js's idle-triggered
// pick) -- based on every priority tracker seen anywhere across that
// persona's own observed URLs combined. Pass a pre-loaded
// {priorityDomains, observations} when weighing many personas in one go
// (e.g. building a whole queue) so each one doesn't re-read both files
// off disk.
function personaWeight(file, { priorityDomains, observations } = {}) {
  const domains = priorityDomains || loadPriorityDomains();
  const obs = observations || loadObservations();
  return weightFromOverlap(overlappingDomains(obs[file], domains).size);
}

// Same weight personaWeight() computes, plus which specific priority
// trackers actually overlapped -- so the harness's Trackers tab can show
// the operator not just a number but why a persona is favored.
function personaPriorityDetail(file, { priorityDomains, observations } = {}) {
  const domains = priorityDomains || loadPriorityDomains();
  const obs = observations || loadObservations();
  const overlapDomains = [...overlappingDomains(obs[file], domains)];
  return { weight: weightFromOverlap(overlapDomains.length), overlapDomains };
}

// Weight for picking one specific persona URL (the Confuser's queue) --
// based only on what's been observed on that one URL, not the rest of its
// persona's list.
function urlWeight(file, url, { priorityDomains, observations } = {}) {
  const domains = priorityDomains || loadPriorityDomains();
  const obs = observations || loadObservations();
  const seenDomains = (obs[file] && obs[file][url]) || [];
  const count = seenDomains.filter((domain) => domains.has(domain)).length;
  return weightFromOverlap(count);
}

// Picks one item from `items` at random, weighted by `weightFn(item)` --
// every item keeps some chance of being picked (see MAX_OVERLAP_BONUS
// above); this only leans the odds, it never rules anything out.
function weightedRandomPick(items, weightFn) {
  const weights = items.map(weightFn);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll < 0) return items[i];
  }
  return items[items.length - 1];
}

// Produces one full ordering of `items`, weighted by `weightFn(item)` --
// picks one at a time without replacement, so every item still ends up
// somewhere in the result (nothing is dropped), but higher-weighted items
// tend to land earlier. Used in place of a plain shuffle for the
// Confuser's queue, so a run that gets cut short (the daily session cap,
// the operator cancelling) is more likely to have already reached the
// pages that matter more.
function weightedShuffle(items, weightFn) {
  const remaining = [...items];
  const result = [];
  while (remaining.length > 0) {
    const picked = weightedRandomPick(remaining, weightFn);
    remaining.splice(remaining.indexOf(picked), 1);
    result.push(picked);
  }
  return result;
}

// How many of a persona's own URLs to actually visit in one run -- a
// random amount in this range, not the whole list and not a fixed count
// either, so neither which URLs run nor how many of them is the same
// from one run to the next. Used by both a solo persona session
// (lib/persona-runtime.js) and the Confuser's queue building
// (harness/ui/main.js), so neither path always sends out the exact same
// traffic.
const MIN_URLS_PER_SESSION = 5;
const MAX_URLS_PER_SESSION = 8;

// Picks that many of `urls` (or all of them, if the list is smaller than
// MIN_URLS_PER_SESSION) to actually visit, weighted the same way
// urlWeight() weighs anything else -- leaning toward URLs that have
// shown trackers the harness's own measurements say are actually
// watching this household, without ever ruling any URL out entirely.
function pickSessionUrls(urls, file, { priorityDomains, observations } = {}) {
  const domains = priorityDomains || loadPriorityDomains();
  const obs = observations || loadObservations();
  const count = Math.min(
    urls.length,
    MIN_URLS_PER_SESSION + Math.floor(Math.random() * (MAX_URLS_PER_SESSION - MIN_URLS_PER_SESSION + 1))
  );
  const ordered = weightedShuffle(urls, (url) => urlWeight(file, url, { priorityDomains: domains, observations: obs }));
  return ordered.slice(0, count);
}

module.exports = {
  loadPriorityDomains,
  loadObservations,
  personaWeight,
  personaPriorityDetail,
  urlWeight,
  weightedRandomPick,
  weightedShuffle,
  pickSessionUrls,
  MIN_URLS_PER_SESSION,
  MAX_URLS_PER_SESSION,
};
