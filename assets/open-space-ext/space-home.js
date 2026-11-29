const params = new URLSearchParams(location.search);
const spaceName = params.get("space") || "새 스페이스";
document.title = `ELDO · ${spaceName}`;
document.getElementById("spaceTitle").textContent = spaceName;

function navigate() {
  const val = document.getElementById("goInput").value.trim();
  if (!val) return;
  if (/^https?:\/\//i.test(val)) {
    location.href = val;
  } else if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(val)) {
    location.href = "https://" + val;
  } else {
    location.href = "https://www.google.com/search?q=" + encodeURIComponent(val);
  }
}

document.getElementById("goBtn").addEventListener("click", navigate);
document.getElementById("goInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") navigate();
});
document.getElementById("anotherSpaceBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({
    type: "ELDO_CREATE_NEW_SPACE",
    screen: {
      availLeft: window.screen?.availLeft ?? 0,
      availTop: window.screen?.availTop ?? 0,
      availWidth: window.screen?.availWidth ?? 1280,
      availHeight: window.screen?.availHeight ?? 860,
    },
  });
});
