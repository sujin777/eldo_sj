function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

function getScreen() {
  return {
    availLeft: window.screen?.availLeft ?? 0,
    availTop: window.screen?.availTop ?? 0,
    availWidth: window.screen?.availWidth ?? 1280,
    availHeight: window.screen?.availHeight ?? 860,
  };
}

function renderSpaces() {
  chrome.runtime.sendMessage({ type: "ELDO_LIST_SPACES" }, (res) => {
    const spaces = res?.spaces || [];
    document.getElementById("spaceCount").textContent = `${spaces.length}개 실행 중`;
    const listEl = document.getElementById("spaceList");
    if (!spaces.length) {
      listEl.innerHTML = '<div style="padding:10px;" class="sub">열려 있는 스페이스가 없습니다.</div>';
      return;
    }
    listEl.innerHTML = spaces
      .map(
        (s) =>
          `<div class="item ${s.focused ? "active" : ""}" data-win="${s.id}">` +
          `<div style="min-width:0;flex:1;">` +
          `<div class="name">${s.focused ? "● " : ""}${esc(s.name)} <span class="sub">(${s.tabCount}탭)</span></div>` +
          `<div class="meta">${esc(s.activeTitle || "새 스페이스")}</div>` +
          `</div>` +
          (spaces.length > 1 ? `<button class="danger sm" data-close="${s.id}">닫기</button>` : "") +
          `</div>`,
      )
      .join("");

    for (const row of listEl.querySelectorAll(".item[data-win]")) {
      row.addEventListener("click", () => {
        chrome.runtime.sendMessage({ type: "ELDO_FOCUS_SPACE", windowId: Number(row.dataset.win) }, () => window.close());
      });
    }
    for (const btn of listEl.querySelectorAll("button[data-close]")) {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: "ELDO_CLOSE_SPACE", windowId: Number(btn.dataset.close) }, () => renderSpaces());
      });
    }
  });
}

document.getElementById("createSpaceBtn").addEventListener("click", () => {
  const name = document.getElementById("spaceNameInput").value.trim();
  chrome.runtime.sendMessage({ type: "ELDO_CREATE_NEW_SPACE", name, screen: getScreen() }, () => window.close());
});

document.getElementById("spaceNameInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("createSpaceBtn").click();
});

renderSpaces();
