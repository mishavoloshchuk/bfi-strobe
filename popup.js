const form = document.getElementById("settings");
const { visible, total, fullPage, compensate } = form.elements;
const summary = document.getElementById("summary");

function readSettings() {
  return {
    visible: Number(visible.value),
    total: Number(total.value),
    fullPage: fullPage.checked,
    compensate: compensate.checked
  };
}

function updateSummary() {
  const { visible, total } = readSettings();
  summary.textContent = visible < total
    ? `${visible}/${total}: ${visible} visible, ${total - visible} black (${100 * visible / total}% visible)`
    : `${visible}/${total}: off (no black frames)`;
}

chrome.storage.local.get(
  { bfiVisible: 1, bfiTotal: 1, bfiFullPage: false, bfiCompensate: false },
  ({ bfiVisible, bfiTotal, bfiFullPage, bfiCompensate }) => {
    visible.value = String(bfiVisible);
    total.value = String(bfiTotal);
    fullPage.checked = bfiFullPage;
    compensate.checked = bfiCompensate;
    updateSummary();
  }
);

form.addEventListener("change", async () => {
  updateSummary();

  const settings = readSettings();
  await chrome.storage.local.set({
    bfiVisible: settings.visible,
    bfiTotal: settings.total,
    bfiFullPage: settings.fullPage,
    bfiCompensate: settings.compensate
  });

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;

    try {
      await chrome.tabs.sendMessage(tab.id, { type: "SET_BFI_MODE", ...settings });
    } catch {}
  }
});
