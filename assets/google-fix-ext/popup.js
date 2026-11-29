const SERVER_BASE = "http://127.0.0.1:8765";

function openTab(url) {
  chrome.tabs.create({ url });
}

for (const el of document.querySelectorAll(".svc")) {
  el.addEventListener("click", (e) => {
    e.preventDefault();
    openTab(el.dataset.url);
  });
}

document.getElementById("loginBtn").addEventListener("click", () => {
  openTab("https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmyaccount.google.com%2F");
});

document.getElementById("dashBtn").addEventListener("click", (e) => {
  e.preventDefault();
  openTab(SERVER_BASE + "/");
});

document.getElementById("openSidePanelBtn").addEventListener("click", async () => {
  try {
    const win = await chrome.windows.getCurrent();
    if (win?.id && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ windowId: win.id });
      window.close();
      return;
    }
  } catch {}
  openTab(chrome.runtime.getURL("command-panel.html"));
});

document.getElementById("openSpaceBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "ELDO_OPEN_SPACE_HUB" }, () => window.close());
});

const getScreen = () => ({
  availLeft: window.screen?.availLeft ?? 0,
  availTop: window.screen?.availTop ?? 0,
  availWidth: window.screen?.availWidth ?? 1440,
  availHeight: window.screen?.availHeight ?? 900,
});

document.getElementById("popWideBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "ELDO_LAYOUT_WIDE", mode: "maximize" }, () => window.close());
});
document.getElementById("popSplit70Btn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "ELDO_LAYOUT_SPLIT", ratio: 0.7, screen: getScreen() }, () => window.close());
});
document.getElementById("popSplit50Btn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "ELDO_LAYOUT_SPLIT", ratio: 0.5, screen: getScreen() }, () => window.close());
});

async function runQuickPopupCommand() {
  const inp = document.getElementById("quickCmdInput");
  const out = document.getElementById("quickCmdReply");
  const text = inp.value.trim();
  if (!text) return;
  inp.value = "";
  out.style.display = "block";
  out.textContent = "실행 중...";

  // Fast local shortcuts inside ELDO browser
  if (/유튜브|youtube/i.test(text) && /열어|켜|이동|open/i.test(text)) {
    openTab("https://www.youtube.com/");
    out.textContent = "✅ YouTube를 새 탭으로 열었습니다.";
    return;
  }
  if (/캘린더|calendar/i.test(text) && /열어|켜|이동|open/i.test(text)) {
    openTab("https://calendar.google.com/");
    out.textContent = "✅ Google 캘린더를 열었습니다.";
    return;
  }

  try {
    const res = await fetch(SERVER_BASE + "/api/chat", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-eldo-extension": "eldo-command-panel",
      },
      body: JSON.stringify({ topic: "eldo-command", message: text }),
    });
    const data = await res.json();
    out.textContent = data?.reply || data?.error || "완료";
  } catch {
    out.textContent = "ℹ️ 로컬 비서 서버(Run.bat / eldo mobile)를 실행하면 AI 지시·일정 관리가 바로 동작합니다.";
  }
}

document.getElementById("quickCmdSend").addEventListener("click", runQuickPopupCommand);
document.getElementById("quickCmdInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") runQuickPopupCommand();
});

chrome.runtime.sendMessage({ type: "ELDO_GET_ACCOUNT" }, (res) => {
  const acct = res?.account;
  const badge = document.getElementById("statusBadge");
  const emailEl = document.getElementById("acctEmail");
  const subEl = document.getElementById("acctSub");
  const acctLinkSub = document.getElementById("accountLinkSub");

  if (acct?.email) {
    badge.textContent = "● 로그인됨";
    badge.classList.add("on");
    emailEl.textContent = acct.email;
    subEl.textContent = acct.name
      ? `${acct.name} · ${acct.source || "google.com"}에서 확인됨`
      : `${acct.source || "google.com"}에서 로그인 확인됨`;
    acctLinkSub.textContent = acct.email;
  } else {
    badge.textContent = "○ 미로그인";
    emailEl.textContent = "로그인되지 않음";
    subEl.textContent = "아래 버튼으로 Google에 로그인하면 이메일이 여기에 표시됩니다.";
  }
});
