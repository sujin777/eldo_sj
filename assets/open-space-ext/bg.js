/**
 * ELDO · Open Space (Ego-Lite-style Spaces Grid & Thumbnail Switcher)
 */
const spaceThumbnails = new Map();
const captureTimers = new Map();

function scheduleCapture(windowId, delayMs = 250) {
  if (!windowId || windowId < 0) return;
  const prev = captureTimers.get(windowId);
  if (prev) clearTimeout(prev);
  captureTimers.set(
    windowId,
    setTimeout(() => {
      captureTimers.delete(windowId);
      captureWindowThumbnail(windowId);
    }, delayMs),
  );
}

async function captureWindowThumbnail(windowId) {
  if (!windowId || windowId < 0) return null;
  try {
    const [activeTab] = await chrome.tabs.query({ windowId, active: true });
    if (!activeTab || !activeTab.url || activeTab.url.startsWith("chrome://") || activeTab.url.includes("spaces-grid.html")) {
      return spaceThumbnails.get(String(windowId)) || null;
    }
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 55 });
    if (dataUrl) {
      spaceThumbnails.set(String(windowId), dataUrl);
      return dataUrl;
    }
  } catch {}
  return spaceThumbnails.get(String(windowId)) || null;
}

async function openSpacesGrid(sourceWindowId = null) {
  if (sourceWindowId) await captureWindowThumbnail(sourceWindowId);
  const gridUrl = chrome.runtime.getURL("spaces-grid.html");
  try {
    const existing = await chrome.tabs.query({ url: gridUrl });
    if (existing.length && existing[0].id) {
      await chrome.tabs.update(existing[0].id, { active: true });
      if (existing[0].windowId) await chrome.windows.update(existing[0].windowId, { focused: true });
      return { ok: true, reused: true };
    }
  } catch {}
  await chrome.tabs.create({ url: gridUrl, active: true });
  return { ok: true, reused: false };
}

async function createNewSpaceWindow({ name = "", url = "", screen = null } = {}) {
  const data = await chrome.storage.local.get(["eldoSpacesMeta"]);
  const meta = data.eldoSpacesMeta || { nextNum: 2, names: {} };
  const spaceLabel = name || `Space ${meta.nextNum || 2}`;
  meta.nextNum = (meta.nextNum || 2) + 1;

  const targetUrl = url || chrome.runtime.getURL(`space-home.html?space=${encodeURIComponent(spaceLabel)}`);
  const opts = { url: targetUrl, type: "normal", focused: true };
  if (screen && screen.availWidth) {
    opts.left = Math.round((screen.availLeft || 0) + 40);
    opts.top = Math.round((screen.availTop || 0) + 30);
    opts.width = Math.max(960, Math.round((screen.availWidth || 1280) * 0.85));
    opts.height = Math.max(700, Math.round((screen.availHeight || 860) * 0.88));
  }

  const win = await chrome.windows.create(opts);
  if (win?.id) {
    meta.names[String(win.id)] = spaceLabel;
    await chrome.storage.local.set({ eldoSpacesMeta: meta });
  }
  return { ok: true, windowId: win?.id || null, name: spaceLabel };
}

async function listSpaceWindows() {
  const [wins, data] = await Promise.all([
    chrome.windows.getAll({ populate: true, windowTypes: ["normal"] }),
    chrome.storage.local.get(["eldoSpacesMeta"]),
  ]);
  const names = data.eldoSpacesMeta?.names || {};
  const list = await Promise.all(
    (wins || []).map(async (w, i) => {
      const activeTab = (w.tabs || []).find((t) => t.active) || (w.tabs || [])[0];
      let thumb = spaceThumbnails.get(String(w.id)) || null;
      if (!thumb && w.focused) {
        thumb = await captureWindowThumbnail(w.id);
      }
      return {
        id: w.id,
        focused: Boolean(w.focused),
        name: names[String(w.id)] || (i === 0 ? "Space" : `Space ${i + 1}`),
        tabCount: (w.tabs || []).length,
        activeTitle: activeTab?.title || "새 탭",
        activeUrl: activeTab?.url || "",
        favIconUrl: activeTab?.favIconUrl || "",
        thumbnail: thumb,
      };
    }),
  );
  return list;
}

chrome.action.onClicked.addListener(async (tab) => {
  await openSpacesGrid(tab?.windowId || null);
});

chrome.tabs.onActivated.addListener(({ windowId }) => {
  scheduleCapture(windowId, 250);
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab?.active && tab.windowId) {
    scheduleCapture(tab.windowId, 300);
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId > 0) scheduleCapture(windowId, 250);
});

chrome.windows.onRemoved.addListener((windowId) => {
  spaceThumbnails.delete(String(windowId));
  const t = captureTimers.get(windowId);
  if (t) {
    clearTimeout(t);
    captureTimers.delete(windowId);
  }
});

chrome.commands?.onCommand?.addListener(async (command) => {
  if (command === "open-spaces-grid") {
    const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
    await openSpacesGrid(win?.id || null);
  } else if (command === "new-space") {
    await createNewSpaceWindow();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "ELDO_OPEN_SPACES_GRID") {
    openSpacesGrid(msg.windowId || null)
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg?.type === "ELDO_CREATE_NEW_SPACE") {
    createNewSpaceWindow({ name: msg.name || "", url: msg.url || "", screen: msg.screen || null })
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg?.type === "ELDO_LIST_SPACES") {
    listSpaceWindows()
      .then((spaces) => sendResponse({ ok: true, spaces }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg?.type === "ELDO_FOCUS_SPACE" && msg.windowId) {
    chrome.windows
      .update(Number(msg.windowId), { focused: true })
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg?.type === "ELDO_RENAME_SPACE" && msg.windowId) {
    chrome.storage.local
      .get(["eldoSpacesMeta"])
      .then((data) => {
        const meta = data.eldoSpacesMeta || { nextNum: 2, names: {} };
        meta.names[String(msg.windowId)] = String(msg.name || "").trim() || "Space";
        return chrome.storage.local.set({ eldoSpacesMeta: meta });
      })
      .then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === "ELDO_CLOSE_SPACE" && msg.windowId) {
    spaceThumbnails.delete(String(msg.windowId));
    chrome.windows
      .remove(Number(msg.windowId))
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  return false;
});
