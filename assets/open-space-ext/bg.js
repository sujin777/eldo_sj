/**
 * ELDO · Open Space (2x2 Grid Button) Background Service Worker
 * Creates and manages multiple independent browser Spaces (windows + named workspaces).
 */
async function createNewSpaceWindow({ name = "", url = "", screen = null } = {}) {
  const data = await chrome.storage.local.get(["eldoSpacesMeta"]);
  const meta = data.eldoSpacesMeta || { nextNum: 2, names: {} };
  const spaceLabel = name || `스페이스 ${meta.nextNum || 2}`;
  meta.nextNum = (meta.nextNum || 2) + 1;

  const targetUrl = url || chrome.runtime.getURL(`space-home.html?space=${encodeURIComponent(spaceLabel)}`);
  const opts = {
    url: targetUrl,
    type: "normal",
    focused: true,
  };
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
  return (wins || []).map((w, idx) => ({
    id: w.id,
    focused: Boolean(w.focused),
    name: names[String(w.id)] || (idx === 0 ? "기본 스페이스" : `스페이스 ${idx + 1}`),
    tabCount: (w.tabs || []).length,
    activeTitle: (w.tabs || []).find((t) => t.active)?.title || "",
  }));
}

chrome.commands?.onCommand?.addListener(async (command) => {
  if (command === "new-space") {
    await createNewSpaceWindow();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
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
    chrome.storage.local.get(["eldoSpacesMeta"]).then((data) => {
      const meta = data.eldoSpacesMeta || { nextNum: 2, names: {} };
      meta.names[String(msg.windowId)] = String(msg.name || "").trim() || "스페이스";
      return chrome.storage.local.set({ eldoSpacesMeta: meta });
    }).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === "ELDO_CLOSE_SPACE" && msg.windowId) {
    chrome.windows
      .remove(Number(msg.windowId))
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  return false;
});
