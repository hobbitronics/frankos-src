// Keep this list in sync with FRANKPOINTS_RANKS in renderer.js -- this
// is the only other page that needs it, so it's duplicated here rather
// than pulled in as a shared file.
const FRANKPOINTS_RANKS = [
  { threshold: 0, title: 'Rising Static' },
  { threshold: 1500, title: 'Youanon' },
  { threshold: 3750, title: 'Someone In The Iron Mask' },
  { threshold: 7500, title: 'Datawraith' },
  { threshold: 15000, title: 'Professor Neverclocked' },
  { threshold: 30000, title: "Broker's Devastation" },
];

const rankLadderDiv = document.getElementById('rankLadder');
const scanStreakBadge = document.getElementById('scanStreakBadge');
const aiPricersSummaryDiv = document.getElementById('aiPricersSummary');
const aiPricersCard = document.getElementById('aiPricersCard');
const frankCatchSummaryDiv = document.getElementById('frankCatchSummary');
const sendToFrankButton = document.getElementById('sendToFrankButton');
const frankSendStatusDiv = document.getElementById('frankSendStatus');
const feedbackCard = document.getElementById('feedbackCard');
const feedbackMessageTextarea = document.getElementById('feedbackMessage');
const sendFeedbackButton = document.getElementById('sendFeedbackButton');
const feedbackStatusDiv = document.getElementById('feedbackStatus');

function setStatusText(div, text, kind) {
  div.textContent = text;
  div.className = kind || '';
}

function streakText(streak) {
  if (streak <= 0) return 'no streak yet';
  if (streak === 1) return '1 day streak';
  return `${streak} day streak`;
}

function renderStreakBadge(badgeEl, streak) {
  badgeEl.textContent = streakText(streak);
  badgeEl.classList.toggle('active', streak > 0);
}

// Lifetime, deduped-by-domain count of sites caught loading a
// personalization/dynamic-pricing script during a scan (see
// surveillance-stats.js) -- a real signal read out of the page's own
// code, not a guess.
function renderAiPricersSummary(stats) {
  aiPricersSummaryDiv.textContent =
    stats.count > 0
      ? `${stats.count} AI-pricer domain(s) caught: ${stats.flaggedDomains.join(', ')}`
      : 'No AI-pricer catches yet.';
}

function renderRankLadder(totalPoints) {
  rankLadderDiv.innerHTML = FRANKPOINTS_RANKS.map((rank, i) => {
    const reached = totalPoints >= rank.threshold;
    const next = FRANKPOINTS_RANKS[i + 1];
    const isCurrent = reached && (!next || totalPoints < next.threshold);

    let status;
    if (isCurrent) status = 'Current rank';
    else if (reached) status = '✓ Reached';
    else status = `🔒 ${(rank.threshold - totalPoints).toLocaleString()} pts to go`;

    // The name of a rank you haven't reached yet is part of what
    // unlocking it reveals -- show ??? in its place until then, same
    // as a locked persona's name stays hidden on the roster.
    const title = reached ? rank.title : '???';

    return `
      <div class="rank-row ${isCurrent ? 'current' : ''} ${reached ? 'reached' : 'locked'}">
        <span class="rank-title">${title}</span>
        <span class="rank-points">${rank.threshold.toLocaleString()} pts</span>
        <span class="rank-status">${status}</span>
      </div>
    `;
  }).join('');
}

function buildPriceRow(kindLabel, price) {
  const row = document.createElement('div');
  row.className = 'gap-row';
  const top = document.createElement('div');
  top.className = 'gap-row-top';
  const kind = document.createElement('span');
  kind.className = 'gap-kind';
  kind.textContent = kindLabel;
  top.appendChild(kind);
  const amount = document.createElement('span');
  amount.className = 'gap-amount';
  amount.textContent = `$${price.toFixed(2)}`;
  top.appendChild(amount);
  row.appendChild(top);
  return row;
}

// One card per caught domain -- same .highlight-card family as
// analysis.js's price-gap and tracker cards, since a caught AI pricer is
// the same kind of "here's a surveillance signal" finding as those two.
// reason is null for a domain caught before this was recorded, so an old
// catch just shows its bare domain name instead of a broken card.
function buildSurveillanceCard(domain, reason) {
  const card = document.createElement('div');
  card.className = 'highlight-card';

  const header = document.createElement('div');
  header.className = 'highlight-header';
  const nameEl = document.createElement('div');
  nameEl.className = 'highlight-name';
  nameEl.textContent = domain;
  header.appendChild(nameEl);
  card.appendChild(header);

  if (!reason) {
    const note = document.createElement('div');
    note.className = 'highlight-note';
    note.textContent = 'Caught before FrankOS started recording why.';
    card.appendChild(note);
    return card;
  }

  // Real and fresh each get their own row rather than cramming both
  // dollar amounts onto one line -- with a domain and a price on each
  // side, one combined line was wrapping mid-number in a narrow card.
  if (reason.realPrice != null) card.appendChild(buildPriceRow('Real profile', reason.realPrice));
  if (reason.freshPrice != null) card.appendChild(buildPriceRow('Fresh profile', reason.freshPrice));

  // The rest of the signals that can fire alongside (or instead of) a
  // price gap -- each its own small pill instead of another clause
  // tacked onto one long sentence.
  const tags = [];
  if (reason.trackers && reason.trackers.length > 0) {
    tags.push(`Dynamic-pricing script: ${reason.trackers.join(', ')}`);
  }
  if (reason.signals && reason.signals.includes('cookie_varies')) {
    tags.push('Response varies by cookie');
  }
  if (reason.structuredPrice != null && reason.renderedPrice != null) {
    tags.push(`Listed $${reason.structuredPrice.toFixed(2)}, showed $${reason.renderedPrice.toFixed(2)}`);
  }
  if (tags.length > 0) {
    const tagRow = document.createElement('div');
    tagRow.className = 'badge-row';
    for (const text of tags) {
      const badge = document.createElement('span');
      badge.className = 'badge badge-tentative';
      badge.textContent = text;
      tagRow.appendChild(badge);
    }
    card.appendChild(tagRow);
  }

  return card;
}

// Both the AI-pricers report and Send feedback share the same
// submission link (harness/frank-submit-config.local.js) -- both cards
// stay hidden until that's actually set up.
function renderAiPricersCard(frankStatus, surveillanceStats) {
  if (!frankStatus.configured) return;
  aiPricersCard.style.display = '';
  frankCatchSummaryDiv.textContent = '';

  if (surveillanceStats.count === 0) {
    frankCatchSummaryDiv.textContent = 'No AI-pricer catches yet -- run Catch AI Pricers to find some.';
    sendToFrankButton.style.display = 'none';
    return;
  }

  const reasons = surveillanceStats.reasons || {};
  const countLine = document.createElement('div');
  countLine.className = 'trend-line';
  countLine.textContent = `${surveillanceStats.count} AI-pricer domain(s) caught:`;
  frankCatchSummaryDiv.appendChild(countLine);

  const grid = document.createElement('div');
  grid.className = 'highlight-grid';
  for (const domain of surveillanceStats.flaggedDomains) {
    grid.appendChild(buildSurveillanceCard(domain, reasons[domain]));
  }
  frankCatchSummaryDiv.appendChild(grid);

  sendToFrankButton.style.display = '';
}

sendToFrankButton.addEventListener('click', async () => {
  sendToFrankButton.disabled = true;
  sendToFrankButton.textContent = 'Sending...';

  const result = await window.frankAPI.submit();

  sendToFrankButton.disabled = false;
  sendToFrankButton.textContent = 'Report AI pricers to Frank';
  if (result.ok && result.pointsEarned > 0) {
    setStatusText(frankSendStatusDiv, `Sent ${result.count} domain(s) to Frank. Thank you! +${result.pointsEarned} FrankPoints.`, 'ok');
  } else if (result.ok) {
    setStatusText(frankSendStatusDiv, `Sent ${result.count} domain(s) to Frank. Thank you! (Already credited -- no new points this time.)`, 'ok');
  } else {
    setStatusText(frankSendStatusDiv, `Error: ${result.error}`, 'error');
  }
});

sendFeedbackButton.addEventListener('click', async () => {
  const message = feedbackMessageTextarea.value.trim();
  if (!message) {
    setStatusText(feedbackStatusDiv, 'Type something first.', 'error');
    return;
  }

  sendFeedbackButton.disabled = true;
  sendFeedbackButton.textContent = 'Sending...';

  const result = await window.frankAPI.submitFeedback(message);

  sendFeedbackButton.disabled = false;
  sendFeedbackButton.textContent = 'Send feedback';
  if (result.ok) {
    feedbackMessageTextarea.value = '';
    setStatusText(feedbackStatusDiv, 'Sent. Thank you!', 'ok');
  } else {
    setStatusText(feedbackStatusDiv, `Error: ${result.error}`, 'error');
  }
});

async function render() {
  const [unlock, baselineStats, surveillanceStats, frankStatus] = await Promise.all([
    window.unlockAPI.getStatus(),
    window.statsAPI.getBaseline(),
    window.statsAPI.getSurveillance(),
    window.frankAPI.getStatus(),
  ]);

  renderRankLadder(unlock.totalPoints);
  renderStreakBadge(scanStreakBadge, baselineStats.streak);
  renderAiPricersSummary(surveillanceStats);
  renderAiPricersCard(frankStatus, surveillanceStats);
  if (frankStatus.configured) feedbackCard.style.display = '';
}

render();
