const mode = document.getElementById("mode");

chrome.storage.local.get({ bfiDivisor: 0 }, ({ bfiDivisor }) => {
  mode.value = String(bfiDivisor);
});

mode.addEventListener("change", async () => {
  const divisor = Number(mode.value);
  await chrome.storage.local.set({ bfiDivisor: divisor });

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;

    try {
      await chrome.tabs.sendMessage(tab.id, {
        type: "SET_BFI_MODE",
        divisor
      });
    } catch {}
  }
});
