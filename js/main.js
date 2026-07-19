import { h, setChildren, toast } from "./util.js";
import { getSettings, saveSettings, activeAccount, isConfigured } from "./store.js";
import { loadQueue } from "./data.js";
import { renderToday } from "./views/today.js";
import { renderApprove } from "./views/approve.js";
import { renderQueue } from "./views/queue.js";
import { renderProducts } from "./views/products.js";
import { renderStats } from "./views/stats.js";
import { renderSettings } from "./views/settings.js";

const main = document.getElementById("app-main");
const nav = document.getElementById("bottom-nav");
const chipsEl = document.getElementById("account-chips");
const approveBadge = document.getElementById("approve-badge");

const VIEWS = {
  today: renderToday,
  approve: renderApprove,
  queue: renderQueue,
  products: renderProducts,
  stats: renderStats,
};

let currentTab = location.hash.slice(1) || "today";
if (!VIEWS[currentTab]) currentTab = "today";

function renderChips() {
  const s = getSettings();
  setChildren(chipsEl, 
    s.accounts.map((a) =>
      h("button", {
        class: `chip${a.id === s.activeAccountId ? " active" : ""}`,
        onclick: () => {
          if (a.id === s.activeAccountId) return;
          saveSettings({ activeAccountId: a.id });
          renderChips();
          render();
        },
      },
        h("span", { class: "avatar" }, (a.name || "?")[0]),
        h("span", {}, h("div", {}, a.name), h("div", { class: "chip-sns" }, a.sns)),
      ),
    ),
    s.demo ? h("span", { class: "pill warning", style: "align-self:center;" }, "デモ") : null,
  );
}

async function updateBadge() {
  try {
    const account = activeAccount();
    if (!account && !getSettings().demo) return;
    const { items } = await loadQueue(account);
    const n = items.filter((x) => x.status === "draft").length;
    approveBadge.hidden = n === 0;
    approveBadge.textContent = n;
  } catch {
    /* バッジは補助表示。失敗しても本体に影響させない */
  }
}

async function render() {
  if (!isConfigured()) {
    nav.style.display = "none";
    document.getElementById("app-header").style.display = "none";
    renderSettings(main, onConfigured, true);
    return;
  }
  nav.style.display = "";
  document.getElementById("app-header").style.display = "";
  nav.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.tab === currentTab));
  location.hash = currentTab;
  setChildren(main, h("div", { class: "spinner" }, "読み込み中…"));
  try {
    await VIEWS[currentTab](main, render);
  } catch (err) {
    setChildren(main, 
      h("div", { class: "notice danger" }, err.message),
      h("button", { class: "btn full", onclick: render }, "再読み込み"),
    );
  }
  updateBadge();
}

function onConfigured() {
  renderChips();
  render();
}

nav.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (!btn) return;
  currentTab = btn.dataset.tab;
  render();
});

document.getElementById("btn-refresh").addEventListener("click", () => {
  render();
  toast("最新の状態を読み込みました");
});

document.getElementById("btn-settings").addEventListener("click", () => {
  nav.style.display = "none";
  renderSettings(main, onConfigured, false);
});

renderChips();
render();
