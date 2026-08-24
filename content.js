(() => {
  const OVERLAY_ID = "__browser_bfi_overlay__";

  let divisor = 0;
  let frameIndex = 0;
  let rafId = 0;
  let overlay = null;

  let fullscreenVideo = null;
  let originalVideoOpacity = "";
  let originalVideoVisibility = "";

  function isFullscreenVideo() {
    const el = document.fullscreenElement;
    return el && el.tagName === "VIDEO";
  }

  function ensureOverlay() {
    if (overlay && overlay.isConnected) return overlay;

    overlay = document.getElementById(OVERLAY_ID) || document.createElement("div");
    overlay.id = OVERLAY_ID;

    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      width: "100%",
      height: "100%",
      margin: "0",
      padding: "0",
      background: "#000",
      opacity: "0",
      pointerEvents: "none",
      zIndex: "2147483647",
      transform: "translateZ(0)",
      willChange: "opacity",
      contain: "strict"
    });

    attachOverlay();
    return overlay;
  }

  function restoreFullscreenVideo() {
    if (!fullscreenVideo) return;

    fullscreenVideo.style.opacity = originalVideoOpacity;
    fullscreenVideo.style.visibility = originalVideoVisibility;

    fullscreenVideo = null;
    originalVideoOpacity = "";
    originalVideoVisibility = "";
  }

  function captureFullscreenVideo() {
    const el = document.fullscreenElement;

    if (el && el.tagName === "VIDEO") {
      if (fullscreenVideo !== el) {
        restoreFullscreenVideo();

        fullscreenVideo = el;
        originalVideoOpacity = el.style.opacity;
        originalVideoVisibility = el.style.visibility;

        // Keep the fullscreen video's backing surface active.
        el.style.visibility = "visible";
      }

      return true;
    }

    restoreFullscreenVideo();
    return false;
  }

  function attachOverlay() {
    if (!overlay) return;

    // If the fullscreen element is a VIDEO, do not try to append a div to it.
    // Browsers often composite fullscreen video separately.
    if (isFullscreenVideo()) {
      if (overlay.isConnected) overlay.remove();
      return;
    }

    const parent = document.fullscreenElement || document.documentElement;
    if (parent && overlay.parentNode !== parent) {
      parent.appendChild(overlay);
    }
  }

  function setBlackState(isBlack) {
    if (captureFullscreenVideo()) {
      // Fullscreen native video path:
      // hide/show the actual video. Fullscreen backing area is black.
      fullscreenVideo.style.opacity = isBlack ? "0" : "1";

      // Make sure stale normal-page overlay is not visible.
      if (overlay) overlay.style.opacity = "0";
      return;
    }

    // Normal page / fullscreen container path.
    const el = ensureOverlay();
    el.style.opacity = isBlack ? "1" : "0";
  }

  function stop() {
    divisor = 0;
    frameIndex = 0;

    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;

    if (overlay) overlay.style.opacity = "0";
    restoreFullscreenVideo();
  }

  function tick() {
    if (!divisor) return;

    // Reverse BFI:
    // one visible frame per N display/browser frames;
    // all remaining frames are black.
    const isVisibleFrame = (frameIndex % divisor) === 0;
    setBlackState(!isVisibleFrame);

    frameIndex++;
    rafId = requestAnimationFrame(tick);
  }

  function setMode(value) {
    const next = Number(value);

    if (!Number.isInteger(next) || next < 2 || next > 8) {
      stop();
      return;
    }

    divisor = next;
    frameIndex = 0;

    if (rafId) cancelAnimationFrame(rafId);

    setBlackState(false);
    rafId = requestAnimationFrame(tick);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "SET_BFI_MODE") {
      setMode(message.divisor);
    }
  });

  document.addEventListener("fullscreenchange", () => {
    frameIndex = 0;

    if (isFullscreenVideo()) {
      if (overlay?.isConnected) overlay.remove();
      captureFullscreenVideo();
    } else {
      restoreFullscreenVideo();
      if (divisor) ensureOverlay();
    }
  });

  chrome.storage.local.get({ bfiDivisor: 0 }, ({ bfiDivisor }) => {
    setMode(bfiDivisor);
  });
})();
