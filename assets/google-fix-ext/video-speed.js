/**
 * ELDO Video Playback Speed Overlay Controller
 * - Automatically attaches to visible HTML5 <video> elements on every website
 *   (YouTube, Shorts, Netflix, Vimeo, Udemy, Naver TV, X, Instagram, etc.).
 * - Positioned cleanly at the TOP-RIGHT corner of the playing video.
 * - Hidden (`opacity: 0`) by default; smoothly appears ONLY when hovering the
 *   top-right area of the video and disappears immediately when the mouse leaves.
 * - Shadow DOM isolated, fullscreen-aware, and never triggers player pause/click.
 */
(() => {
  if (window.__ELDO_VIDEO_SPEED_INSTALLED__) return;
  window.__ELDO_VIDEO_SPEED_INSTALLED__ = true;

  const PRESETS = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
  const MIN_RATE = 0.5;
  const MAX_RATE = 4.0;
  const STEP = 0.5;
  const HOTZONE_WIDTH = 280;
  const HOTZONE_HEIGHT = 84;

  /** @type {Map<HTMLVideoElement, { host: HTMLElement, root: ShadowRoot, panel: HTMLElement, badge: HTMLElement, presetBtns: HTMLButtonElement[], hovered: boolean, flashTimer: any }>} */
  const controllers = new Map();
  let lastPointer = { x: -9999, y: -9999 };
  let rafId = null;
  let savedRate = 1.0;
  let applyingRate = false;
  const STORAGE_KEY = "eldoVideoSpeed";

  function applyRateToElement(video, rate) {
    if (!video || Math.abs((video.playbackRate || 1.0) - rate) <= 0.005) return;
    applyingRate = true;
    try {
      video.playbackRate = rate;
    } catch {}
    setTimeout(() => {
      applyingRate = false;
    }, 50);
  }

  function applySavedRateAll() {
    for (const [video, ctrl] of controllers.entries()) {
      if (!video.isConnected) continue;
      applyRateToElement(video, savedRate);
      syncUi(video, ctrl);
    }
  }

  function savePreferredRate(rate) {
    savedRate = clampRate(rate);
    try {
      localStorage.setItem(STORAGE_KEY, String(savedRate));
    } catch {}
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        chrome.storage.local.set({ [STORAGE_KEY]: savedRate });
      }
    } catch {}
  }

  function loadPreferredRate() {
    try {
      const local = Number(localStorage.getItem(STORAGE_KEY));
      if (Number.isFinite(local) && local >= MIN_RATE && local <= MAX_RATE) {
        savedRate = clampRate(local);
      }
    } catch {}
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        chrome.storage.local.get([STORAGE_KEY], (res) => {
          const val = Number(res?.[STORAGE_KEY]);
          if (Number.isFinite(val) && val >= MIN_RATE && val <= MAX_RATE) {
            savedRate = clampRate(val);
            applySavedRateAll();
          }
        });
        chrome.storage.onChanged?.addListener((changes, area) => {
          if (area === "local" && changes[STORAGE_KEY]) {
            const val = Number(changes[STORAGE_KEY].newValue);
            if (Number.isFinite(val) && val >= MIN_RATE && val <= MAX_RATE) {
              savedRate = clampRate(val);
              applySavedRateAll();
            }
          }
        });
      }
    } catch {}
  }

  function clampRate(val) {
    const rounded = Math.round(Number(val) * 10) / 10;
    return Math.max(MIN_RATE, Math.min(MAX_RATE, Number.isFinite(rounded) ? rounded : 1.0));
  }

  function formatRate(rate) {
    const r = clampRate(rate);
    return (Number.isInteger(r) ? r.toFixed(1) : String(r)) + "x";
  }

  function getOverlayParent() {
    return document.fullscreenElement || document.documentElement || document.body;
  }

  function isVideoEligible(video) {
    if (!video || !video.isConnected) return false;
    const rect = video.getBoundingClientRect();
    if (rect.width < 160 || rect.height < 90) return false;
    if (rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) {
      return false;
    }
    const style = window.getComputedStyle(video);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
      return false;
    }
    return true;
  }

  function buildStyles() {
    return `
      :host {
        position: fixed !important;
        z-index: 2147483647 !important;
        pointer-events: none !important;
        user-select: none !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif !important;
      }
      .eldo-speed-bar {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 5px 8px;
        border-radius: 999px;
        background: rgba(14, 12, 10, 0.86);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border: 1px solid rgba(244, 206, 134, 0.42);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45), inset 0 0 12px rgba(214, 137, 42, 0.14);
        color: #f8f5ee;
        opacity: 0;
        transform: translateY(-4px);
        transition: opacity 0.16s ease, transform 0.16s ease;
        pointer-events: none;
        white-space: nowrap;
      }
      .eldo-speed-bar.visible {
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
      }
      button {
        appearance: none;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(31, 27, 23, 0.92);
        color: #f8f5ee;
        border-radius: 999px;
        height: 24px;
        min-width: 24px;
        padding: 0 7px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        line-height: 22px;
        transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
      }
      button:hover {
        background: rgba(214, 137, 42, 0.28);
        border-color: rgba(244, 206, 134, 0.65);
        color: #fff7e8;
      }
      .step-btn {
        font-size: 13px;
        padding: 0 8px;
        color: #f4ce86;
      }
      .rate-badge {
        min-width: 44px;
        background: linear-gradient(135deg, rgba(231, 183, 102, 0.24), rgba(214, 137, 42, 0.24));
        border-color: rgba(244, 206, 134, 0.55);
        color: #f4ce86;
      }
      .rate-badge.modified {
        background: linear-gradient(135deg, #e7b766, #d6892a);
        color: #0b0a09;
        border-color: transparent;
      }
      .divider {
        width: 1px;
        height: 14px;
        background: rgba(244, 206, 134, 0.24);
        margin: 0 2px;
      }
      .presets {
        display: inline-flex;
        align-items: center;
        gap: 3px;
      }
      .preset-btn.active {
        background: linear-gradient(135deg, #e7b766, #d6892a);
        color: #0b0a09;
        border-color: transparent;
      }
    `;
  }

  function syncUi(video, ctrl) {
    const rate = clampRate(video.playbackRate || 1.0);
    ctrl.badge.textContent = formatRate(rate);
    ctrl.badge.classList.toggle("modified", Math.abs(rate - 1.0) > 0.001);
    for (const btn of ctrl.presetBtns) {
      const p = Number(btn.dataset.rate);
      btn.classList.toggle("active", Math.abs(rate - p) < 0.01);
    }
  }

  function setVideoRate(video, ctrl, nextRate, flash = false) {
    const rate = clampRate(nextRate);
    savePreferredRate(rate);
    applyRateToElement(video, rate);
    syncUi(video, ctrl);
    if (flash) {
      ctrl.panel.classList.add("visible");
      if (ctrl.flashTimer) clearTimeout(ctrl.flashTimer);
      ctrl.flashTimer = setTimeout(() => {
        ctrl.flashTimer = null;
        updateAllPositions();
      }, 1200);
    }
  }

  function attachController(video) {
    if (controllers.has(video)) return;

    const host = document.createElement("div");
    host.className = "eldo-video-speed-host";
    const root = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = buildStyles();
    root.appendChild(style);

    const panel = document.createElement("div");
    panel.className = "eldo-speed-bar";
    panel.title = "ELDO 영상 재생 속도 조절 (단축키: [ 느리게 · ] 빠르게 · \\ 1.0x)";

    // Block all pointer/mouse events from bubbling into the underlying video player (prevents accidental pause/fullscreen)
    for (const evName of ["click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup"]) {
      panel.addEventListener(evName, (e) => {
        e.stopPropagation();
      });
    }

    const decBtn = document.createElement("button");
    decBtn.type = "button";
    decBtn.className = "step-btn";
    decBtn.textContent = "−";
    decBtn.title = "0.5x 느리게";

    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "rate-badge";
    badge.title = "클릭하면 1.0x 기본 속도로 초기화";

    const incBtn = document.createElement("button");
    incBtn.type = "button";
    incBtn.className = "step-btn";
    incBtn.textContent = "+";
    incBtn.title = "0.5x 빠르게";

    const divider = document.createElement("span");
    divider.className = "divider";

    const presetsWrap = document.createElement("div");
    presetsWrap.className = "presets";
    const presetBtns = PRESETS.map((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "preset-btn";
      b.dataset.rate = String(p);
      b.textContent = p === 1.0 ? "1x" : `${p}x`;
      presetsWrap.appendChild(b);
      return b;
    });

    panel.append(decBtn, badge, incBtn, divider, presetsWrap);
    root.appendChild(panel);

    const ctrl = { host, root, panel, badge, presetBtns, hovered: false, flashTimer: null };
    controllers.set(video, ctrl);

    panel.addEventListener("mouseenter", () => {
      ctrl.hovered = true;
      ctrl.panel.classList.add("visible");
    });
    panel.addEventListener("mouseleave", () => {
      ctrl.hovered = false;
      scheduleUpdate();
    });

    decBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      setVideoRate(video, ctrl, (video.playbackRate || 1.0) - STEP);
    });
    incBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      setVideoRate(video, ctrl, (video.playbackRate || 1.0) + STEP);
    });
    badge.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      setVideoRate(video, ctrl, 1.0);
    });
    for (const b of presetBtns) {
      b.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        setVideoRate(video, ctrl, Number(b.dataset.rate));
      });
    }

    let lastResetResistAt = 0;
    video.addEventListener("ratechange", () => {
      if (!applyingRate && Math.abs(savedRate - 1.0) > 0.005 && Math.abs((video.playbackRate || 1.0) - 1.0) < 0.005) {
        const now = Date.now();
        if (now - lastResetResistAt > 120) {
          lastResetResistAt = now;
          applyRateToElement(video, savedRate);
        }
      }
      syncUi(video, ctrl);
    });
    for (const evName of ["play", "playing", "loadedmetadata", "loadstart"]) {
      video.addEventListener(evName, () => {
        if (Math.abs((video.playbackRate || 1.0) - savedRate) > 0.005) {
          applyRateToElement(video, savedRate);
        }
        syncUi(video, ctrl);
        if (evName !== "loadstart") scheduleUpdate();
      });
    }

    if (Math.abs((video.playbackRate || 1.0) - savedRate) > 0.005) {
      applyRateToElement(video, savedRate);
    }
    syncUi(video, ctrl);
    const parent = getOverlayParent();
    if (parent) parent.appendChild(host);
    scheduleUpdate();
  }

  function isPointerInTopRightHotZone(rect, x, y) {
    const zoneWidth = Math.min(HOTZONE_WIDTH, Math.max(120, rect.width * 0.45));
    const zoneHeight = Math.min(HOTZONE_HEIGHT, Math.max(52, rect.height * 0.35));
    return (
      x >= rect.right - zoneWidth &&
      x <= rect.right + 4 &&
      y >= rect.top - 4 &&
      y <= rect.top + zoneHeight
    );
  }

  function updateAllPositions() {
    rafId = null;
    const overlayParent = getOverlayParent();
    for (const [video, ctrl] of controllers.entries()) {
      if (!video.isConnected) {
        if (ctrl.flashTimer) clearTimeout(ctrl.flashTimer);
        ctrl.host.remove();
        controllers.delete(video);
        continue;
      }

      // Keep host mounted inside fullscreen element when entering/leaving fullscreen
      if (overlayParent && ctrl.host.parentNode !== overlayParent) {
        overlayParent.appendChild(ctrl.host);
      }

      if (!isVideoEligible(video)) {
        if (ctrl.lastDisplay !== "none") {
          ctrl.host.style.display = "none";
          ctrl.lastDisplay = "none";
        }
        ctrl.panel.classList.remove("visible");
        continue;
      }

      const rect = video.getBoundingClientRect();
      const topStr = `${Math.max(8, Math.round(rect.top + 12))}px`;
      const rightStr = `${Math.max(8, Math.round(window.innerWidth - rect.right + 12))}px`;
      if (ctrl.lastDisplay !== "block") {
        ctrl.host.style.display = "block";
        ctrl.lastDisplay = "block";
      }
      if (ctrl.lastTop !== topStr) {
        ctrl.host.style.top = topStr;
        ctrl.lastTop = topStr;
      }
      if (ctrl.lastRight !== rightStr) {
        ctrl.host.style.right = rightStr;
        ctrl.lastRight = rightStr;
      }

      const inHotZone = isPointerInTopRightHotZone(rect, lastPointer.x, lastPointer.y);
      const shouldShow = ctrl.hovered || inHotZone || Boolean(ctrl.flashTimer);
      ctrl.panel.classList.toggle("visible", shouldShow);
    }
  }

  function scheduleUpdate() {
    if (rafId !== null || controllers.size === 0) return;
    rafId = window.requestAnimationFrame(updateAllPositions);
  }

  let scanTimer = null;
  function scanVideos() {
    scanTimer = null;
    const videos = document.querySelectorAll("video");
    for (const v of videos) attachController(v);
    if (controllers.size > 0) scheduleUpdate();
  }

  function scheduleScan() {
    if (scanTimer !== null) return;
    scanTimer = window.setTimeout(scanVideos, 120);
  }

  function hasVideoNode(nodeList) {
    for (const n of nodeList) {
      if (n.nodeType !== 1) continue;
      if (n.nodeName === "VIDEO" || (n.firstElementChild && n.querySelector("video"))) return true;
    }
    return false;
  }

  // Track pointer position globally so hover works even if the site puts a transparent click-layer over <video>
  document.addEventListener(
    "mousemove",
    (e) => {
      lastPointer.x = e.clientX;
      lastPointer.y = e.clientY;
      scheduleUpdate();
    },
    { passive: true },
  );

  document.addEventListener(
    "mouseleave",
    () => {
      lastPointer.x = -9999;
      lastPointer.y = -9999;
      scheduleUpdate();
    },
    { passive: true },
  );

  window.addEventListener("scroll", scheduleUpdate, { passive: true, capture: true });
  window.addEventListener("resize", scheduleUpdate, { passive: true });
  document.addEventListener("fullscreenchange", scheduleUpdate);

  // Keyboard shortcuts when not typing in a form field: `[` slower, `]` faster, `\` reset 1.0x
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.key !== "[" && e.key !== "]" && e.key !== "\\") return;

    // Pick the active playing video (or largest eligible video on screen)
    let targetVideo = null;
    let bestArea = 0;
    for (const [video] of controllers.entries()) {
      if (!isVideoEligible(video)) continue;
      const r = video.getBoundingClientRect();
      const area = r.width * r.height + (!video.paused ? 1e9 : 0);
      if (area > bestArea) {
        bestArea = area;
        targetVideo = video;
      }
    }
    if (!targetVideo) return;
    const ctrl = controllers.get(targetVideo);
    if (!ctrl) return;

    if (e.key === "[") setVideoRate(targetVideo, ctrl, (targetVideo.playbackRate || 1.0) - STEP, true);
    else if (e.key === "]") setVideoRate(targetVideo, ctrl, (targetVideo.playbackRate || 1.0) + STEP, true);
    else if (e.key === "\\") setVideoRate(targetVideo, ctrl, 1.0, true);
  });

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if ((m.addedNodes.length && hasVideoNode(m.addedNodes)) || (controllers.size > 0 && m.removedNodes.length && hasVideoNode(m.removedNodes))) {
        scheduleScan();
        return;
      }
    }
  });
  observer.observe(document.documentElement || document, { childList: true, subtree: true });

  loadPreferredRate();
  scanVideos();
})();
