/**
 * Detects the currently signed-in Google email from visible Google/YouTube UI labels
 * (no password or cookie access) and reports it to the ELDO Google Services popup.
 */
(() => {
  const EMAIL_RE = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

  function extractGoogleAccount() {
    // 1. Google Account avatar aria-label (works on google.com, myaccount.google.com, mail, drive, wallet)
    const avatarSelectors = [
      'a[aria-label*="@"]',
      'button[aria-label*="@"]',
      'a[href*="SignOutOptions"]',
      '[data-email*="@"]',
      'yt-formatted-string#email',
      '#email',
    ];
    for (const sel of avatarSelectors) {
      const nodes = document.querySelectorAll(sel);
      for (const el of nodes) {
        const attr = el.getAttribute("data-email") || el.getAttribute("aria-label") || el.textContent || "";
        const m = EMAIL_RE.exec(attr);
        if (m) {
          const email = m[1];
          let name = "";
          const nameMatch = /Google\s*(?:계정|Account)\s*[:：]\s*([^\n(]+)/i.exec(attr);
          if (nameMatch) name = nameMatch[1].trim();
          return { email, name, source: location.hostname };
        }
      }
    }
    return null;
  }

  function scanAndSend() {
    const found = extractGoogleAccount();
    if (found?.email) {
      chrome.runtime.sendMessage({ type: "ELDO_GOOGLE_ACCOUNT", ...found }).catch(() => {});
      return true;
    }
    return false;
  }

  if (!scanAndSend()) {
    setTimeout(scanAndSend, 1800);
    setTimeout(scanAndSend, 4500);
  }
})();
