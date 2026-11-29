/**
 * ELDO Top-Right "Open Space" Hover Bar (Inspired by Ego Lite Open Space)
 * - Sits cleanly at the top-right corner of the browser viewport.
 * - Completely hidden (`opacity: 0`, `pointer-events: none`) until you move your mouse
 *   near the top-right edge of the browser window — zero distraction while reading/watching!
 * - Lets you 1-click open Open Space Studio, maximize/wide-focus, split 70:30 or 50:50,
 *   or open the ELDO Task Command (PC Voice) Side Panel from ANY website.
 */
(() => {
  if (window !== window.top) return;
  if (window.__ELDO_OPEN_SPACE_BAR__) return;
  window.__ELDO_OPEN_SPACE_BAR__ = true;

  const host = document.createElement("div");
  host.id = "eldo-open-space-host";
  const root = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    :host {
      position: fixed !important;
      top: 6px !important;
      right: 10px !important;
      z-index: 2147483646 !important;
      pointer-events: none !important;
      user-select: none !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif !important;
    }
    .os-bar {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 7px;
      border-radius: 999px;
      background: rgba(12, 11, 9, 0.88);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(244, 206, 134, 0.45);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45), inset 0 0 10px rgba(214, 137, 42, 0.16);
      opacity: 0;
      transform: translateY(-6px);
      transition: opacity 0.16s ease, transform 0.16s ease;
      pointer-events: none;
    }
    .os-bar.visible {
      opacity: 1;
      transform: translateY(0);
      pointer-events: auto;
    }
    button {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.1);
      background: rgba(31, 27, 23, 0.92);
      color: #f8f5ee;
      border-radius: 999px;
      height: 24px;
      padding: 0 9px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
    }
    button:hover {
      background: rgba(214, 137, 42, 0.3);
      border-color: rgba(244, 206, 134, 0.7);
      color: #fff7e8;
    }
    button.primary {
      background: linear-gradient(135deg, #e7b766, #d6892a);
      color: #0b0a09;
      border-color: transparent;
      font-weight: 800;
    }
    button.primary:hover {
      filter: brightness(1.08);
      color: #0b0a09;
    }
  `;

  const bar = document.createElement("div");
  bar.className = "os-bar";

  const makeBtn = (label, title, cls, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.title = title;
    if (cls) b.className = cls;
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return b;
  };

  const screenPayload = () => ({
    availLeft: window.screen?.availLeft ?? 0,
    availTop: window.screen?.availTop ?? 0,
    availWidth: window.screen?.availWidth ?? window.innerWidth,
    availHeight: window.screen?.availHeight ?? window.innerHeight,
  });

  const openSpaceBtn = makeBtn("◫ Open Space", "ELDO 넓은 작업공간(Open Space) 열기 (Alt+Shift+O)", "primary", () => {
    chrome.runtime.sendMessage({ type: "ELDO_OPEN_SPACE_HUB" }).catch(() => {});
  });
  const wideBtn = makeBtn("⛶ 넓게", "현재 창 최대화 / 일반 크기 전환", "", () => {
    chrome.runtime.sendMessage({ type: "ELDO_LAYOUT_WIDE", mode: "maximize" }).catch(() => {});
  });
  const split70Btn = makeBtn("◧ 70:30", "왼쪽 70% 넓은 작업창 + 오른쪽 30% Open Space 분할", "", () => {
    chrome.runtime.sendMessage({ type: "ELDO_LAYOUT_SPLIT", ratio: 0.7, screen: screenPayload() }).catch(() => {});
  });
  const split50Btn = makeBtn("◫ 50:50", "좌우 50:50 듀얼 작업창 분할", "", () => {
    chrome.runtime.sendMessage({ type: "ELDO_LAYOUT_SPLIT", ratio: 0.5, screen: screenPayload() }).catch(() => {});
  });
  const cmdBtn = makeBtn("🎙️ 작업지시", "ELDO · 작업지시 사이드 패널 (PC 음성인식)", "", () => {
    chrome.runtime.sendMessage({ type: "ELDO_OPEN_COMMAND_PANEL" }).catch(() => {});
  });

  bar.append(openSpaceBtn, wideBtn, split70Btn, split50Btn, cmdBtn);
  root.append(style, bar);

  let hovered = false;
  bar.addEventListener("mouseenter", () => {
    hovered = true;
    bar.classList.add("visible");
  });
  bar.addEventListener("mouseleave", () => {
    hovered = false;
    bar.classList.remove("visible");
  });

  document.addEventListener(
    "mousemove",
    (e) => {
      // Reveal cleanly only when cursor approaches the very top-right edge of the browser viewport
      const inTopRightEdge = e.clientX >= window.innerWidth - 360 && e.clientY <= 44;
      bar.classList.toggle("visible", hovered || inTopRightEdge);
    },
    { passive: true },
  );

  document.addEventListener(
    "mouseleave",
    () => {
      hovered = false;
      bar.classList.remove("visible");
    },
    { passive: true },
  );

  (document.documentElement || document.body).appendChild(host);
})();
