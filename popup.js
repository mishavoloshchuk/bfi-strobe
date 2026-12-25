const form = document.getElementById("settings");
const { target, enabled, visible, total, compensate, sync, darkLevel } = form.elements;
const { flashes, steady, animate, maxSpeed, pitch } = form.elements;
const videoSettings = document.getElementById("video-settings");
const note = document.getElementById("note");
const flashFields = document.getElementById("flash-fields");
const flashHint = document.getElementById("flash-hint");
const totalFields = document.getElementById("total-fields");
const darkValue = document.getElementById("dark-value");
const speedValue = document.getElementById("speed-value");
const summary = document.getElementById("summary");

function readSettings() {
  return {
    enabled: enabled.checked,
    visible: Number(visible.value),
    total: Number(total.value),
    fullPage: target.value === "page",
    compensate: compensate.checked,
    sync: sync.checked,
    flashes: Number(flashes.value),
    darkLevel: Number(darkLevel.value),
    steady: steady.checked,
    animate: animate.checked,
    maxSpeed: Number(maxSpeed.value),
    pitch: pitch.checked
  };
}

function updateForm() {
  const {
    enabled,
    visible,
    total,
    fullPage,
    sync: wantsSync,
    flashes,
    darkLevel
  } = readSettings();
  const synced = wantsSync && !fullPage;

  videoSettings.hidden = fullPage;
  note.textContent = fullPage
    ? "Strobes everything on the page. Use this if a video isn't picked up."
    : "Strobes videos and leaves the rest of the page alone.";

  // A synced video sets its own cycle length, so there is no total to pick.
  totalFields.hidden = synced;
  flashFields.hidden = !synced;

  const refreshesNeeded = flashes * (visible + 1);
  flashHint.hidden = !synced || flashes === 1;
  flashHint.textContent =
    `More flashes flicker less but can double moving edges. Needs ${refreshesNeeded} ` +
    `screen refreshes per video frame (${refreshesNeeded * 30} Hz for 30 fps); ` +
    "otherwise fewer flashes are used.";

  // The rest of the timing settings build on the steady rhythm when synced.
  steady.disabled = !synced;
  animate.disabled = synced && !steady.checked;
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
      `Synced: ${flashes} ${flashes === 1 ? "flash" : "flashes"} per video frame, ` +
      `${visible} visible each, ${dark} in between`;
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
    bfiTotal: 2,
    bfiFullPage: false,
    bfiCompensate: false,
    bfiSync: true,
    bfiFlashes: 1,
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
    target.value = stored.bfiFullPage ? "page" : "video";
    compensate.checked = stored.bfiCompensate;
    sync.checked = stored.bfiSync;
    flashes.value = String(stored.bfiFlashes);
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
    bfiFlashes: settings.flashes,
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
