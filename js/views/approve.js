import { h, setChildren, toast, confirmDialog } from "../util.js";
import { loadQueue, transition } from "../data.js";
import { activeAccount } from "../store.js";
import { postSections, whenLabel, openPostEditor } from "../postui.js";

export async function renderApprove(container, rerender) {
  const account = activeAccount();
  const { items } = await loadQueue(account);
  const drafts = items
    .filter((x) => x.status === "draft")
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));

  setChildren(container, 
    h("h2", {}, "承認 ", drafts.length > 0 ? h("span", { class: "pill warning" }, `${drafts.length}件待ち`) : null),
    drafts.length === 0
      ? h("div", { class: "empty" }, "承認待ちの投稿案はありません")
      : drafts.map((item) => draftCard(item, rerender)),
    drafts.length > 0
      ? h("div", { class: "notice info" }, "承認は1件ずつです。承認された投稿だけが予約時刻に自動投稿されます")
      : null,
  );
}

function draftCard(item, rerender) {
  let busy = false;
  const approveBtn = h("button", { class: "btn primary", style: "flex:2;", onclick: onApprove }, "この1件を承認");
  const editBtn = h("button", { class: "btn", onclick: () => openPostEditor(item, rerender) }, "修正");
  const rejectBtn = h("button", { class: "btn danger-text", onclick: onReject }, "却下");

  async function onApprove() {
    if (busy) return;
    if (!(await confirmDialog("承認しますか？", `${whenLabel(item)} に予約されます。\n承認後は予約時刻に自動投稿されます`))) return;
    busy = true;
    approveBtn.disabled = true;
    try {
      await transition(activeAccount(), item, "approve");
      toast("承認しました。予約に登録されています");
      rerender();
    } catch (err) {
      toast(err.message, true);
      busy = false;
      approveBtn.disabled = false;
    }
  }

  async function onReject() {
    if (busy) return;
    if (!(await confirmDialog("却下しますか？", "この案はキャンセル扱いになり、投稿されません", "却下する"))) return;
    busy = true;
    try {
      await transition(activeAccount(), item, "reject");
      toast("却下しました");
      rerender();
    } catch (err) {
      toast(err.message, true);
      busy = false;
    }
  }

  const meta = [];
  if (item.post_type) meta.push(h("span", { class: "pill accent" }, item.post_type));
  if (item.formula) meta.push(h("span", { class: "pill" }, item.formula));

  return h("div", { class: "card" },
    h("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;" },
      h("div", { style: "display:flex;gap:6px;flex-wrap:wrap;" }, meta),
      h("span", { style: "font-size:12.5px;color:var(--text-2);" }, `🕐 ${whenLabel(item)}`),
    ),
    postSections(item),
    h("div", { class: "btn-row" }, approveBtn, editBtn, rejectBtn),
  );
}
