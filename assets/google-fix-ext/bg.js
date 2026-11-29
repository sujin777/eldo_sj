/**
 * ELDO · 작업지시, Open Space & Google Services Helper — Background Service Worker
 */
const DUMMY_DOMAIN_RE = /9oo91e\.qjz9zk/gi;

function fixSubstitutedUrl(url) {
  if (!url || !DUMMY_DOMAIN_RE.test(url)) return null;
  DUMMY_DOMAIN_RE.lastIndex = 0;
  return url.replace(DUMMY_DOMAIN_RE, "google.com");
}

function redirectIfSubstituted(tabId, url) {
  const fixed = fixSubstitutedUrl(url);
  if (fixed && fixed !== url) {
    chrome.tabs.update(tabId, { url: fixed }).catch(() => {});
  }
}

chrome.tabs.onCreated.addListener((tab) => {
  if (tab.id) redirectIfSubstituted(tab.id, tab.pendingUrl || tab.url);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  redirectIfSubstituted(tabId, changeInfo.url || tab.pendingUrl || tab.url);
});

async function updateBadge(account) {
  if (account?.email) {
    await chrome.action.setBadgeText({ text: "ON" }).catch(() => {});
    await chrome.action.setBadgeBackgroundColor({ color: "#34d399" }).catch(() => {});
    await chrome.action.setTitle({ title: `ELDO · 작업지시 & Open Space (${account.email})` }).catch(() => {});
  } else {
    await chrome.action.setBadgeText({ text: "" }).catch(() => {});
    await chrome.action.setTitle({ title: "ELDO · 작업지시 & Open Space" }).catch(() => {});
  }
}

async function openOrFocusExtensionPage(pageName) {
  const url = chrome.runtime.getURL(pageName);
  try {
    const existing = await chrome.tabs.query({ url });
    if (existing.length && existing[0].id) {
      await chrome.tabs.update(existing[0].id, { active: true });
      if (existing[0].windowId) {
        await chrome.windows.update(existing[0].windowId, { focused: true });
      }
      return { ok: true, reused: true, tabId: existing[0].id };
    }
  } catch {}
  const created = await chrome.tabs.create({ url });
  return { ok: true, reused: false, tabId: created.id };
}

async function openCommandSidePanel(windowId) {
  try {
    let winId = windowId;
    if (!winId) {
      const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
      winId = win?.id;
    }
    if (winId && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ windowId: winId });
      return { ok: true, mode: "sidePanel" };
    }
  } catch {}
  return openOrFocusExtensionPage("command-panel.html");
}

async function applySplitLayout({ ratio = 0.5, rightUrl = "", screen = null, sourceWindowId = null } = {}) {
  const win = sourceWindowId
    ? await chrome.windows.get(sourceWindowId).catch(() => null)
    : await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
  if (!win?.id) return { ok: false, error: "No active browser window" };

  const availLeft = Number(screen?.availLeft ?? 0);
  const availTop = Number(screen?.availTop ?? 0);
  const availWidth = Number(screen?.availWidth ?? 1440);
  const availHeight = Number(screen?.availHeight ?? 900);
  const clampedRatio = Math.max(0.35, Math.min(0.75, Number(ratio) || 0.5));
  const leftW = Math.round(availWidth * clampedRatio);
  const rightW = Math.max(360, availWidth - leftW);

  // Move & size primary window to left side
  await chrome.windows.update(win.id, {
    state: "normal",
    left: Math.round(availLeft),
    top: Math.round(availTop),
    width: leftW,
    height: Math.round(availHeight),
  });

  const targetUrl = rightUrl || chrome.runtime.getURL("open-space.html");
  const rightWin = await chrome.windows.create({
    url: targetUrl,
    type: "normal",
    left: Math.round(availLeft + leftW),
    top: Math.round(availTop),
    width: rightW,
    height: Math.round(availHeight),
    focused: true,
  });

  return { ok: true, leftWindowId: win.id, rightWindowId: rightWin?.id || null, ratio: clampedRatio };
}

async function toggleWindowWide({ mode = "maximize", sourceWindowId = null } = {}) {
  const win = sourceWindowId
    ? await chrome.windows.get(sourceWindowId).catch(() => null)
    : await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
  if (!win?.id) return { ok: false, error: "No active browser window" };

  if (mode === "fullscreen") {
    const next = win.state === "fullscreen" ? "maximized" : "fullscreen";
    await chrome.windows.update(win.id, { state: next });
    return { ok: true, state: next };
  }
  const next = win.state === "maximized" ? "normal" : "maximized";
  await chrome.windows.update(win.id, { state: next });
  return { ok: true, state: next };
}

chrome.commands?.onCommand?.addListener(async (command) => {
  if (command === "open-command-panel") {
    await openCommandSidePanel(null);
  } else if (command === "open-space") {
    await openOrFocusExtensionPage("open-space.html");
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "ELDO_GOOGLE_ACCOUNT" && msg.email) {
    const account = {
      email: String(msg.email).trim(),
      name: msg.name ? String(msg.name).trim() : "",
      source: msg.source || "web",
      updatedAt: new Date().toISOString(),
    };
    chrome.storage.local.set({ eldoGoogleAccount: account }, () => {
      updateBadge(account);
      sendResponse({ ok: true, account });
    });
    return true;
  }

  if (msg?.type === "ELDO_GET_ACCOUNT") {
    chrome.storage.local.get(["eldoGoogleAccount"], (data) => {
      sendResponse({ ok: true, account: data.eldoGoogleAccount || null });
    });
    return true;
  }

  if (msg?.type === "ELDO_OPEN_COMMAND_PANEL") {
    openCommandSidePanel(msg.windowId || sender?.tab?.windowId)
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }

  if (msg?.type === "ELDO_OPEN_SPACE_HUB") {
    openOrFocusExtensionPage("open-space.html")
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }

  if (msg?.type === "ELDO_LAYOUT_WIDE") {
    toggleWindowWide({ mode: msg.mode || "maximize", sourceWindowId: msg.windowId || sender?.tab?.windowId })
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }

  if (msg?.type === "ELDO_LAYOUT_SPLIT") {
    applySplitLayout({
      ratio: msg.ratio ?? 0.5,
      rightUrl: msg.rightUrl || "",
      screen: msg.screen || null,
      sourceWindowId: msg.windowId || sender?.tab?.windowId,
    })
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }

  if (msg?.type === "ELDO_GET_ALL_TABS") {
    chrome.tabs.query({}, (tabs) => {
      sendResponse({
        ok: true,
        tabs: (tabs || []).map((t) => ({
          id: t.id,
          windowId: t.windowId,
          title: t.title || "(제목 없음)",
          url: t.url || "",
          active: Boolean(t.active),
          pinned: Boolean(t.pinned),
          favIconUrl: t.favIconUrl || "",
        })),
      });
    });
    return true;
  }

  if (msg?.type === "ELDO_FOCUS_TAB" && msg.tabId) {
    chrome.tabs
      .update(Number(msg.tabId), { active: true })
      .then(async (t) => {
        if (t?.windowId) await chrome.windows.update(t.windowId, { focused: true });
        sendResponse({ ok: true });
      })
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }

  if (msg?.type === "ELDO_CLOSE_TAB" && msg.tabId) {
    chrome.tabs
      .remove(Number(msg.tabId))
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }

  return false;
});

chrome.storage.local.get(["eldoGoogleAccount"], (data) => {
  if (data.eldoGoogleAccount) updateBadge(data.eldoGoogleAccount);
});
