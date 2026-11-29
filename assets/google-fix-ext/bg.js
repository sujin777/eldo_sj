/**
 * ELDO · 작업지시 & Google Services Helper — Background Service Worker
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
    await chrome.action.setTitle({ title: `ELDO · 작업지시 (${account.email})` }).catch(() => {});
  } else {
    await chrome.action.setBadgeText({ text: "" }).catch(() => {});
    await chrome.action.setTitle({ title: "ELDO · 작업지시 (PC 음성인식 · 비서 · 일정)" }).catch(() => {});
  }
}

chrome.commands?.onCommand?.addListener(async (command) => {
  if (command === "open-command-panel") {
    try {
      const [win] = await chrome.windows.getAll({ windowTypes: ["normal"] });
      if (win?.id && chrome.sidePanel?.open) {
        await chrome.sidePanel.open({ windowId: win.id });
        return;
      }
    } catch {}
    chrome.tabs.create({ url: chrome.runtime.getURL("command-panel.html") }).catch(() => {});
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
    const winId = msg.windowId || sender?.tab?.windowId;
    if (winId && chrome.sidePanel?.open) {
      chrome.sidePanel
        .open({ windowId: winId })
        .then(() => sendResponse({ ok: true, mode: "sidePanel" }))
        .catch(() => {
          chrome.tabs.create({ url: chrome.runtime.getURL("command-panel.html") });
          sendResponse({ ok: true, mode: "tab" });
        });
      return true;
    }
    chrome.tabs.create({ url: chrome.runtime.getURL("command-panel.html") });
    sendResponse({ ok: true, mode: "tab" });
    return true;
  }
  return false;
});

chrome.storage.local.get(["eldoGoogleAccount"], (data) => {
  if (data.eldoGoogleAccount) updateBadge(data.eldoGoogleAccount);
});
