const form = document.getElementById("settings");
const { visible, total, fullPage, compensate, sync, darkLevel } = form.elements;
const totalFields = document.getElementById("total-fields");
const darkValue = document.getElementById("dark-value");
const summary = document.getElementById("summary");

function readSettings() {
  return {
    visible: Number(visible.value),
    total: Number(total.value),
    fullPage: fullPage.checked,
    compensate: compensate.checked,
    sync: sync.checked,
    darkLevel: Number(darkLevel.value)
  };
}

function updateForm() {
  const { visible, total, fullPage, sync: wantsSync, darkLevel } = readSettings();
  const synced = wantsSync && !fullPage;

  // Full page can't sync to a video, and a synced video sets its own cycle.
  sync.disabled = fullPage;
  totalFields.disabled = synced;

  darkValue.textContent = darkLevel === 0 ? "0% (black)" : `${darkLevel}%`;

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
    bfiVisible: 1,
    bfiTotal: 1,
    bfiFullPage: false,
    bfiCompensate: false,
    bfiSync: false,
    bfiDarkLevel: 0
  },
  (stored) => {
    visible.value = String(stored.bfiVisible);
    total.value = String(stored.bfiTotal);
    fullPage.checked = stored.bfiFullPage;
    compensate.checked = stored.bfiCompensate;
    sync.checked = stored.bfiSync;
    darkLevel.value = String(stored.bfiDarkLevel);
    updateForm();
  }
);

// Keep the label current while dragging; settings apply on release.
darkLevel.addEventListener("input", updateForm);

form.addEventListener("change", async () => {
  updateForm();

  const settings = readSettings();
  await chrome.storage.local.set({
    bfiVisible: settings.visible,
    bfiTotal: settings.total,
    bfiFullPage: settings.fullPage,
    bfiCompensate: settings.compensate,
    bfiSync: settings.sync,
    bfiDarkLevel: settings.darkLevel
  });

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;

    try {
      await chrome.tabs.sendMessage(tab.id, { type: "SET_BFI_MODE", ...settings });
    } catch {}
  }
});
