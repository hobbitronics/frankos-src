// Where "Send to Frank" (on the Catch AI Pricers page) and "Send
// feedback" deliver AI-pricer catches (domain names and a count, nothing
// else) and feedback/bug reports. This is the shared, shipped-with-the-app
// default — one Google Sheet that every operator's FrankOS reports back
// to, so feedback actually reaches the developer without each person
// having to set up their own Apps Script deployment first.
//
// frank-submit-config.local.js, in FrankOS's own user-data directory
// (gitignored when it's still sitting in this source tree; see
// lib/app-paths.js), can still override this — e.g. to point a local dev
// build at a scratch sheet instead of the real one — but nobody needs to
// touch it for Send Feedback or Report AI Pricers to just work.
//
// frankSubmitSecret is sent with every submission and checked by the
// Apps Script before it writes anything (see
// frank-submit-apps-script.gs.example) — it has to match the SHARED_SECRET
// constant in whatever script is actually deployed at frankSubmitUrl.
// It's committed here in plain text, and it also ships inside every
// packaged FrankOS install (electron-builder.yml's files list has no
// exclusion for this file) — so it's not just readable by anyone with
// repo access, it's extractable from the public installer itself. Its
// only real job is blocking a low-effort scraper who only has the bare
// URL (a screenshot, a shared log, a proxy history) from posting junk;
// it was never meant to withstand someone deliberately unpacking the
// app, and that's an accepted, low-stakes tradeoff — a leaked value can
// post spam rows to the shared feedback sheet (rate-limited to 20/min
// by the Apps Script), nothing more.
const config = {
  frankSubmitUrl: 'https://script.google.com/a/macros/christheproducer.com/s/AKfycbyZrxyCRkmRBMn-JussCsGi8QwvMvqnXjmdQ4gX4QU7ypzOemNGeQBH7jeRYun4EEuqPg/exec',
  frankSubmitSecret: '1d3409a245528c18a2872a04a3b2efba',
};

const { userDataPath } = require('../lib/app-paths');
let localConfig = {};
try {
  localConfig = require(userDataPath('harness', 'frank-submit-config.local.js'));
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND') throw err;
}

module.exports = { ...config, ...localConfig };
