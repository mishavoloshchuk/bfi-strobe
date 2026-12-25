const form = document.getElementById("settings");
const { visible, total, fullPage, compensate, sync } = form.elements;
const totalFields = document.getElementById("total-fields");
const summary = document.getElementById("summary");

function readSettings() {
  return {
    visible: Number(visible.value),
    total: Number(total.value),
    fullPage: fullPage.checked,
    compensate: compensate.checked,
    sync: sync.checked
  };
}

function updateForm() {
  const { visible, total, fullPage, sync: wantsSync } = readSettings();
  const synced = wantsSync && !fullPage;

  // Full page can't sync to a video, and a synced video sets its own cycle.
  sync.disabled = fullPage;
  totalFields.disabled = synced;

  if (synced) {
    summary.textContent =
      `Synced: ${visible} visible per video frame, then black`;
    return;
  }

  summary.textContent = visible < total
    ? `${visible}/${total}: ${visible} visible, ${total - visible} black (${100 * visible / total}% visible)`
    : `${visible}/${total}: off (no black frames)`;
}

chrome.storage.local.get(
  { bfiVisible: 1, bfiTotal: 1, bfiFullPage: false, bfiCompensate: false, bfiSync: false },
  ({ bfiVisible, bfiTotal, bfiFullPage, bfiCompensate, bfiSync }) => {
    visible.value = String(bfiVisible);
    total.value = String(bfiTotal);
    fullPage.checked = bfiFullPage;
    compensate.checked = bfiCompensate;
    sync.checked = bfiSync;
    updateForm();
  }
);

form.addEventListener("change", async () => {
  updateForm();

  const settings = readSettings();
  await chrome.storage.local.set({
    bfiVisible: settings.visible,
    bfiTotal: settings.total,
    bfiFullPage: settings.fullPage,
    bfiCompensate: settings.compensate,
    bfiSync: settings.sync
  });

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;

    try {
      await chrome.tabs.sendMessage(tab.id, { type: "SET_BFI_MODE", ...settings });
    } catch {}
  }
});
