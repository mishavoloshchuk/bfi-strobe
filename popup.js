const mode = document.getElementById("mode");
const fullPage = document.getElementById("full-page");

chrome.storage.local.get({ bfiDivisor: 0, bfiFullPage: false }, ({ bfiDivisor, bfiFullPage }) => {
  mode.value = String(bfiDivisor);
  fullPage.checked = bfiFullPage;
});

async function applySettings() {
  const message = {
    type: "SET_BFI_MODE",
    divisor: Number(mode.value),
    fullPage: fullPage.checked
  };
  await chrome.storage.local.set({
    bfiDivisor: message.divisor,
    bfiFullPage: message.fullPage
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
