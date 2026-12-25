(() => {
  const OVERLAY_ID = "__browser_bfi_overlay__";

  // Approximate display gamma, used to convert light output to CSS brightness.
  const DISPLAY_GAMMA = 2.2;

  // How often (in frames) to look for videos added to or removed from the page.
  const SCAN_INTERVAL = 60;

  // Out of every `totalFrames` frames, the first `visibleFrames` are shown.
  // totalFrames is 0 while strobing is off.
  let totalFrames = 0;
  let visibleFrames = 0;
  let fullPage = false;
  let visibleBrightness = 1;
  let overlay = null;
  let frameIndex = 0;
  let framesUntilScan = 0;
  let rafId = 0;

  // video element -> { baseFilter, saved inline styles }
  const videos = new Map();

  function shadowRootOf(el) {
    if (el.shadowRoot) return el.shadowRoot;
    // Closed roots are only practical to look for on custom elements.
    if (el instanceof HTMLElement && el.localName.includes("-")) {
      return chrome.dom?.openOrClosedShadowRoot(el) ?? null;
    }
    return null;
  }

  function findVideos(root, found = []) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === "video") found.push(el);
      const shadow = shadowRootOf(el);
      if (shadow) findVideos(shadow, found);
    }
    return found;
  }

  function captureVideo(video) {
    const { style } = video;
    const computedFilter = getComputedStyle(video).filter;

    videos.set(video, {
      baseFilter: computedFilter === "none" ? "" : computedFilter,
      saved: ["filter", "transition"].map((name) => [
        name,
        style.getPropertyValue(name),
        style.getPropertyPriority(name)
      ])
    });
  }

  function restoreVideo(video) {
    for (const [name, value, priority] of videos.get(video).saved) {
      // An empty value removes the property.
      video.style.setProperty(name, value, priority);
    }
    videos.delete(video);
  }

  function scanVideos() {
    for (const video of [...videos.keys()]) {
      if (!video.isConnected) restoreVideo(video);
    }
    for (const video of findVideos(document)) {
      if (!videos.has(video)) captureVideo(video);
    }
  }

  function showOverlay() {
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = OVERLAY_ID;
      // A popover sits in the browser's top layer, so it can also cover
      // fullscreen videos, players and embedded frames.
      overlay.popover = "manual";

      Object.assign(overlay.style, {
        position: "fixed",
        inset: "0",
        width: "100%",
        height: "100%",
        maxWidth: "none",
        maxHeight: "none",
        margin: "0",
        padding: "0",
        border: "0",
        background: "#000",
        opacity: "0",
        transition: "none",
        pointerEvents: "none",
        zIndex: "2147483647",
        willChange: "opacity",
        contain: "strict"
      });
    }

    overlay.style.backdropFilter =
      visibleBrightness === 1 ? "none" : `brightness(${visibleBrightness})`;

    if (!overlay.isConnected) document.documentElement.appendChild(overlay);
    if (!overlay.matches(":popover-open")) overlay.showPopover();
  }

  function setBlackState(isBlack) {
    if (fullPage) {
      showOverlay();
      // When compensating, visible frames keep the overlay opaque but give it a
      // transparent background, so its backdrop filter can brighten the page.
      const brighten = !isBlack && visibleBrightness !== 1;
      overlay.style.opacity = isBlack || brighten ? "1" : "0";
      overlay.style.background = brighten ? "transparent" : "#000";
      return;
    }

    // brightness(0) paints the video itself black, so whatever is behind it
    // never shows through. Visible frames keep a brightness filter too, so the
    // video stays on the same rendering path.
    const strobe = `brightness(${isBlack ? 0 : visibleBrightness})`;

    for (const [video, { baseFilter }] of videos) {
      // A page-defined transition would smear the on/off steps.
      video.style.setProperty("transition", "none", "important");
      video.style.setProperty("filter", `${baseFilter} ${strobe}`.trim(), "important");
    }
  }

  function stop() {
    totalFrames = 0;
    frameIndex = 0;

    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;

    overlay?.remove();
    for (const video of [...videos.keys()]) restoreVideo(video);
  }

  function tick() {
    if (!totalFrames) return;

    if (!fullPage && framesUntilScan <= 0) {
      scanVideos();
      framesUntilScan = SCAN_INTERVAL;
    }
    framesUntilScan--;

    // Reverse BFI:
    // the first visibleFrames of each cycle are shown;
    // all remaining frames are black.
    const isVisibleFrame = (frameIndex % totalFrames) < visibleFrames;
    setBlackState(!isVisibleFrame);

    frameIndex++;
    rafId = requestAnimationFrame(tick);
  }

  function setMode({ visible, total, fullPage: useFullPage, compensate }) {
    stop();

    // With no black frames in the cycle there is nothing to strobe.
    if (!(visible >= 1 && visible < total)) return;

    fullPage = Boolean(useFullPage);
    // The top frame's overlay already covers embedded frames.
    if (fullPage && window !== window.top) return;

    // Showing V of N frames emits V/N of the light. CSS brightness scales
    // gamma-encoded values, so the factor needed is (N/V)^(1/gamma).
    visibleBrightness = compensate
      ? Number(((total / visible) ** (1 / DISPLAY_GAMMA)).toFixed(3))
      : 1;

    visibleFrames = visible;
    totalFrames = total;
    framesUntilScan = 0;
    rafId = requestAnimationFrame(tick);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "SET_BFI_MODE") {
      setMode(message);
    }
  });

  document.addEventListener("fullscreenchange", () => {
    frameIndex = 0;
    framesUntilScan = 0;

    // Reopen on the next frame so the overlay lands above the fullscreen element.
    if (overlay?.matches(":popover-open")) overlay.hidePopover();
  });

  chrome.storage.local.get(
    { bfiVisible: 1, bfiTotal: 1, bfiFullPage: false, bfiCompensate: false },
    ({ bfiVisible, bfiTotal, bfiFullPage, bfiCompensate }) => {
      setMode({
        visible: bfiVisible,
        total: bfiTotal,
        fullPage: bfiFullPage,
        compensate: bfiCompensate
      });
    }
  );
})();
