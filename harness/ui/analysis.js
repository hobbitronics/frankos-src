// Plain JS, no framework — talks to the main process through the
// analyzeAPI the preload script exposes. Read-only: just reads whatever
// capture.js has already saved to /baseline.

const personaActivitySummaryDiv = document.getElementById('personaActivitySummary');

const analyzeButton = document.getElementById('analyzeButton');
const analyzeStatusDiv = document.getElementById('analyzeStatus');
const analyzeResultsDiv = document.getElementById('analyzeResults');

const trackerAnalyzeButton = document.getElementById('trackerAnalyzeButton');
const trackerAnalyzeStatusDiv = document.getElementById('trackerAnalyzeStatus');
const trackerAnalyzeResultsDiv = document.getElementById('trackerAnalyzeResults');

// Cumulative, all-time totals -- not a per-run report like the baseline
// captures below, just the same running numbers the roster page already
// shows, surfaced here too since this is where "how am I doing" belongs.
async function renderPersonaActivity() {
  const stats = await window.statsAPI.getPersona();
  personaActivitySummaryDiv.textContent = '';

  addTrendLine(personaActivitySummaryDiv, `${stats.pagesVisitedAllTime.toLocaleString()} page(s) visited all-time, across every persona and The Great Confuser.`);
  addTrendLine(personaActivitySummaryDiv, `${stats.activatedPersonas.length} of ${stats.totalPersonas} personas activated.`);
  addTrendLine(personaActivitySummaryDiv, `Current activity streak: ${stats.streak === 1 ? '1 day' : `${stats.streak} days`}.`);
}
renderPersonaActivity();

function setStatusText(div, text, kind) {
  div.textContent = text;
  div.className = kind || '';
}

function trendWord(trend) {
  if (trend === 'up') return 'up ↑';
  if (trend === 'down') return 'down ↓';
  if (trend === 'steady') return 'steady →';
  return 'not enough data yet';
}

function formatMoney(value) {
  return value === null || value === undefined ? 'no price found' : `$${value.toFixed(2)}`;
}

function addTrendLine(parent, text) {
  const line = document.createElement('div');
  line.className = 'trend-line';
  line.textContent = text;
  parent.appendChild(line);
}

// Same as addTrendLine, but segments can be plain strings or
// { value } objects, which render bold -- lets a summary sentence's own
// numbers stand out without turning it into a whole separate stat tile.
function addStatLine(parent, segments) {
  const line = document.createElement('div');
  line.className = 'trend-line';
  for (const segment of segments) {
    if (typeof segment === 'string') {
      line.appendChild(document.createTextNode(segment));
    } else {
      const strong = document.createElement('strong');
      strong.textContent = segment.value;
      line.appendChild(strong);
    }
  }
  parent.appendChild(line);
}

function formatRunDate(timestamp) {
  return new Date(timestamp).toLocaleString();
}

// A short pill summarizing how much history backs up one gap -- replaces
// a dense parenthetical sentence with something scannable at a glance.
function persistenceBadge(persistence) {
  if (!persistence || persistence.runsWithData < 2) {
    return { text: 'First time seeing this', className: 'badge-new' };
  }
  if (persistence.persistent) {
    return { text: `Persistent · ${persistence.majorityCount}/${persistence.runsWithData} scans`, className: 'badge-persistent' };
  }
  return { text: `Seen in ${persistence.runsWithData} scans — not a pattern yet`, className: 'badge-tentative' };
}

// Deep-browsed product pages don't have a real, human name at capture
// time (see capture.js's `product price (${url})` label) -- this is
// purely a display fallback, the saved label itself is untouched, so a
// raw URL never has to appear as a "product name" in this window.
function prettifyLabel(label) {
  const match = /^product price \((https?:\/\/[^)]+)\)$/.exec(label);
  if (!match) return { name: label, domain: null };
  try {
    const { hostname } = new URL(match[1]);
    const domain = hostname.replace(/^www\./, '');
    const brand = domain.split('.')[0];
    return { name: `${brand.charAt(0).toUpperCase()}${brand.slice(1)} product page`, domain };
  } catch (err) {
    return { name: label, domain: null };
  }
}

// One row inside a highlight card -- "Cheapest option" or "Priciest
// option" -- or null if this particular gap didn't clear the $1 noise
// floor (analyze.js already guarantees at least one of the two rows on
// any highlight it hands over does).
function buildGapRow(kindLabel, amount, persistence) {
  if (amount === null || Math.abs(amount) < 1) return null;
  const shownReal = amount > 0;

  const row = document.createElement('div');
  row.className = 'gap-row';

  const top = document.createElement('div');
  top.className = 'gap-row-top';

  const kind = document.createElement('span');
  kind.className = 'gap-kind';
  kind.textContent = kindLabel;
  top.appendChild(kind);

  const amountEl = document.createElement('span');
  amountEl.className = `gap-amount${shownReal ? ' gap-amount-real' : ''}`;
  amountEl.textContent = `${shownReal ? '+' : '-'}$${Math.abs(amount).toFixed(2)} for the ${shownReal ? 'real' : 'fresh'} profile`;
  top.appendChild(amountEl);

  row.appendChild(top);

  const badge = persistenceBadge(persistence);
  const badgeEl = document.createElement('span');
  badgeEl.className = `badge ${badge.className}`;
  badgeEl.textContent = badge.text;
  row.appendChild(badgeEl);

  return row;
}

function buildHighlightCard(highlight) {
  const card = document.createElement('div');
  card.className = 'highlight-card';

  const { name, domain } = prettifyLabel(highlight.label);
  const header = document.createElement('div');
  header.className = 'highlight-header';
  const nameEl = document.createElement('div');
  nameEl.className = 'highlight-name';
  nameEl.textContent = name;
  header.appendChild(nameEl);
  if (domain) {
    const domainEl = document.createElement('div');
    domainEl.className = 'highlight-domain';
    domainEl.textContent = domain;
    header.appendChild(domainEl);
  }
  card.appendChild(header);

  const cheapestRow = buildGapRow('Cheapest option', highlight.cheapestGap, highlight.cheapestGapPersistence);
  if (cheapestRow) card.appendChild(cheapestRow);
  const priciestRow = buildGapRow('Priciest option', highlight.highestGap, highlight.highestGapPersistence);
  if (priciestRow) card.appendChild(priciestRow);

  if (highlight.outPath) {
    const footer = document.createElement('div');
    footer.className = 'highlight-footer';
    footer.appendChild(buildOpenReportLink(highlight.outPath));
    card.appendChild(footer);
  }

  return card;
}

// outPath is a real file under /baseline that analyze:open-report
// (main.js) checks before handing to the OS, so this never has to trust
// the path itself.
function buildOpenReportLink(outPath) {
  const link = document.createElement('button');
  link.className = 'trend-link';
  link.type = 'button';
  link.textContent = 'Open report';
  link.addEventListener('click', () => window.analyzeAPI.openReport(outPath));
  return link;
}

function buildScanRow(run) {
  const row = document.createElement('div');
  row.className = 'scan-row';

  const info = document.createElement('div');
  info.className = 'scan-row-info';
  const date = document.createElement('span');
  date.className = 'scan-row-date';
  date.textContent = formatRunDate(run.timestamp);
  info.appendChild(date);
  const count = document.createElement('span');
  count.className = 'scan-row-count';
  count.textContent = `${run.productCount} product${run.productCount === 1 ? '' : 's'}`;
  info.appendChild(count);
  row.appendChild(info);

  if (run.outPath) row.appendChild(buildOpenReportLink(run.outPath));

  return row;
}

function renderAnalysis(result) {
  analyzeResultsDiv.textContent = '';

  if (!result.products || result.products.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'trend-empty';
    empty.textContent = 'No captures in /baseline yet — run the harness first.';
    analyzeResultsDiv.appendChild(empty);
    return;
  }

  if (result.highlights && result.highlights.length > 0) {
    const highlightsItem = document.createElement('div');
    highlightsItem.className = 'trend-item';
    const heading = document.createElement('h3');
    heading.textContent = 'Highlights — real vs. fresh differences worth a look';
    highlightsItem.appendChild(heading);
    addTrendLine(
      highlightsItem,
      'A gap means your real, logged-in profile and a brand-new one were shown different prices for the same thing. Only gaps of $1 or more are shown, and patterns seen across several scans are listed first.'
    );
    const highlightsGrid = document.createElement('div');
    highlightsGrid.className = 'highlight-grid';
    for (const highlight of result.highlights) {
      highlightsGrid.appendChild(buildHighlightCard(highlight));
    }
    highlightsItem.appendChild(highlightsGrid);
    analyzeResultsDiv.appendChild(highlightsItem);
  } else {
    const noHighlights = document.createElement('div');
    noHighlights.className = 'trend-item';
    addTrendLine(noHighlights, "No real-vs-fresh differences worth flagging yet — nothing found is off by $1 or more.");
    analyzeResultsDiv.appendChild(noHighlights);
  }

  if (result.runs && result.runs.length > 0) {
    const runsItem = document.createElement('div');
    runsItem.className = 'trend-item';
    const heading = document.createElement('h3');
    heading.textContent = 'Your scans';
    runsItem.appendChild(heading);
    const scanList = document.createElement('div');
    scanList.className = 'scan-list';
    for (const run of result.runs) {
      scanList.appendChild(buildScanRow(run));
    }
    runsItem.appendChild(scanList);
    analyzeResultsDiv.appendChild(runsItem);
  }

  const details = document.createElement('details');
  details.className = 'trend-details';
  const summary = document.createElement('summary');
  summary.textContent = `Show all ${result.products.length} product(s)`;
  details.appendChild(summary);

  for (const product of result.products) {
    const item = document.createElement('div');
    item.className = 'trend-item';

    const heading = document.createElement('h3');
    heading.textContent = product.label;
    item.appendChild(heading);

    addTrendLine(item, `${product.runCount} run(s) recorded`);
    addTrendLine(item, `Latest: real ${formatMoney(product.latest.realPrice)} · fresh ${formatMoney(product.latest.freshPrice)}`);
    addTrendLine(item, `Real profile price trend: ${trendWord(product.realTrend)}`);
    addTrendLine(item, `Fresh profile price trend: ${trendWord(product.freshTrend)}`);

    const gapAmount = product.latest.gap !== null
      ? ` (latest: ${product.latest.gap >= 0 ? '+' : ''}$${product.latest.gap.toFixed(2)})`
      : '';
    addTrendLine(item, `Gap between real and fresh, positive = you're shown a higher price: ${trendWord(product.gapTrend)}${gapAmount}`);

    details.appendChild(item);
  }

  analyzeResultsDiv.appendChild(details);
}

analyzeButton.addEventListener('click', async () => {
  analyzeResultsDiv.textContent = '';
  setStatusText(analyzeStatusDiv, 'Analyzing...');
  analyzeButton.disabled = true;

  const result = await window.analyzeAPI.run();

  setStatusText(
    analyzeStatusDiv,
    `Looked at ${result.runCount} saved capture(s), as of ${new Date(result.generatedAt).toLocaleString()}.`,
    'ok'
  );
  renderAnalysis(result);

  analyzeButton.disabled = false;
});

// A tracker found only on the real profile -- same card shell as a price
// Highlight (buildHighlightCard), since both are "here's a surveillance
// signal worth your attention" findings and read as one family this way.
function buildTrackerCard(tracker) {
  const card = document.createElement('div');
  card.className = 'highlight-card';

  const header = document.createElement('div');
  header.className = 'highlight-header';
  const nameEl = document.createElement('div');
  nameEl.className = 'highlight-name';
  nameEl.textContent = tracker.company;
  header.appendChild(nameEl);
  const domainEl = document.createElement('div');
  domainEl.className = 'highlight-domain';
  domainEl.textContent = tracker.domain;
  header.appendChild(domainEl);
  card.appendChild(header);

  const row = document.createElement('div');
  row.className = 'gap-row';
  const top = document.createElement('div');
  top.className = 'gap-row-top';
  const kind = document.createElement('span');
  kind.className = 'gap-kind';
  kind.textContent = 'Seen on your real profile';
  top.appendChild(kind);
  const countEl = document.createElement('span');
  countEl.className = 'gap-amount gap-amount-real';
  countEl.textContent = `${tracker.realCount} time${tracker.realCount === 1 ? '' : 's'}`;
  top.appendChild(countEl);
  row.appendChild(top);
  const badge = document.createElement('span');
  badge.className = 'badge badge-tentative';
  badge.textContent = tracker.category;
  row.appendChild(badge);
  card.appendChild(row);

  if (tracker.description) {
    const note = document.createElement('div');
    note.className = 'highlight-note';
    note.textContent = tracker.description;
    card.appendChild(note);
  }

  return card;
}

// One row of "name on the left, a number on the right, an optional note
// underneath" -- shared shape for both the persona-weight list and the
// category breakdown below, since they're the same kind of small table
// even though the numbers mean different things.
function buildInfoRow(name, value, note) {
  const row = document.createElement('div');
  row.className = 'info-row';

  const top = document.createElement('div');
  top.className = 'info-row-top';
  const nameEl = document.createElement('span');
  nameEl.className = 'info-name';
  nameEl.textContent = name;
  top.appendChild(nameEl);
  const valueEl = document.createElement('span');
  valueEl.className = 'info-value';
  valueEl.textContent = value;
  top.appendChild(valueEl);
  row.appendChild(top);

  if (note) {
    const noteEl = document.createElement('div');
    noteEl.className = 'info-note';
    noteEl.textContent = note;
    row.appendChild(noteEl);
  }

  return row;
}

function renderTrackerAnalysis(result) {
  trackerAnalyzeResultsDiv.textContent = '';

  if (result.uniqueTrackerCount === 0) {
    const empty = document.createElement('div');
    empty.className = 'trend-empty';
    empty.textContent = 'No tracker data yet — run the harness with "Include third-party tracker labels" turned on.';
    trackerAnalyzeResultsDiv.appendChild(empty);
    return;
  }

  const summary = document.createElement('div');
  summary.className = 'trend-item';
  const summaryHeading = document.createElement('h3');
  summaryHeading.textContent = 'Summary';
  summary.appendChild(summaryHeading);
  addStatLine(summary, [{ value: result.uniqueTrackerCount }, ' distinct tracker(s) seen across ', { value: result.runCount }, ' scan(s)']);
  addStatLine(summary, [
    'Average trackers per page (real profile): ',
    { value: result.latestAvgTrackersPerPage !== null ? result.latestAvgTrackersPerPage.toFixed(1) : 'no data' },
    ` — trend: ${trendWord(result.avgTrackersPerPageTrend)}`,
  ]);
  trackerAnalyzeResultsDiv.appendChild(summary);

  if (result.realOnlyTrackers.length > 0) {
    const realOnly = document.createElement('div');
    realOnly.className = 'trend-item';
    const heading = document.createElement('h3');
    heading.textContent = 'Trackers seen only on your real profile';
    realOnly.appendChild(heading);
    addTrendLine(
      realOnly,
      "These showed up while logged in, but never on the fresh throwaway profile — a sign they're recognizing you specifically."
    );
    const trackerGrid = document.createElement('div');
    trackerGrid.className = 'highlight-grid';
    for (const tracker of result.realOnlyTrackers) {
      trackerGrid.appendChild(buildTrackerCard(tracker));
    }
    realOnly.appendChild(trackerGrid);
    trackerAnalyzeResultsDiv.appendChild(realOnly);
  }

  if (result.personaWeights && result.personaWeights.length > 0) {
    const weights = document.createElement('div');
    weights.className = 'trend-item';
    const heading = document.createElement('h3');
    heading.textContent = 'Which personas this favors right now';
    weights.appendChild(heading);
    addTrendLine(
      weights,
      "Persona picks (and the Confuser's page order) lean toward whichever personas' pages have shown the trackers above — weight 1 is the baseline, higher means more likely to be picked. Every persona always keeps some chance; none are ever ruled out."
    );
    // Most personas sit at the baseline weight until something starts
    // overlapping -- showing all 20 as one list is 19 identical "Weight
    // 1" rows around whichever ones actually changed. Surface only the
    // boosted ones by default and tuck the rest behind a "show all," the
    // same pattern this page already uses for "Show all N products."
    const boosted = result.personaWeights.filter((persona) => persona.weight > 1);
    const baseline = result.personaWeights.filter((persona) => persona.weight <= 1);

    if (boosted.length > 0) {
      const boostedList = document.createElement('div');
      boostedList.className = 'info-list';
      for (const persona of boosted) {
        const overlapNote = persona.overlapDomains.length > 0 ? `Overlaps: ${persona.overlapDomains.join(', ')}` : null;
        boostedList.appendChild(buildInfoRow(persona.name, `Weight ${persona.weight}`, overlapNote));
      }
      weights.appendChild(boostedList);
    } else {
      addTrendLine(weights, 'No persona is favored yet — every persona is still at the baseline weight.');
    }

    if (baseline.length > 0) {
      const baselineDetails = document.createElement('details');
      baselineDetails.className = 'trend-details';
      const baselineSummary = document.createElement('summary');
      baselineSummary.textContent = `Show ${baseline.length} more at baseline weight`;
      baselineDetails.appendChild(baselineSummary);
      const baselineList = document.createElement('div');
      baselineList.className = 'info-list';
      for (const persona of baseline) {
        baselineList.appendChild(buildInfoRow(persona.name, `Weight ${persona.weight}`, null));
      }
      baselineDetails.appendChild(baselineList);
      weights.appendChild(baselineDetails);
    }
    trackerAnalyzeResultsDiv.appendChild(weights);
  }

  const details = document.createElement('details');
  details.className = 'trend-details';
  const detailsSummary = document.createElement('summary');
  detailsSummary.textContent = `Show all ${result.categoryBreakdown.length} categor${result.categoryBreakdown.length === 1 ? 'y' : 'ies'}`;
  details.appendChild(detailsSummary);

  const categories = document.createElement('div');
  categories.className = 'trend-item';
  const catHeading = document.createElement('h3');
  catHeading.textContent = 'By category';
  categories.appendChild(catHeading);
  const categoryList = document.createElement('div');
  categoryList.className = 'info-list';
  for (const category of result.categoryBreakdown) {
    categoryList.appendChild(buildInfoRow(category.category, `Real ${category.realCount} · Fresh ${category.freshCount}`, category.description));
  }
  categories.appendChild(categoryList);
  details.appendChild(categories);
  trackerAnalyzeResultsDiv.appendChild(details);
}

trackerAnalyzeButton.addEventListener('click', async () => {
  trackerAnalyzeResultsDiv.textContent = '';
  setStatusText(trackerAnalyzeStatusDiv, 'Analyzing...');
  trackerAnalyzeButton.disabled = true;

  const result = await window.analyzeAPI.runTrackers();

  setStatusText(
    trackerAnalyzeStatusDiv,
    `Looked at ${result.runCount} saved capture(s), as of ${new Date(result.generatedAt).toLocaleString()}.`,
    'ok'
  );
  renderTrackerAnalysis(result);

  trackerAnalyzeButton.disabled = false;
});
