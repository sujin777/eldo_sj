/**
 * ELDO · Open Space Studio Controller
 * Manages custom Workspaces (Spaces), wide canvas focus, real multi-window split layouts,
 * live open-tab switching, auto-saved per-space notes, quick task commands, and calendar preview.
 */
const SERVER_BASE = "http://127.0.0.1:8765";
const EXT_HEADERS = {
  "content-type": "application/json",
  "x-eldo-extension": "eldo-command-panel",
};

const DEFAULT_SPACES = [
  {
    id: "work",
    label: "💼 업무",
    links: [
      { name: "📅 Google 캘린더", url: "https://calendar.google.com/" },
      { name: "📄 Google Docs", url: "https://docs.google.com/" },
      { name: "📧 Gmail", url: "https://mail.google.com/" },
      { name: "🐙 GitHub (eldo_sj)", url: "https://github.com/sujin777/eldo_sj" },
    ],
    notes: "",
  },
  {
    id: "creator",
    label: "🎬 크리에이터",
    links: [
      { name: "▶ YouTube Studio", url: "https://studio.youtube.com/" },
      { name: "▶ YouTube", url: "https://www.youtube.com/" },
      { name: "✍️ 네이버 블로그", url: "https://section.blog.naver.com/" },
      { name: "🧵 Threads", url: "https://www.threads.net/" },
    ],
    notes: "",
  },
  {
    id: "research",
    label: "🔍 리서치·쇼핑",
    links: [
      { name: "📈 Google Trends KR", url: "https://trends.google.com/trending?geo=KR" },
      { name: "🛍️ 쿠팡", url: "https://www.coupang.com/" },
      { name: "📦 Amazon US", url: "https://www.amazon.com/gp/bestsellers" },
      { name: "🏛️ 기업마당", url: "https://www.bizinfo.go.kr/" },
    ],
    notes: "",
  },
  {
    id: "personal",
    label: "✨ 나만의 공간",
    links: [
      { name: "🤖 ELDO 대시보드", url: "http://127.0.0.1:8765/" },
      { name: "🎙️ PC 음성 작업지시", url: chrome.runtime.getURL("command-panel.html") },
    ],
    notes: "",
  },
];

let spaces = [];
let activeSpaceId = "work";
let allTabsCache = [];
let saveTimer = null;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

function getActiveSpace() {
  return spaces.find((s) => s.id === activeSpaceId) || spaces[0];
}

function persistSpaces() {
  chrome.storage.local.set({ eldoOpenSpaces: spaces, eldoActiveSpaceId: activeSpaceId });
}

function screenPayload() {
  return {
    availLeft: window.screen?.availLeft ?? 0,
    availTop: window.screen?.availTop ?? 0,
    availWidth: window.screen?.availWidth ?? window.innerWidth,
    availHeight: window.screen?.availHeight ?? window.innerHeight,
  };
}

function renderSpaces() {
  const tabsEl = document.getElementById("spaceTabs");
  tabsEl.innerHTML = spaces
    .map(
      (s) =>
        `<button class="sec sm ${s.id === activeSpaceId ? "active" : ""}" data-space="${esc(s.id)}">${esc(s.label)}</button>`,
    )
    .join("");
  for (const b of tabsEl.querySelectorAll("button[data-space]")) {
    b.addEventListener("click", () => {
      activeSpaceId = b.dataset.space;
      persistSpaces();
      renderSpaces();
    });
  }

  const sp = getActiveSpace();
  if (!sp) return;
  document.getElementById("activeSpaceName").textContent = sp.label;
  document.getElementById("notesSpaceLabel").textContent = sp.label;
  document.getElementById("spaceNotes").value = sp.notes || "";

  const grid = document.getElementById("spaceLinksGrid");
  if (!sp.links.length) {
    grid.innerHTML = '<div class="sub">아직 바로가기가 없습니다. 위에서 추가하거나 현재 열린 탭을 저장해 보세요.</div>';
  } else {
    grid.innerHTML = sp.links
      .map(
        (item, idx) =>
          `<div class="site-tile" data-open="${esc(item.url)}">` +
          `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(item.name)}</span>` +
          `<button class="danger sm" data-rm="${idx}" style="padding:2px 6px;">×</button>` +
          `</div>`,
      )
      .join("");
    for (const tile of grid.querySelectorAll(".site-tile")) {
      tile.addEventListener("click", () => chrome.tabs.create({ url: tile.dataset.open }));
    }
    for (const rm of grid.querySelectorAll("button[data-rm]")) {
      rm.addEventListener("click", (e) => {
        e.stopPropagation();
        sp.links.splice(Number(rm.dataset.rm), 1);
        persistSpaces();
        renderSpaces();
      });
    }
  }
}

async function refreshTabs() {
  chrome.runtime.sendMessage({ type: "ELDO_GET_ALL_TABS" }, (res) => {
    allTabsCache = res?.tabs || [];
    renderTabs();
  });
}

function renderTabs() {
  const q = (document.getElementById("tabSearch").value || "").trim().toLowerCase();
  const filtered = q
    ? allTabsCache.filter((t) => `${t.title} ${t.url}`.toLowerCase().includes(q))
    : allTabsCache;
  document.getElementById("tabCount").textContent = String(filtered.length);
  const el = document.getElementById("openTabsList");
  if (!filtered.length) {
    el.innerHTML = '<div class="sub">일치하는 탭이 없습니다.</div>';
    return;
  }
  el.innerHTML = filtered
    .map(
      (t) =>
        `<div class="tab-item ${t.active ? "active" : ""}" data-tab="${t.id}" title="${esc(t.url)}">` +
        `<span class="tab-title">${esc(t.title)}</span>` +
        `<button class="sec sm" data-close="${t.id}" style="padding:2px 6px;">×</button>` +
        `</div>`,
    )
    .join("");
  for (const row of el.querySelectorAll(".tab-item")) {
    row.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "ELDO_FOCUS_TAB", tabId: Number(row.dataset.tab) });
    });
  }
  for (const closeBtn of el.querySelectorAll("button[data-close]")) {
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      chrome.runtime.sendMessage({ type: "ELDO_CLOSE_TAB", tabId: Number(closeBtn.dataset.close) }, () => refreshTabs());
    });
  }
}

async function refreshServerAndCal() {
  const pill = document.getElementById("serverPill");
  const calEl = document.getElementById("osCalList");
  try {
    const h = await fetch(SERVER_BASE + "/api/health", { signal: AbortSignal.timeout(1500) });
    if (!h.ok) throw new Error("offline");
    pill.textContent = "● AI 비서 서버 연결됨";
    pill.style.color = "var(--ok)";

    const r = await fetch(SERVER_BASE + "/api/calendar", { headers: EXT_HEADERS });
    const data = await r.json();
    const events = data?.events || [];
    calEl.innerHTML = events.length
      ? events
          .slice(0, 8)
          .map(
            (e) =>
              `<div class="tab-item" data-gurl="${esc(e.googleCalendarUrl)}">` +
              `<span class="tab-title"><strong>${esc(e.title)}</strong> <span class="sub">${esc(e.date)} ${esc(e.startTime || "")}</span></span>` +
              `<span class="sub">↗</span></div>`,
          )
          .join("")
      : '<div class="sub">등록된 일정이 없습니다.</div>';
    for (const row of calEl.querySelectorAll("[data-gurl]")) {
      row.addEventListener("click", () => chrome.tabs.create({ url: row.dataset.gurl }));
    }
  } catch {
    pill.textContent = "○ 브라우저 단독 모드 (Run.bat 실행 시 AI 연동)";
    pill.style.color = "var(--muted)";
    calEl.innerHTML = '<div class="sub">로컬 서버(Run.bat / eldo mobile) 실행 시 일정이 표시됩니다.</div>';
  }
}

async function runOsCommand() {
  const inp = document.getElementById("osCmdInput");
  const out = document.getElementById("osCmdOut");
  const text = inp.value.trim();
  if (!text) return;
  inp.value = "";

  if (/^https?:\/\//i.test(text)) {
    chrome.tabs.create({ url: text });
    return;
  }
  out.style.display = "block";
  out.textContent = "실행 중...";
  try {
    const res = await fetch(SERVER_BASE + "/api/chat", {
      method: "POST",
      headers: EXT_HEADERS,
      body: JSON.stringify({ topic: "open-space", message: text }),
    });
    const data = await res.json();
    out.textContent = data?.reply || data?.error || "완료";
    await refreshServerAndCal();
  } catch {
    chrome.tabs.create({ url: "https://www.google.com/search?q=" + encodeURIComponent(text) });
    out.textContent = `🔍 Google에서 "${text}" 검색 결과를 열었습니다.`;
  }
}

/* ---------------- Wire Controls ---------------- */

document.getElementById("toggleWideFocusBtn").addEventListener("click", (e) => {
  const ws = document.getElementById("workspaceRoot");
  const isWide = ws.classList.toggle("wide-focus");
  e.target.textContent = isWide ? "↔ 사이드 패널 펼치기" : "↔ 캔버스 넓게";
});

document.getElementById("layoutMaxBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "ELDO_LAYOUT_WIDE", mode: "maximize" });
});
document.getElementById("layoutFullBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "ELDO_LAYOUT_WIDE", mode: "fullscreen" });
});
document.getElementById("layout70Btn").addEventListener("click", () => {
  chrome.runtime.sendMessage({
    type: "ELDO_LAYOUT_SPLIT",
    ratio: 0.7,
    rightUrl: chrome.runtime.getURL("command-panel.html"),
    screen: screenPayload(),
  });
});
document.getElementById("layout50Btn").addEventListener("click", () => {
  chrome.runtime.sendMessage({
    type: "ELDO_LAYOUT_SPLIT",
    ratio: 0.5,
    rightUrl: "https://www.google.com/",
    screen: screenPayload(),
  });
});
document.getElementById("openCmdSideBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "ELDO_OPEN_COMMAND_PANEL" });
});
document.getElementById("osCmdSend").addEventListener("click", runOsCommand);
document.getElementById("osCmdInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") runOsCommand();
});
document.getElementById("osDashboardBtn").addEventListener("click", () => chrome.tabs.create({ url: SERVER_BASE + "/" }));
document.getElementById("openCalDashBtn").addEventListener("click", () => chrome.tabs.create({ url: SERVER_BASE + "/#calendar" }));
document.getElementById("refreshTabsBtn").addEventListener("click", refreshTabs);
document.getElementById("tabSearch").addEventListener("input", renderTabs);

document.getElementById("addSiteBtn").addEventListener("click", () => {
  const name = document.getElementById("newSiteName").value.trim();
  const url = document.getElementById("newSiteUrl").value.trim();
  if (!url) return;
  const fullUrl = /^https?:\/\//i.test(url) ? url : "https://" + url;
  getActiveSpace().links.push({ name: name || fullUrl.replace(/^https?:\/\//, "").slice(0, 22), url: fullUrl });
  document.getElementById("newSiteName").value = "";
  document.getElementById("newSiteUrl").value = "";
  persistSpaces();
  renderSpaces();
});

document.getElementById("launchSpaceAllBtn").addEventListener("click", () => {
  for (const l of getActiveSpace().links) chrome.tabs.create({ url: l.url, active: false });
});

document.getElementById("saveCurrentTabsBtn").addEventListener("click", () => {
  const sp = getActiveSpace();
  const existing = new Set(sp.links.map((l) => l.url));
  let added = 0;
  for (const t of allTabsCache) {
    if (!t.url || !/^https?:\/\//i.test(t.url) || existing.has(t.url)) continue;
    sp.links.push({ name: t.title.slice(0, 24), url: t.url });
    existing.add(t.url);
    added++;
  }
  persistSpaces();
  renderSpaces();
  alert(`현재 열려 있는 웹 탭 ${added}개를 "${sp.label}" 공간에 저장했습니다.`);
});

document.getElementById("spaceNotes").addEventListener("input", (e) => {
  const sp = getActiveSpace();
  sp.notes = e.target.value;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    persistSpaces();
    document.getElementById("notesSavedAt").textContent = "자동 저장됨 " + new Date().toTimeString().slice(0, 5);
  }, 300);
});

document.getElementById("saveToMemoryBtn").addEventListener("click", async () => {
  const note = document.getElementById("spaceNotes").value.trim();
  if (!note) return;
  try {
    const res = await fetch(SERVER_BASE + "/api/memory", {
      method: "POST",
      headers: EXT_HEADERS,
      body: JSON.stringify({ note: `[Open Space:${getActiveSpace().label}] ${note.slice(0, 300)}`, tag: "open-space" }),
    });
    if (res.ok) alert("✅ AI 비서 장기 기억(MEMORY.md)에 저장되었습니다!");
  } catch {
    alert("로컬 비서 서버(Run.bat / eldo mobile)가 꺼져 있습니다.");
  }
});

chrome.storage.local.get(["eldoOpenSpaces", "eldoActiveSpaceId"], (data) => {
  spaces = Array.isArray(data.eldoOpenSpaces) && data.eldoOpenSpaces.length ? data.eldoOpenSpaces : DEFAULT_SPACES;
  activeSpaceId = data.eldoActiveSpaceId || spaces[0].id;
  renderSpaces();
  refreshTabs();
  refreshServerAndCal();
});
