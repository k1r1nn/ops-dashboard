import { h, setChildren, fmtNum, jstToday, parseJst, firstLine } from "../util.js";
import { loadLog } from "../data.js";
import { activeAccount } from "../store.js";
import { modal } from "../util.js";
import { imageStrip } from "../postui.js";
import { platformOf, metricValue } from "../platform.js";

function median(nums) {
  if (nums.length === 0) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

function daysAgo(n) {
  const d = new Date(Date.now() - n * 86400000);
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(d);
}

function parseImageUrls(raw) {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return raw.split(/[|;\n]/).map((s) => s.trim()).filter((s) => s.startsWith("http"));
  }
}

export async function renderStats(container) {
  const account = activeAccount();
  const p = platformOf(account);
  const rows = await loadLog(account);
  const posts = rows
    .map((r) => {
      const reach = metricValue(r, p.reachCols);
      return { ...r, viewsN: reach === "" ? null : Number(reach), likesN: Number(r.likes || 0) };
    })
    .filter((r) => r.date);

  const withViews = posts.filter((r) => r.viewsN != null && !isNaN(r.viewsN));
  const last7 = withViews.filter((r) => r.date.slice(0, 10) >= daysAgo(6));
  const last30 = withViews.filter((r) => r.date.slice(0, 10) >= daysAgo(29));
  const views7 = last7.reduce((s, r) => s + r.viewsN, 0);
  const overThreshold = last30.filter((r) => r.viewsN >= p.reachThreshold).length;

  // 直近14日の日別views
  const dayKeys = Array.from({ length: 14 }, (_, i) => daysAgo(13 - i));
  const byDay = Object.fromEntries(dayKeys.map((d) => [d, 0]));
  for (const r of withViews) {
    const d = r.date.slice(0, 10);
    if (d in byDay) byDay[d] += r.viewsN;
  }
  const maxDay = Math.max(1, ...Object.values(byDay));

  // タイプ別
  const types = {};
  for (const r of withViews) {
    const t = r.post_type || "不明";
    (types[t] ||= []).push(r);
  }

  const top = [...last7].sort((a, b) => b.viewsN - a.viewsN).slice(0, 5);

  function openLogDetail(r) {
    modal(h("div", {},
      h("div", { style: "display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;" },
        r.post_type ? h("span", { class: "pill accent" }, r.post_type) : null,
        h("span", { class: "pill" }, r.date),
        h("span", { class: "pill" }, `${fmtNum(r.viewsN)} ${p.reachLabel}`),
        h("span", { class: "pill" }, `❤ ${fmtNum(r.likesN)}`),
      ),
      h("p", { class: "post-body" }, r.text),
      imageStrip(parseImageUrls(r.image_urls)),
      r.permalink
        ? h("div", { style: "margin-top:12px;" }, h("button", { class: "btn full", onclick: () => window.open(r.permalink, "_blank") }, p.permalinkLabel))
        : null,
    ));
  }

  setChildren(container, 
    h("h2", {}, "実績"),
    h("div", { class: "tiles" },
      h("div", { class: "tile" },
        h("div", { class: "tile-label" }, `直近7日${p.reachLabel}`),
        h("div", { class: "tile-value" }, fmtNum(views7)),
      ),
      h("div", { class: "tile" },
        h("div", { class: "tile-label" }, `${fmtNum(p.reachThreshold)}超え（30日）`),
        h("div", { class: "tile-value" }, `${overThreshold}`, h("span", { class: "tile-sub" }, ` /${last30.length}`)),
      ),
      h("div", { class: "tile" },
        h("div", { class: "tile-label" }, "中央値（30日）"),
        h("div", { class: "tile-value" }, fmtNum(median(last30.map((r) => r.viewsN)))),
      ),
    ),
    h("div", { class: "card" },
      h("div", { class: "section-label" }, `日別${p.reachLabel}（直近14日）`),
      h("div", { class: "bar-chart" },
        dayKeys.map((d) =>
          h("div", {
            class: `bar${byDay[d] === maxDay && maxDay > 1 ? " hot" : ""}`,
            style: `height:${Math.max(2, Math.round((byDay[d] / maxDay) * 100))}%;`,
            title: `${d}: ${fmtNum(byDay[d])}`,
          }),
        ),
      ),
      h("div", { class: "bar-labels" },
        dayKeys.map((d) => h("span", {}, Number(d.slice(8, 10)))),
      ),
    ),
    h("h3", {}, "今週伸びた投稿"),
    h("div", { class: "card" },
      top.length === 0
        ? h("div", { class: "empty" }, "直近7日の実績データがまだありません")
        : top.map((r) =>
            h("div", { class: "row", style: "cursor:pointer;", onclick: () => openLogDetail(r) },
              h("span", { class: "row-text" }, firstLine(r.hook || r.text)),
              h("span", { style: "font-size:13px;font-weight:600;" }, fmtNum(r.viewsN)),
            ),
          ),
    ),
    h("h3", {}, "タイプ別（全期間）"),
    h("div", { class: "card table-scroll" },
      h("table", { class: "stats" },
        h("tr", {}, h("th", {}, "タイプ"), h("th", {}, "件数"), h("th", {}, `${p.reachLabel}中央値`), h("th", {}, "❤率中央値")),
        Object.entries(types).map(([t, list]) =>
          h("tr", {},
            h("td", {}, t),
            h("td", {}, `${list.length}`),
            h("td", {}, fmtNum(median(list.map((r) => r.viewsN)))),
            h("td", {}, `${(median(list.filter((r) => r.viewsN > 0).map((r) => (r.likesN / r.viewsN) * 1000)) ?? 0) / 10}%`),
          ),
        ),
      ),
    ),
  );
}
