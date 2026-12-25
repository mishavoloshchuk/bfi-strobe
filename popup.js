const mode = document.getElementById("mode");
const fullPage = document.getElementById("full-page");
const compensate = document.getElementById("compensate");

chrome.storage.local.get(
  { bfiDivisor: 0, bfiFullPage: false, bfiCompensate: false },
  ({ bfiDivisor, bfiFullPage, bfiCompensate }) => {
    mode.value = String(bfiDivisor);
    fullPage.checked = bfiFullPage;
    compensate.checked = bfiCompensate;
  }
);

async function applySettings() {
  const message = {
    type: "SET_BFI_MODE",
    divisor: Number(mode.value),
    fullPage: fullPage.checked,
    compensate: compensate.checked
  };
  await chrome.storage.local.set({
    bfiDivisor: message.divisor,
    bfiFullPage: message.fullPage,
    bfiCompensate: message.compensate
  });

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;

    try {
      await chrome.tabs.sendMessage(tab.id, message);
    } catch {}
  }
}

mode.addEventListener("change", applySettings);
fullPage.addEventListener("change", applySettings);
compensate.addEventListener("change", applySettings);
