import { h, setChildren, jstToday, datePart, timePart, firstLine } from "../util.js";
import { loadQueue } from "../data.js";
import { activeAccount } from "../store.js";
import { openPostDetail, statusPill } from "../postui.js";

const STATUS_ICON = {
  posted: "✅", pending: "🕐", draft: "📝", canceled: "✕",
  held: "⛔", failed: "❌", expired: "⌛", skipped_duplicate: "♻️",
};

export async function renderToday(container, rerender) {
  const account = activeAccount();
  const { items } = await loadQueue(account);
  const today = jstToday();
  const todayItems = items
    .filter((x) => datePart(x.scheduled_at) === today)
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  const posted = todayItems.filter((x) => x.status === "posted").length;
  const planned = todayItems.filter((x) => ["posted", "pending"].includes(x.status)).length;
  const drafts = items.filter((x) => x.status === "draft").length;
  const pendingAll = items.filter((x) => x.status === "pending").length;

  setChildren(container, 
    h("h2", {}, "今日"),
    h("div", { class: "tiles" },
      h("div", { class: "tile" },
        h("div", { class: "tile-label" }, "投稿済み"),
        h("div", { class: "tile-value" }, `${posted}`, h("span", { class: "tile-sub" }, ` /${planned}`)),
      ),
      h("div", { class: "tile" },
        h("div", { class: "tile-label" }, "承認待ち"),
        h("div", { class: "tile-value", style: drafts > 0 ? "color:var(--warning);" : "" }, `${drafts}`),
      ),
      h("div", { class: "tile" },
        h("div", { class: "tile-label" }, "予約残"),
        h("div", { class: "tile-value" }, `${pendingAll}`),
      ),
    ),
    h("div", { class: "card" },
      todayItems.length === 0
        ? h("div", { class: "empty" }, "今日の投稿予定はまだありません")
        : todayItems.map((item) =>
            h("div", { class: "row", style: "cursor:pointer;", onclick: () => openPostDetail(item, rerender) },
              h("span", { class: "row-time" }, timePart(item.scheduled_at)),
              h("span", { style: "font-size:14px;" }, STATUS_ICON[item.status] || "❓"),
              h("span", { class: "row-text" }, firstLine(item.text)),
              (item.image_urls || [])[0]
                ? h("img", { class: "thumb", src: item.image_urls[0], loading: "lazy", alt: "", onerror: (e) => { e.target.style.display = "none"; } })
                : null,
            ),
          ),
    ),
    drafts > 0
      ? h("div", { class: "notice info" }, `承認待ちが${drafts}件あります。「承認」タブで内容を確認してください`)
      : null,
  );
}
