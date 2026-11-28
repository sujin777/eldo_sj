/**
 * ELDO Google Services Helper — Background Service Worker
 * 1. Immediately rewrites any ungoogled-chromium substituted `9oo91e.qjz9zk` tab URL to `google.com`
 *    (fixes ERR_BLOCKED_BY_CLIENT for myaccount, wallet, passwords, support links in chrome://settings).
 * 2. Stores the visible logged-in Google account email detected from Google/YouTube pages for the
 *    ELDO Google Services popup and badge.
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
    await chrome.action.setTitle({ title: `ELDO Google 로그인: ${account.email}` }).catch(() => {});
  } else {
    await chrome.action.setBadgeText({ text: "" }).catch(() => {});
    await chrome.action.setTitle({ title: "ELDO · 내 Google 서비스 설정 (미로그인)" }).catch(() => {});
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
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
  return false;
});

chrome.storage.local.get(["eldoGoogleAccount"], (data) => {
  if (data.eldoGoogleAccount) updateBadge(data.eldoGoogleAccount);
});
