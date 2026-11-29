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

function renderGrid() {
  chrome.runtime.sendMessage({ type: "ELDO_LIST_SPACES" }, (res) => {
    const spaces = res?.spaces || [];
    document.getElementById("spacesCountLabel").textContent = `${spaces.length} Spaces`;
    const grid = document.getElementById("spacesGrid");

    const cardsHtml = spaces
      .map((s) => {
        const preview = s.thumbnail
          ? `<img class="thumb-img" src="${s.thumbnail}" alt="${esc(s.name)}" />`
          : `<div class="thumb-fallback"><div class="ftitle">${esc(s.activeTitle)}</div><div class="furl">${esc(s.activeUrl || "ELDO Space")}</div></div>`;
        const closeBtn = spaces.length > 1 ? `<button class="act-pill close" data-close="${s.id}">×</button>` : "";
        return (
          `<div class="space-wrap">` +
          `<div class="space-card ${s.focused ? "focused" : ""}" data-win="${s.id}">` +
          preview +
          `<div class="card-actions">` +
          `<button class="act-pill" data-rename="${s.id}" data-cur="${esc(s.name)}">이름</button>` +
          closeBtn +
          `</div>` +
          `</div>` +
          `<div class="space-footer">` +
          `<span class="space-name" data-rename="${s.id}" data-cur="${esc(s.name)}">${esc(s.name)}</span>` +
          `<span class="space-owner">${s.tabCount}탭</span>` +
          `</div>` +
          `</div>`
        );
      })
      .join("");

    const addCardHtml =
      `<div class="space-wrap">` +
      `<div class="add-card" id="addSpaceCard" title="또 다른 새 스페이스 만들기">` +
      `<span class="plus-sign">+</span>` +
      `</div>` +
      `<div class="space-footer"><span class="space-owner">새 스페이스 추가</span><span></span></div>` +
      `</div>`;

    grid.innerHTML = cardsHtml + addCardHtml;

    for (const card of grid.querySelectorAll(".space-card[data-win]")) {
      card.addEventListener("click", () => {
        chrome.runtime.sendMessage({ type: "ELDO_FOCUS_SPACE", windowId: Number(card.dataset.win) });
      });
    }
    for (const btn of grid.querySelectorAll("[data-rename]")) {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const nextName = prompt("스페이스 이름 변경:", btn.dataset.cur || "Space");
        if (!nextName) return;
        chrome.runtime.sendMessage(
          { type: "ELDO_RENAME_SPACE", windowId: Number(btn.dataset.rename), name: nextName },
          () => renderGrid(),
        );
      });
    }
    for (const btn of grid.querySelectorAll("button[data-close]")) {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: "ELDO_CLOSE_SPACE", windowId: Number(btn.dataset.close) }, () => renderGrid());
      });
    }

    document.getElementById("addSpaceCard").addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "ELDO_CREATE_NEW_SPACE", screen: getScreen() }, () => {
        setTimeout(renderGrid, 400);
      });
    });
  });
}

document.getElementById("refreshGridBtn").addEventListener("click", renderGrid);
document.getElementById("spacesHeaderTitle").addEventListener("click", renderGrid);
renderGrid();
