export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === "class") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(c));
  }
  return el;
}

export function setChildren(el, ...children) {
  el.replaceChildren();
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(c));
  }
}

export function toast(message, isError = false) {
  const area = document.getElementById("toast-area");
  const el = h("div", { class: `toast${isError ? " error" : ""}` }, message);
  area.append(el);
  setTimeout(() => el.remove(), isError ? 6000 : 3000);
}

export function modal(contentEl, { onClose } = {}) {
  const root = document.getElementById("modal-root");
  const overlay = h("div", { class: "modal-overlay" }, h("div", { class: "modal" }, contentEl));
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  function close() {
    overlay.remove();
    onClose?.();
  }
  root.append(overlay);
  return { close };
}

export function confirmDialog(title, body, okLabel = "実行する") {
  return new Promise((resolve) => {
    let settled = false;
    const content = h("div", {},
      h("h2", {}, title),
      h("p", { style: "font-size:13.5px;color:var(--text-2);white-space:pre-wrap;" }, body),
      h("div", { class: "btn-row" },
        h("button", { class: "btn", onclick: () => done(false) }, "やめる"),
        h("button", { class: "btn primary", onclick: () => done(true) }, okLabel),
      ),
    );
    const m = modal(content, { onClose: () => done(false) });
    function done(ok) {
      if (settled) return;
      settled = true;
      resolve(ok);
      m.close();
    }
  });
}

const JST_OFFSET = "+09:00";

export function parseJst(str) {
  if (!str) return null;
  const iso = str.replace(" ", "T");
  const d = new Date(iso.length === 16 ? `${iso}:00${JST_OFFSET}` : `${iso}${JST_OFFSET}`);
  return isNaN(d) ? null : d;
}

export function nowJstString() {
  return formatJst(new Date());
}

export function formatJst(date) {
  const p = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(date).reduce((acc, x) => ((acc[x.type] = x.value), acc), {});
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

export function jstToday() {
  return nowJstString().slice(0, 10);
}

export function timePart(str) {
  return str ? str.slice(11, 16) : "";
}

export function datePart(str) {
  return str ? str.slice(0, 10) : "";
}

export function relativeDay(dateStr) {
  const today = jstToday();
  if (dateStr === today) return "今日";
  const d = parseJst(`${dateStr} 00:00`);
  const t = parseJst(`${today} 00:00`);
  const diff = Math.round((d - t) / 86400000);
  if (diff === 1) return "明日";
  if (diff === -1) return "昨日";
  return `${Number(dateStr.slice(5, 7))}/${Number(dateStr.slice(8, 10))}`;
}

export function minutesUntil(scheduledAtStr) {
  const d = parseJst(scheduledAtStr);
  if (!d) return null;
  return (d - Date.now()) / 60000;
}

export const EDIT_GUARD_MINUTES = 15;

export function isLocked(item) {
  const m = minutesUntil(item.scheduled_at);
  return m !== null && m < EDIT_GUARD_MINUTES;
}

export function fmtNum(n) {
  if (n == null || n === "" || isNaN(n)) return "—";
  return Number(n).toLocaleString("ja-JP");
}

export function firstLine(text) {
  return (text || "").split("\n")[0];
}

export function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
