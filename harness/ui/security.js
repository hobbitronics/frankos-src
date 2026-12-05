const path = require('path');
const fs = require('fs');
const { fileURLToPath } = require('url');
const { isHttpUrl } = require('../../lib/safe-links');

const pages = new Set([
  'about.html', 'analysis.html', 'baseline.html', 'index.html',
  'privacy.html', 'progress.html', 'settings.html', 'spy.html',
].map((name) => path.join(__dirname, name)));

function isAppPage(url) {
  try {
    return pages.has(fileURLToPath(new URL(url)));
  } catch (err) {
    return false;
  }
}

// Keeps the window on the bundled app pages: in-page navigation anywhere
// else is cancelled, and no new Electron window is ever opened. A
// target="_blank" link to an https: page (the footer's "Support FrankOS")
// is handed to openExternal, i.e. the operator's real browser, when the
// caller supplies one. will-navigate only fires for navigations the page
// starts, so the main process's own loadFile() calls are unaffected.
function protectWindow(window, { openExternal } = {}) {
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAppPage(url)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({ url } = {}) => {
    if (openExternal && isHttpUrl(url) && new URL(url).protocol === 'https:') openExternal(url);
    return { action: 'deny' };
  });
}

function resolveReportPath(baseDir, requestedPath) {
  try {
    const root = fs.realpathSync(baseDir);
    const report = fs.realpathSync(String(requestedPath || ''));
    if (path.dirname(report) !== root || path.extname(report) !== '.txt' || !fs.statSync(report).isFile()) return null;
    return report;
  } catch (err) {
    return null;
  }
}

module.exports = { isAppPage, protectWindow, resolveReportPath };