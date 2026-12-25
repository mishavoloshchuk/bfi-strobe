const form = document.getElementById("settings");
const { enabled, visible, total, fullPage, compensate, sync, darkLevel } = form.elements;
const { steady, animate, maxSpeed, pitch } = form.elements;
const totalFields = document.getElementById("total-fields");
const darkValue = document.getElementById("dark-value");
const speedValue = document.getElementById("speed-value");
const summary = document.getElementById("summary");

function readSettings() {
  return {
    enabled: enabled.checked,
    visible: Number(visible.value),
    total: Number(total.value),
    fullPage: fullPage.checked,
    compensate: compensate.checked,
    sync: sync.checked,
    darkLevel: Number(darkLevel.value),
    steady: steady.checked,
    animate: animate.checked,
    maxSpeed: Number(maxSpeed.value),
    pitch: pitch.checked
  };
}

function updateForm() {
  const { enabled, visible, total, fullPage, sync: wantsSync, darkLevel } = readSettings();
  const synced = wantsSync && !fullPage;

  // Full page can't sync to a video, and a synced video sets its own cycle.
  sync.disabled = fullPage;
  totalFields.disabled = synced;

  // The rest of the timing settings build on the steady rhythm when synced.
  steady.disabled = !synced;
  animate.disabled = fullPage || (synced && !steady.checked);
  maxSpeed.disabled = !synced || !steady.checked;
  pitch.disabled = maxSpeed.disabled || Number(maxSpeed.value) === 0;
  speedValue.textContent = Number(maxSpeed.value) === 0
    ? "off"
    : `up to ${maxSpeed.value}%`;

  darkValue.textContent = darkLevel === 0 ? "0% (black)" : `${darkLevel}%`;

  if (!enabled) {
    summary.textContent = "Off";
    return;
  }
  if (darkLevel >= 100) {
    summary.textContent = "Off (in-between frames at full brightness)";
    return;
  }
  const dark = darkLevel === 0 ? "black" : "dimmed";

  if (synced) {
    summary.textContent =
      `Synced: ${visible} visible per video frame, then ${dark}`;
    return;
  }

  summary.textContent = visible < total
    ? `${visible}/${total}: ${visible} visible, ${total - visible} ${dark} (${100 * visible / total}% visible)`
    : `${visible}/${total}: off (no frames in between)`;
}

chrome.storage.local.get(
  {
    bfiEnabled: false,
    bfiVisible: 1,
    bfiTotal: 1,
    bfiFullPage: false,
    bfiCompensate: false,
    bfiSync: true,
    bfiDarkLevel: 25,
    bfiSteady: false,
    bfiAnimate: true,
    bfiMaxSpeed: 0.5,
    bfiKeepPitch: true
  },
  (stored) => {
    enabled.checked = stored.bfiEnabled;
    visible.value = String(stored.bfiVisible);
    total.value = String(stored.bfiTotal);
    fullPage.checked = stored.bfiFullPage;
    compensate.checked = stored.bfiCompensate;
    sync.checked = stored.bfiSync;
    darkLevel.value = String(stored.bfiDarkLevel);
    steady.checked = stored.bfiSteady;
    animate.checked = stored.bfiAnimate;
    maxSpeed.value = String(stored.bfiMaxSpeed);
    pitch.checked = stored.bfiKeepPitch;
    updateForm();
  }
);

// Keep the labels current while dragging; settings apply on release.
darkLevel.addEventListener("input", updateForm);
maxSpeed.addEventListener("input", updateForm);

form.addEventListener("change", async () => {
  updateForm();

  const settings = readSettings();
  await chrome.storage.local.set({
    bfiEnabled: settings.enabled,
    bfiVisible: settings.visible,
    bfiTotal: settings.total,
    bfiFullPage: settings.fullPage,
    bfiCompensate: settings.compensate,
    bfiSync: settings.sync,
    bfiDarkLevel: settings.darkLevel,
    bfiSteady: settings.steady,
    bfiAnimate: settings.animate,
    bfiMaxSpeed: settings.maxSpeed,
    bfiKeepPitch: settings.pitch
  });

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;

    try {
      await chrome.tabs.sendMessage(tab.id, { type: "SET_BFI_MODE", ...settings });
    } catch {}
  }
});
