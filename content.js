(() => {
  const OVERLAY_ID = "__browser_bfi_overlay__";

  // Approximate display gamma, used to convert light output to CSS brightness.
  const DISPLAY_GAMMA = 2.2;

  // A playing video with no new frame for this many refreshes counts as stalled.
  const STALL_LIMIT = 30;

  // Average the video frame length over about this many video frames, so that
  // timing jitter doesn't make the compensated brightness wobble.
  const CYCLE_SAMPLES = 100;

  // How often (in frames) to look for videos added to or removed from the page.
  const SCAN_INTERVAL = 60;

  // Out of every `totalFrames` frames, the first `visibleFrames` are shown.
  // totalFrames is 0 while strobing is off.
  let totalFrames = 0;
  let visibleFrames = 0;
  let fullPage = false;
  let syncToVideo = false;
  let compensateBrightness = false;
  let visibleBrightness = 1;
  // Brightness of the frames in between: 0 is black, 1 is unchanged.
  let darkBrightness = 0;
  let overlay = null;
  let frameIndex = 0;
  let framesUntilScan = 0;
  let rafId = 0;

  // video element -> { baseFilter, saved inline styles, and when synced:
  //   age: screen refreshes since the last new video frame,
  //   cycle: average refreshes per video frame (0 until measured),
  //   samples: number of measurements in that average, up to CYCLE_SAMPLES,
  //   callbackId: pending requestVideoFrameCallback }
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

    const state = {
      baseFilter: computedFilter === "none" ? "" : computedFilter,
      saved: ["filter", "transition"].map((name) => [
        name,
        style.getPropertyValue(name),
        style.getPropertyPriority(name)
      ]),
      age: Infinity,
      cycle: 0,
      samples: 0,
      callbackId: 0
    };
    videos.set(video, state);
    if (syncToVideo) watchFrames(video, state);
  }

  function watchFrames(video, state) {
    // Without this API the video falls back to the fixed pattern.
    if (!video.requestVideoFrameCallback) return;

    // These callbacks run just before the animation frame callbacks of the same
    // refresh, so tick() sees age 0 on the refresh that reports a new frame.
    const onFrame = () => {
      if (state.age <= STALL_LIMIT) {
        state.samples = Math.min(state.samples + 1, CYCLE_SAMPLES);
        state.cycle += (state.age - state.cycle) / state.samples;
      }
      state.age = 0;
      state.callbackId = video.requestVideoFrameCallback(onFrame);
    };
    state.callbackId = video.requestVideoFrameCallback(onFrame);
  }

  function restoreVideo(video) {
    const { saved, callbackId } = videos.get(video);
    if (callbackId) video.cancelVideoFrameCallback(callbackId);

    for (const [name, value, priority] of saved) {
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

  // Brightness for visible frames when 1 in every `ratio` frames is visible.
  // To keep the average light unchanged, a visible frame has to add the light
  // its (ratio - 1) dark frames are missing. CSS brightness scales gamma-encoded
  // values, so convert to light and back.
  function brightnessFor(ratio) {
    if (!compensateBrightness || ratio <= 1) return 1;
    const darkLight = darkBrightness ** DISPLAY_GAMMA;
    const light = 1 + (ratio - 1) * (1 - darkLight);
    return Number((light ** (1 / DISPLAY_GAMMA)).toFixed(2));
  }

  function syncedBrightness(video, state) {
    // Paused, ended and stalled videos stay visible instead of going black.
    if (video.paused || video.ended) state.age = Infinity;
    if (state.age > STALL_LIMIT) return 1;

    const isVisible = state.age < visibleFrames;
    state.age++;
    return isVisible ? brightnessFor(state.cycle / visibleFrames) : darkBrightness;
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

    if (!overlay.isConnected) document.documentElement.appendChild(overlay);
    if (!overlay.matches(":popover-open")) overlay.showPopover();
  }

  function setDarkState(isDark) {
    if (fullPage) {
      showOverlay();
      if (visibleBrightness === 1) {
        overlay.style.opacity = String(isDark ? 1 - darkBrightness : 0);
      } else {
        // Brightening needs a backdrop filter, which only applies while the
        // overlay is opaque, so dim with the filter too instead of opacity.
        const brightness = isDark ? darkBrightness : visibleBrightness;
        overlay.style.opacity = "1";
        overlay.style.background = brightness === 0 ? "#000" : "transparent";
        overlay.style.backdropFilter = `brightness(${brightness})`;
      }
      return;
    }

    // brightness(0) paints the video itself black, so whatever is behind it
    // never shows through. Visible frames keep a brightness filter too, so the
    // video stays on the same rendering path.
    for (const [video, state] of videos) {
      const brightness = state.callbackId
        ? syncedBrightness(video, state)
        : isDark ? darkBrightness : visibleBrightness;
      const strobe = `brightness(${brightness})`;

      // A page-defined transition would smear the on/off steps.
      video.style.setProperty("transition", "none", "important");
      video.style.setProperty("filter", `${state.baseFilter} ${strobe}`.trim(), "important");
    }
  }

  function stop() {
    totalFrames = 0;
    frameIndex = 0;

    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;

    overlay?.remove();
    overlay = null;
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
    // all remaining frames are black, or dimmed to darkBrightness.
    const isVisibleFrame = (frameIndex % totalFrames) < visibleFrames;
    setDarkState(!isVisibleFrame);

    frameIndex++;
    rafId = requestAnimationFrame(tick);
  }

  function setMode({
    enabled,
    visible,
    total,
    fullPage: useFullPage,
    compensate,
    sync,
    darkLevel
  }) {
    stop();
    if (!enabled) return;

    fullPage = Boolean(useFullPage);
    // The full-page overlay isn't tied to any one video.
    syncToVideo = Boolean(sync) && !fullPage;

    // With no black frames in the cycle there is nothing to strobe. When synced,
    // the video's own frame rate sets the cycle length instead of total.
    if (!(visible >= 1 && (syncToVideo || visible < total))) return;
    if (darkLevel >= 100) return;

    // The top frame's overlay already covers embedded frames.
    if (fullPage && window !== window.top) return;

    darkBrightness = darkLevel / 100;
    compensateBrightness = Boolean(compensate);
    visibleBrightness = brightnessFor(total / visible);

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
    {
      bfiEnabled: false,
      bfiVisible: 1,
      bfiTotal: 1,
      bfiFullPage: false,
      bfiCompensate: false,
      bfiSync: true,
      bfiDarkLevel: 25
    },
    (stored) => {
      setMode({
        enabled: stored.bfiEnabled,
        visible: stored.bfiVisible,
        total: stored.bfiTotal,
        fullPage: stored.bfiFullPage,
        compensate: stored.bfiCompensate,
        sync: stored.bfiSync,
        darkLevel: stored.bfiDarkLevel
      });
    }
  );
})();
