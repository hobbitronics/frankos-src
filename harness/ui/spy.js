// Same fire-and-forget pattern as baseline.js, and the same
// harness:precheck await in front of it -- see the comment there for why
// a Chrome-running/no-profile error needs to be caught before navigating
// away, not just left to harness:run's own (too-late-to-catch) broadcast.
const runButton = document.getElementById('runButton');
const saveReportCheckbox = document.getElementById('saveReport');
const customUrlsTextarea = document.getElementById('customUrls');
const precheckStatusDiv = document.getElementById('precheckStatus');

runButton.addEventListener('click', async () => {
  precheckStatusDiv.textContent = '';
  precheckStatusDiv.className = '';
  runButton.disabled = true;

  const customUrls = customUrlsTextarea.value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const formValues = {
    useDefaultUrls: false,
    customUrls,
    saveReport: saveReportCheckbox.checked,
  };

  // The URLs go to precheck too, so a typo like a missing https:// shows
  // up here instead of being lost after navigating away.
  const precheck = await window.harnessAPI.precheck(formValues);
  if (!precheck.ok) {
    precheckStatusDiv.textContent = precheck.error;
    precheckStatusDiv.className = 'error';
    runButton.disabled = false;
    return;
  }

  window.harnessAPI.run(formValues);
  window.location.href = 'index.html?activity=spy';
});
