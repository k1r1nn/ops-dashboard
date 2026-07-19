import { h, setChildren, relativeDay, datePart, timePart, firstLine, isLocked } from "../util.js";
import { loadQueue } from "../data.js";
import { activeAccount } from "../store.js";
import { openPostDetail, statusPill } from "../postui.js";

const FILTERS = [
  ["scheduled", "予約中", (x) => ["pending", "draft"].includes(x.status)],
  ["posted", "投稿済み", (x) => x.status === "posted"],
  ["other", "その他", (x) => !["pending", "draft", "posted"].includes(x.status)],
  ["all", "すべて", () => true],
];

let currentFilter = "scheduled";

export async function renderQueue(container, rerender) {
  const account = activeAccount();
  const { items } = await loadQueue(account);

  function draw() {
    const [, , pred] = FILTERS.find(([id]) => id === currentFilter);
    const list = items
      .filter(pred)
      .sort((a, b) => (b.scheduled_at || "").localeCompare(a.scheduled_at || ""));
    if (currentFilter === "scheduled") list.reverse();

    setChildren(listEl, 
      list.length === 0
        ? h("div", { class: "empty" }, "該当する投稿はありません")
        : list.map((item) =>
            h("div", { class: `row${item.status === "pending" && isLocked(item) ? " locked" : ""}`, style: "cursor:pointer;", onclick: () => openPostDetail(item, rerender) },
              h("div", { style: "min-width:74px;" },
                h("div", { style: "font-size:12.5px;font-weight:600;" }, `${relativeDay(datePart(item.scheduled_at))} ${timePart(item.scheduled_at)}`),
                statusPill(item.status),
              ),
              h("span", { class: "row-text" }, firstLine(item.text)),
              (item.image_urls || [])[0]
                ? h("img", { class: "thumb", src: item.image_urls[0], loading: "lazy", alt: "", onerror: (e) => { e.target.style.display = "none"; } })
                : null,
            ),
          ),
    );
    pills.querySelectorAll(".pill").forEach((p) => p.classList.toggle("accent", p.dataset.id === currentFilter));
  }

  const pills = h("div", { class: "filter-pills" },
    FILTERS.map(([id, label, pred]) =>
      h("span", { class: "pill", dataset: { id }, onclick: () => { currentFilter = id; draw(); } },
        `${label} ${items.filter(pred).length}`),
    ),
  );
  const listEl = h("div", { class: "card" });

  setChildren(container, h("h2", {}, "キュー"), pills, listEl);
  draw();
}
