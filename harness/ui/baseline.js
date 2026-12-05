// Fires the scan and immediately heads back to the home page, rather
// than waiting here — the home page's hero shows the live log and picks
// up the result itself via harnessAPI.onDone, however long the scan
// actually takes. See renderer.js.
//
// Before any of that, though, this awaits a quick harness:precheck --
// Chrome running, or no profile configured yet, fail instantly, and if
// this page navigated away first, harness:run's own error broadcast
// arrives before index.html has even finished loading and registering
// its listener, so the error is silently lost and the scan tile just
// spins forever. Checking here, on the page the operator is still
// looking at, means that error has somewhere to actually show up.
const runButton = document.getElementById('runButton');
const saveReportCheckbox = document.getElementById('saveReport');
const precheckStatusDiv = document.getElementById('precheckStatus');

runButton.addEventListener('click', async () => {
  precheckStatusDiv.textContent = '';
  precheckStatusDiv.className = '';
  runButton.disabled = true;

  const formValues = {
    useDefaultUrls: true,
    customUrls: [],
    saveReport: saveReportCheckbox.checked,
  };
  const precheck = await window.harnessAPI.precheck(formValues);
  if (!precheck.ok) {
    precheckStatusDiv.textContent = precheck.error;
    precheckStatusDiv.className = 'error';
    runButton.disabled = false;
    return;
  }

  window.harnessAPI.run(formValues);
  window.location.href = 'index.html?activity=baseline';
});
