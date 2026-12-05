// Plain JS, no framework — talks to the main process through the
// setupAPI and autorunAPI the preload script exposes.

const profileDirInput = document.getElementById('profileDir');
const profileDirNameInput = document.getElementById('profileDirName');
const saveButton = document.getElementById('saveButton');
const saveStatusDiv = document.getElementById('saveStatus');
const setupSuccessDiv = document.getElementById('setupSuccess');
const autorunCheckbox = document.getElementById('autorunEnabled');
const runsPerDayRadios = document.querySelectorAll('input[name="runsPerDay"]');

function setStatusText(div, text, kind) {
  div.textContent = text;
  div.className = kind || '';
}

window.setupAPI.getDefaults().then((defaults) => {
  profileDirInput.value = defaults.chromeProfileDir;
  profileDirNameInput.value = defaults.chromeProfileDirectoryName;
});

saveButton.addEventListener('click', async () => {
  setStatusText(saveStatusDiv, '');
  setupSuccessDiv.style.display = 'none';

  const chromeProfileDir = profileDirInput.value.trim();
  if (!chromeProfileDir) {
    setStatusText(saveStatusDiv, 'Chrome profile folder is required.', 'error');
    return;
  }

  const result = await window.setupAPI.save({
    chromeProfileDir,
    chromeProfileDirectoryName: profileDirNameInput.value.trim() || 'Default',
  });

  if (result.ok) {
    setStatusText(saveStatusDiv, '');
    setupSuccessDiv.style.display = 'block';
  } else {
    setStatusText(saveStatusDiv, `Error: ${result.error}`, 'error');
  }
});

// Background Mode's two settings are independent of The Confuser's
// button — they belong to the separate background engine
// (engine/main.js), which runs one randomly-picked persona at a time
// while the computer sits idle. The checkbox turns it on or off (off by
// default); the 2x / 5x / 10x / 98x choice is how many of those runs it
// may do in one day.
function showAutorunSettings(status) {
  autorunCheckbox.checked = status.enabled;
  runsPerDayRadios.forEach((radio) => {
    radio.checked = Number(radio.value) === status.runsPerDay;
    // The number only means something while Background Mode is on.
    radio.disabled = !status.enabled;
  });
}

autorunCheckbox.addEventListener('change', async () => {
  showAutorunSettings(await window.autorunAPI.setEnabled(autorunCheckbox.checked));
});

runsPerDayRadios.forEach((radio) => {
  radio.addEventListener('change', async () => {
    showAutorunSettings(await window.autorunAPI.setRunsPerDay(Number(radio.value)));
  });
});

window.autorunAPI.getStatus().then(showAutorunSettings).catch((err) => {
  setStatusText(saveStatusDiv, `Could not load Background Mode settings: ${err.message}`, 'error');
});
