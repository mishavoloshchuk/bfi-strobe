(() => {
  const OVERLAY_ID = "__browser_bfi_overlay__";
  const ANIMATION_ID = "bfi-strobe";

  const IS_FIREFOX = chrome.runtime.getURL("").startsWith("moz-extension:");

  // Firefox stops this script without warning when the extension is updated or
  // removed, so it can't undo its changes. There, every effect is multiplied by
  // this variable from content.css, which Firefox removes at the same time.
  const ALIVE = "--bfi-strobe-alive";

  // Approximate display gamma, used to convert light output to CSS brightness.
  const DISPLAY_GAMMA = 2.2;

  // A playing video with no new frame for this many refreshes counts as stalled.
  const STALL_LIMIT = 30;

  // Average the video frame length over about this many video frames, so that
  // timing jitter doesn't make the compensated brightness wobble.
  const CYCLE_SAMPLES = 100;

  // Steady rhythm: how strongly each video frame's arrival pulls the beat, and
  // how far (in refreshes) a flash may be off the beat before it is moved.
  const BEAT_GAIN = 0.05;
  const BEAT_TOLERANCE = 0.75;

  // Speed changes smaller than this ratio aren't worth making.
  const MIN_SPEED_STEP = 0.0002;

  // How often (in frames) to look for videos added to or removed from the page.
  const SCAN_INTERVAL = 60;

  // Out of every `totalFrames` frames, the first `visibleFrames` are shown.
  // totalFrames is 0 while strobing is off.
  let totalFrames = 0;
  let visibleFrames = 0;
  let fullPage = false;
  let syncToVideo = false;
  let flashesPerFrame = 1;
  let compensateBrightness = false;
  let visibleBrightness = 1;
  // Brightness of the frames in between: 0 is black, 1 is unchanged.
  let darkBrightness = 0;
  let overlay = null;
  let steadyRhythm = false;
  let useAnimation = false;
  let maxSpeedChange = 0;
  let keepPitch = true;
  let frameIndex = 0;
  let refreshIndex = 0;
  let refresh = createPeriodEstimator();
  let framesUntilScan = 0;
  let rafId = 0;

  // video element -> state; see captureVideo().
  const videos = new Map();

  // Measures the length of a regular beat (screen refreshes, video frames) from
  // timestamps in ms, some of which may be missing or slightly off.
  function createPeriodEstimator() {
    let last = null;
    let deltas = [];
    let start = 0;
    let count = 0;
    let misfit = 0;
    let averageSteps = 1;
    let isKnown = false;

    const estimator = {
      period: 0,
      isReady: () => isKnown && misfit < 0.15,
      isPrecise: () => count >= 120 && misfit < 0.15,
      // False if beats are often missing, as in videos with uneven frame lengths.
      isRegular: () => averageSteps < 1.25,

      // Returns how many beats passed since the last call, or 0 after a jump.
      // `reported` is how many beats this call stands for, if some were skipped.
      add(time, reported = 1) {
        const delta = last === null ? 0 : time - last;
        last = time;

        // After a pause or seek, keep the known period but measure afresh.
        if (delta <= 0 || delta > 1000) {
          start = time;
          count = 0;
          return 0;
        }

        if (!estimator.period) {
          deltas.push(delta / reported);
          if (deltas.length === 9) {
            estimator.period = deltas.sort((a, b) => a - b)[4];
            start = time;
          }
          return 1;
        }

        const steps = Math.max(1, Math.round(delta / estimator.period));
        // More beats than fit in this time also means the period is wrong.
        const isOff = reported > steps ||
          Math.abs(delta / estimator.period - steps) > 0.25;
        misfit += ((isOff ? 1 : 0) - misfit) * 0.05;
        averageSteps += (Math.min(steps / reported, 3) - averageSteps) * 0.1;

        // The rate itself changed, for example a phone going from 120 to 60 Hz.
        if (misfit > 0.4 || averageSteps > 1.8) {
          estimator.period = 0;
          isKnown = false;
          deltas = [];
          count = 0;
          misfit = 0;
          averageSteps = 1;
          return steps;
        }

        count += steps;
        if (count >= 10) {
          estimator.period = (time - start) / count;
          isKnown = true;
        }
        if (count >= 4000) {
          // Forget the older half so the estimate can follow slow changes.
          count = 2000;
          start = time - count * estimator.period;
        }
        return steps;
      }
    };
    return estimator;
  }

  function shadowRootOf(el) {
    if (el.shadowRoot) return el.shadowRoot;
    // Closed roots are only practical to look for on custom elements.
    if (el instanceof HTMLElement && el.localName.includes("-")) {
      // Chrome has a function for this, Firefox a property.
      return chrome.dom?.openOrClosedShadowRoot?.(el) ?? el.openOrClosedShadowRoot ?? null;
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

  // Without the variable the whole filter is invalid, so none applies.
  function brightnessFilter(level) {
    return IS_FIREFOX
      ? `brightness(calc(${level} * var(${ALIVE})))`
      : `brightness(${level})`;
  }

  // Without the variable the overlay is transparent.
  function overlayOpacity(level) {
    return IS_FIREFOX ? `calc(${level} * var(${ALIVE}, 0))` : String(level);
  }

  // Firefox also runs an updated extension in tabs that are already open, where
  // the new stylesheet would bring the old version's effects back.
  function removeLeftovers() {
    document.getElementById(OVERLAY_ID)?.remove();
    for (const video of findVideos(document)) {
      for (const animation of video.getAnimations()) {
        if (animation.id === ANIMATION_ID) animation.cancel();
      }
      if (video.style.filter.includes(ALIVE)) {
        video.style.removeProperty("filter");
        video.style.removeProperty("transition");
      }
    }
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
      // Screen refreshes since the last new video frame.
      age: Infinity,
      // Counted average of refreshes per video frame, and how many measurements
      // it covers. Used when timestamps don't give a regular frame length.
      cycle: 0,
      samples: 0,
      callbackId: 0,
      // Whether the last refresh was lit, and how far this frame's flashes are
      // moved back to keep a dark refresh before them.
      wasLit: false,
      shift: 0,

      frames: createPeriodEstimator(),
      newFrameTime: null, // media time of a frame tick() hasn't handled yet
      frameCount: 0, // frames shown so far, including ones that weren't reported
      handledCount: 0, // frameCount when tick() last handled a frame

      // Steady rhythm. Positions are counted in screen refreshes.
      beat: null, // when the current video frame should have arrived
      nextFlash: null,
      flashStart: -Infinity,
      flashBeat: 0, // where the last flash was scheduled, even if it ran late

      animation: null,
      animationKey: "",

      // Speed adjustment.
      baseRate: 0,
      setRate: 0,
      rejectedRates: 0,
      savedPitch: true
    };
    videos.set(video, state);
    if (syncToVideo) watchFrames(video, state);
  }

  function watchFrames(video, state) {
    // Without this API the video falls back to the fixed pattern.
    if (!video.requestVideoFrameCallback) return;

    // These callbacks run just before the animation frame callbacks of the same
    // refresh, so tick() sees age 0 on the refresh that reports a new frame.
    const onFrame = (_now, metadata) => {
      if (state.age <= STALL_LIMIT) {
        state.samples = Math.min(state.samples + 1, CYCLE_SAMPLES);
        state.cycle += (state.age - state.cycle) / state.samples;
      }
      state.age = 0;
      state.newFrameTime = metadata.mediaTime * 1000;
      state.frameCount = metadata.presentedFrames;
      state.callbackId = video.requestVideoFrameCallback(onFrame);
    };
    state.callbackId = video.requestVideoFrameCallback(onFrame);
  }

  function restoreVideo(video) {
    const state = videos.get(video);
    const { saved, callbackId } = state;
    if (callbackId) video.cancelVideoFrameCallback(callbackId);
    stopAnimation(state);
    restoreSpeed(video, state);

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

  function isStalled(video, state) {
    if (video.paused || video.ended) state.age = Infinity;
    return state.age > STALL_LIMIT;
  }

  // When to flash within a video frame lasting `cycle` refreshes. Uses fewer
  // flashes than asked for if there isn't room for a dark refresh after each.
  function flashOffsets(cycle) {
    const room = Math.floor(cycle / (visibleFrames + 1) + 0.1);
    const count = Math.max(1, Math.min(flashesPerFrame, room));
    return Array.from({ length: count }, (_, i) => Math.round(i * cycle / count));
  }

  function isLit(position, offsets) {
    return offsets.some((offset) =>
      position >= offset && position < offset + visibleFrames);
  }

  // Screen refreshes per video frame, from the video's own timestamps and the
  // screen's refresh times. 0 while unknown.
  function measureRatio(video, state) {
    if (!refresh.isReady() || !state.frames.isReady()) return 0;
    const ratio = state.frames.period / video.playbackRate / refresh.period;
    return Number.isFinite(ratio) ? ratio : 0;
  }

  function isNearWhole(ratio) {
    return Math.abs(ratio - Math.round(ratio)) < 0.05;
  }

  // Flashes as soon as each new video frame is reported. Any extra flashes are
  // spread over the expected length of the frame.
  function directBrightness(state, ratio) {
    const measured = isNearWhole(ratio) ? Math.round(ratio) : ratio;
    const length = (state.frames.isRegular() && measured) || state.cycle;
    const offsets = flashOffsets(length);

    // If this frame came early, right after an extra flash of the last one, the
    // two would merge into one bright flash. Wait a refresh instead.
    if (state.age === 0) state.shift = offsets.length > 1 && state.wasLit ? 1 : 0;

    state.wasLit = isLit(state.age - state.shift, offsets);
    return state.wasLit
      ? brightnessFor(length / (visibleFrames * offsets.length))
      : darkBrightness;
  }

  // Moves the beat towards where video frames actually arrive.
  function followFrames(state, ratio, steps) {
    if (steps === null || !ratio) return;

    const expected = state.beat + steps * ratio;
    const error = refreshIndex - expected;
    if (state.beat === null || steps === 0 || Math.abs(error) > ratio + 1) {
      state.beat = refreshIndex;
    } else {
      state.beat = expected + error * BEAT_GAIN;
    }
  }

  // Advances the flash schedule by one video frame. It keeps an even spacing and only
  // moves by a refresh once it has clearly drifted away from the video.
  function scheduleNextFlash(state, ratio, offsets) {
    let step = Math.round(ratio);

    // Aim for the middle of a video frame, so that a frame arriving slightly
    // early or late is still the one that gets flashed.
    const span = offsets.at(-1) + visibleFrames;
    const offset = Math.floor((step - span + 1) / 2);
    const distance = state.beat + offset - (state.nextFlash + step);
    const error = distance - Math.round(distance / ratio) * ratio;
    if (error > BEAT_TOLERANCE) step++;
    else if (error < -BEAT_TOLERANCE) step--;

    state.nextFlash += Math.max(1, step);
  }

  // Flashes on an even beat. Returns null until the beat is known.
  function steadyFlash(state, ratio, steps) {
    followFrames(state, ratio, steps);

    if (!ratio || state.beat === null) {
      state.beat = null;
      state.nextFlash = null;
      return null;
    }

    const wholeRatio = Math.round(ratio);
    const isWhole = isNearWhole(ratio);
    // Too few refreshes per video frame to fit a dark one.
    if (wholeRatio <= visibleFrames) return { brightness: 1 };

    const offsets = flashOffsets(isWhole ? wholeRatio : ratio);
    if (state.nextFlash === null) state.nextFlash = refreshIndex;
    if (refreshIndex >= state.nextFlash) {
      state.flashStart = refreshIndex;
      while (state.nextFlash <= refreshIndex) {
        state.flashBeat = state.nextFlash;
        scheduleNextFlash(state, ratio, offsets);
      }
    }

    const lit = brightnessFor(
      (isWhole ? wholeRatio : ratio) / (visibleFrames * offsets.length)
    );
    return {
      brightness: isLit(refreshIndex - state.flashStart, offsets)
        ? lit
        : darkBrightness,
      // Only an even beat can be handed over to a repeating animation.
      loop: isWhole
        ? { lit, start: state.flashBeat, length: wholeRatio, offsets }
        : null
    };
  }

  // Lets the browser repeat the flash on its own, which it can do without
  // waiting for the page's code. Only corrects it when it drifts.
  function runAnimation(video, state, { lit, start, length, offsets }, now) {
    const duration = length * refresh.period;
    const key = [lit, darkBrightness, visibleFrames, length, ...offsets].join();
    const timing = state.animation?.effect.getTiming();

    if (key !== state.animationKey ||
        Math.abs(timing.duration / duration - 1) > 0.0001) {
      stopAnimation(state);
      const filter = (level) => `${state.baseFilter} ${brightnessFilter(level)}`.trim();
      const hold = "steps(1, end)";
      state.animation = video.animate(
        [
          ...offsets.flatMap((offset) => [
            { filter: filter(lit), offset: offset / length, easing: hold },
            {
              filter: filter(darkBrightness),
              offset: (offset + visibleFrames) / length,
              easing: hold
            }
          ]),
          { filter: filter(darkBrightness), offset: 1 }
        ],
        { id: ANIMATION_ID, duration, iterations: Infinity }
      );
      state.animationKey = key;
    }

    // Switch halfway between refreshes, where timing noise can't matter.
    const startTime = now - (refreshIndex - start + 0.5) * refresh.period;
    const { animation } = state;
    const distance = startTime - animation.startTime;
    const error = distance - Math.round(distance / duration) * duration;
    if (animation.startTime === null || Math.abs(error) > refresh.period / 4) {
      animation.startTime = startTime;
    }
  }

  function stopAnimation(state) {
    state.animation?.cancel();
    state.animation = null;
    state.animationKey = "";
  }

  // Nudges the playback speed so that each video frame lasts a whole number of
  // screen refreshes, if that takes no more than the allowed change.
  function adjustSpeed(video, state) {
    if (!maxSpeedChange || !Number.isFinite(video.duration)) return;
    if (!refresh.isPrecise() || !state.frames.isPrecise()) return;

    if (video.playbackRate !== state.setRate) {
      // The page or the user changed the speed. If the page keeps undoing the
      // adjustment, leave this video alone.
      if (state.setRate && video.playbackRate === state.baseRate) {
        state.rejectedRates++;
      }
      if (!state.setRate) state.savedPitch = video.preservesPitch;
      state.baseRate = video.playbackRate;
      state.setRate = video.playbackRate;
    }
    if (state.rejectedRates >= 3 || !state.baseRate) return;

    const ratio = state.frames.period / state.baseRate / refresh.period;
    // Take the smaller of speeding up or slowing down. Near a tie, prefer
    // speeding up so that measurement noise can't flip the choice.
    const minimum = visibleFrames + 1;
    const faster = ratio / Math.max(Math.floor(ratio), minimum);
    const slower = ratio / Math.max(Math.ceil(ratio), minimum);
    const change = Math.abs(faster - 1) <= Math.abs(slower - 1) * 1.1 ? faster : slower;
    const rate = Math.abs(change - 1) <= maxSpeedChange
      ? state.baseRate * change
      : state.baseRate;

    if (Math.abs(rate / video.playbackRate - 1) > MIN_SPEED_STEP) {
      video.preservesPitch = keepPitch;
      video.playbackRate = rate;
      state.setRate = video.playbackRate;
    }
  }

  function restoreSpeed(video, state) {
    if (!state.setRate) return;
    if (video.playbackRate === state.setRate) video.playbackRate = state.baseRate;
    video.preservesPitch = state.savedPitch;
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

  function setDarkState(isDark, now) {
    if (fullPage) {
      showOverlay();
      if (visibleBrightness === 1) {
        overlay.style.opacity = overlayOpacity(isDark ? 1 - darkBrightness : 0);
      } else {
        // Brightening needs a backdrop filter, which only applies while the
        // overlay is opaque, so dim with the filter too instead of opacity.
        const brightness = isDark ? darkBrightness : visibleBrightness;
        overlay.style.opacity = overlayOpacity(1);
        overlay.style.background = brightness === 0 ? "#000" : "transparent";
        overlay.style.backdropFilter = brightnessFilter(brightness);
      }
      return;
    }

    // brightness(0) paints the video itself black, so whatever is behind it
    // never shows through. Visible frames keep a brightness filter too, so the
    // video stays on the same rendering path.
    for (const [video, state] of videos) {
      let brightness = isDark ? darkBrightness : visibleBrightness;
      let loop = null;

      if (state.callbackId) {
        if (isStalled(video, state)) {
          // Paused, ended and stalled videos stay visible instead of dark.
          brightness = 1;
          state.newFrameTime = null;
          state.beat = null;
          state.nextFlash = null;
        } else {
          // How many video frames have passed, or null if there's no new one.
          let steps = null;
          if (state.newFrameTime !== null) {
            const reported = Math.max(1, state.frameCount - state.handledCount);
            steps = state.frames.add(state.newFrameTime, reported);
            state.newFrameTime = null;
            state.handledCount = state.frameCount;
          }
          const ratio = measureRatio(video, state);
          // Firefox reports at most about 25 frames per second, so flashing on
          // each report would skip frames. Follow the beat instead.
          const flash = steadyRhythm || IS_FIREFOX
            ? steadyFlash(state, ratio, steps)
            : null;
          brightness = flash ? flash.brightness : directBrightness(state, ratio);
          loop = steadyRhythm ? flash?.loop : null;
          state.age++;
        }
      } else if (refresh.isReady()) {
        loop = {
          lit: visibleBrightness,
          start: refreshIndex - (refreshIndex % totalFrames),
          length: totalFrames,
          offsets: [0]
        };
      }

      const isAnimated = Boolean(useAnimation && loop);
      if (isAnimated) runAnimation(video, state, loop, now);
      else stopAnimation(state);

      // A page-defined transition would smear the on/off steps.
      video.style.setProperty("transition", "none", "important");
      // An !important filter would override the animation.
      video.style.setProperty(
        "filter",
        `${state.baseFilter} ${brightnessFilter(isAnimated ? 1 : brightness)}`.trim(),
        isAnimated ? "" : "important"
      );
    }
  }

  function stop() {
    totalFrames = 0;
    frameIndex = 0;
    refreshIndex = 0;
    refresh = createPeriodEstimator();

    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;

    overlay?.remove();
    overlay = null;
    for (const video of [...videos.keys()]) restoreVideo(video);
  }

  function tick(now) {
    if (!totalFrames) return;

    // After an update or removal this copy keeps running in open tabs, but the
    // popup can no longer reach it to turn it off.
    if (!chrome.runtime?.id) {
      stop();
      return;
    }

    // Counts refreshes the page was too busy to handle, too.
    refreshIndex += Math.max(1, refresh.add(now));

    if (!fullPage && framesUntilScan <= 0) {
      scanVideos();
      framesUntilScan = SCAN_INTERVAL;
      if (syncToVideo && steadyRhythm) {
        for (const [video, state] of videos) {
          if (state.callbackId && !isStalled(video, state)) adjustSpeed(video, state);
        }
      }
    }
    framesUntilScan--;

    // The first visibleFrames of each cycle are shown;
    // all remaining frames are black, or dimmed to darkBrightness.
    const isVisibleFrame = (frameIndex % totalFrames) < visibleFrames;
    setDarkState(!isVisibleFrame, now);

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
    flashes,
    darkLevel,
    steady,
    animate,
    maxSpeed,
    pitch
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

    flashesPerFrame = flashes;
    steadyRhythm = Boolean(steady);
    useAnimation = Boolean(animate);
    maxSpeedChange = maxSpeed / 100;
    keepPitch = Boolean(pitch);

    visibleFrames = visible;
    totalFrames = total;
    framesUntilScan = 0;
    rafId = requestAnimationFrame(tick);
  }

  if (IS_FIREFOX && document.readyState !== "loading") removeLeftovers();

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
      setMode({
        enabled: stored.bfiEnabled,
        visible: stored.bfiVisible,
        total: stored.bfiTotal,
        fullPage: stored.bfiFullPage,
        compensate: stored.bfiCompensate,
        sync: stored.bfiSync,
        flashes: stored.bfiFlashes,
        darkLevel: stored.bfiDarkLevel,
        steady: stored.bfiSteady,
        animate: stored.bfiAnimate,
        maxSpeed: stored.bfiMaxSpeed,
        pitch: stored.bfiKeepPitch
      });
    }
  );
})();
