const form = document.getElementById("settings");
const { target, enabled, visible, total, compensate, sync, darkLevel } = form.elements;
const { flashes, steady, animate, maxSpeed, pitch } = form.elements;
const videoSettings = document.getElementById("video-settings");
const pageNote = document.getElementById("page-note");
const flashNote = document.getElementById("flash-note");
const flashFields = document.getElementById("flash-fields");
const totalFields = document.getElementById("total-fields");
const darkValue = document.getElementById("dark-value");
const speedValue = document.getElementById("speed-value");
const summary = document.getElementById("summary");
const pageMissing = document.getElementById("page-missing");
const strip = document.getElementById("strip");

const STRIP_CELLS = 16;
const PREVIEW_FPS = 30;
const COMMON_RATES = [60, 72, 75, 90, 100, 120, 144, 165, 240];
let screenRate = 60;
let isPageMissing = false;

strip.append(...Array.from({ length: STRIP_CELLS }, () => document.createElement("i")));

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

// Which of the strip's refreshes are lit, and which ones start a video frame.
function previewPattern({ visible, total, flashes }, synced) {
  // Same rule as flashOffsets() in content.js.
  const cycle = synced ? screenRate / PREVIEW_FPS : total;
  const room = Math.floor(cycle / (visible + 1) + 0.1);
  const count = synced ? Math.max(1, Math.min(flashes, room)) : 1;

  const cells = Array.from({ length: STRIP_CELLS }, (_, i) => {
    const frame = Math.floor(i / cycle + 0.001);
    const age = i - Math.ceil(frame * cycle - 0.001);
    const lit = Array.from({ length: count }, (_, n) => Math.round(n * cycle / count))
      .some((start) => age >= start && age < start + visible);
    return { lit, startsFrame: synced && age === 0 };
  });
  return { cells, count };
}

function describe({ enabled, visible, total, flashes, darkLevel }, synced, count) {
  if (!enabled) return "Strobe is off. This is how it would flash.";
  if (darkLevel >= 100) return "Nothing strobes: the frames in between are at full brightness.";
  if (!synced) {
    return visible < total
      ? `${visible} visible, ${total - visible} ${darkLevel === 0 ? "black" : "dimmed"} (${100 * visible / total}% visible)`
      : "Nothing strobes: there are no frames in between.";
  }

  const example = `${PREVIEW_FPS} fps video on your ${screenRate} Hz screen`;
  if (screenRate / PREVIEW_FPS <= visible) {
    return `${example}: no room for dark frames. Pick fewer visible frames.`;
  }
  if (count < flashes) {
    const rate = flashes * (visible + 1) * PREVIEW_FPS;
    return `${example}: only ${count} of ${flashes} flashes ${count === 1 ? "fits" : "fit"}. ${flashes} flashes need ${rate} Hz.`;
  }
  return `${example}: ${count} ${count === 1 ? "flash" : "flashes"} per video frame`;
}

function updateForm() {
  const settings = readSettings();
  const { enabled, fullPage, darkLevel } = settings;
  const synced = settings.sync && !fullPage;

  videoSettings.hidden = fullPage;
  pageNote.hidden = !fullPage;

  // A synced video sets its own cycle length, so there is no total to pick.
  totalFields.hidden = synced;
  flashFields.hidden = !synced;
  flashNote.hidden = settings.flashes === 1;

  // The rest of the timing settings build on the steady rhythm when synced.
  steady.disabled = !synced;
  animate.disabled = synced && !steady.checked;
  maxSpeed.disabled = !synced || !steady.checked;
  pitch.disabled = maxSpeed.disabled || Number(maxSpeed.value) === 0;
  speedValue.textContent = Number(maxSpeed.value) === 0
    ? "off"
    : `up to ${maxSpeed.value}%`;

  darkValue.textContent = darkLevel === 0 ? "0% (black)" : `${darkLevel}%`;

  const { cells, count } = previewPattern(settings, synced);
  strip.classList.toggle("off", !enabled);
  cells.forEach(({ lit, startsFrame }, i) => {
    strip.children[i].style.opacity = lit ? 1 : darkLevel / 100;
    strip.children[i].classList.toggle("new-frame", startsFrame);
  });
  summary.textContent = describe(settings, synced, count);
  pageMissing.hidden = !(enabled && isPageMissing);
}

// Finds out if content.js is running in the current tab. It isn't in tabs that
// were already open when the extension was installed or updated.
async function checkPage() {
  // Some mobile browsers open the popup as a tab, which hides the page's tab.
  if (await chrome.tabs.getCurrent()) return;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  try {
    // Fails if nothing is listening there.
    await chrome.tabs.sendMessage(tab.id, { type: "PING" }, { frameId: 0 });
  } catch {
    isPageMissing = true;
    updateForm();
  }
}

// Measures the screen's refresh rate for the strip.
function measureScreen() {
  const times = [];
  requestAnimationFrame(function sample(now) {
    times.push(now);
    if (times.length < 25) return requestAnimationFrame(sample);

    const gaps = times.slice(1).map((time, i) => time - times[i]).sort((a, b) => a - b);
    const rate = 1000 / gaps[gaps.length >> 1];
    screenRate = COMMON_RATES.reduce((best, known) =>
      Math.abs(known - rate) < Math.abs(best - rate) ? known : best);
    updateForm();
  });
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

measureScreen();
checkPage();
