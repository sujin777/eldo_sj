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
  openTab("http://127.0.0.1:8765/");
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
