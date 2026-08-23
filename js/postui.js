import { h, setChildren, modal, toast, confirmDialog, relativeDay, datePart, timePart, isLocked, parseJst, formatJst, fmtNum, firstLine, nowJstString } from "./util.js";
import { transition, retime, updatePost, addRequest } from "./data.js";
import { activeAccount } from "./store.js";
import { platformOf, checkPost } from "./platform.js";

export const STATUS_LABEL = {
  draft: ["承認待ち", "warning"],
  pending: ["予約中", "accent"],
  posted: ["投稿済み", "success"],
  canceled: ["キャンセル", ""],
  held: ["停止中", "danger"],
  failed: ["失敗", "danger"],
  expired: ["失効", ""],
  skipped_duplicate: ["重複スキップ", ""],
};

export function statusPill(status) {
  const [label, tone] = STATUS_LABEL[status] || [status, ""];
  return h("span", { class: `pill ${tone}` }, label);
}

export function imageStrip(urls) {
  if (!urls || urls.length === 0) return null;
  return h("div", { class: "img-strip" },
    urls.map((u) =>
      h("img", {
        src: u, loading: "lazy", alt: "投稿画像",
        onerror: (e) => { e.target.style.display = "none"; },
        onclick: () => window.open(u, "_blank"),
      }),
    ),
  );
}

export function whenLabel(item) {
  return `${relativeDay(datePart(item.scheduled_at))} ${timePart(item.scheduled_at)}`;
}

function toDatetimeLocal(str) {
  return str ? str.replace(" ", "T") : "";
}

function fromDatetimeLocal(v) {
  return v ? v.replace("T", " ").slice(0, 16) : "";
}

export function postSections(item, { noImages = false } = {}) {
  const p = platformOf(activeAccount());
  const frag = [];
  frag.push(h("div", { class: "section-label" }, "本文"));
  frag.push(h("p", { class: "post-body" }, item.text || "（本文なし）"));
  const imgs = item.image_urls || [];
  if (!noImages && imgs.length > 0) {
    frag.push(h("div", { class: "section-label" }, `添付画像（${imgs.length}枚）`));
    frag.push(imageStrip(imgs));
  }
  const hasBoth = item.comment_immediate && item.comment;
  if (item.comment_immediate) {
    frag.push(h("div", { class: "section-label" }, `${hasBoth ? "コメント欄①" : "コメント欄"}（${p.comment1.note}）`));
    frag.push(h("div", { class: "comment-box" }, item.comment_immediate));
  }
  if (item.comment) {
    const gated = /https?:\/\//.test(item.comment) ? p.comment2.gatedNote : p.comment2.plainNote;
    frag.push(h("div", { class: "section-label" }, `${hasBoth ? "コメント欄②" : "コメント欄"}（${gated}）`));
    frag.push(h("div", { class: "comment-box" }, item.comment));
  }
  return frag;
}

// 画像候補ピッカー。タップで選択/解除、選択順がそのまま投稿の添付順になる
export function imagePicker(item) {
  const p = platformOf(activeAccount());
  const candidates = item.image_candidates || [];
  const selected = (item.image_urls || []).filter((u) => candidates.includes(u));
  const grid = h("div", { class: "img-pick" });

  function render() {
    setChildren(grid, candidates.map((u) => {
      const order = selected.indexOf(u);
      return h("div", {
        class: "img-pick-cell" + (order >= 0 ? " sel" : ""),
        onclick: () => {
          const idx = selected.indexOf(u);
          if (idx >= 0) selected.splice(idx, 1);
          else selected.push(u);
          render();
        },
      },
        h("img", { src: u, loading: "lazy", alt: "候補画像", onerror: (e) => { e.target.closest(".img-pick-cell").style.display = "none"; } }),
        order >= 0 ? h("span", { class: "img-pick-num" }, String(order + 1)) : null,
        h("span", { class: "img-pick-zoom", onclick: (e) => { e.stopPropagation(); window.open(u, "_blank"); } }, "🔍"),
      );
    }));
  }
  render();

  const el = h("div", {},
    h("div", { class: "section-label" },
      `画像を選ぶ（候補${candidates.length}枚・タップで選択、番号の順に添付${p.imagesMin > 0 ? `・${p.imagesMin}〜${p.imagesMax}枚必須` : ""}）`),
    grid,
  );
  return { el, getSelection: () => selected.slice() };
}

export function openPostDetail(item, onChanged) {
  const account = activeAccount();
  const locked = item.status === "pending" && isLocked(item);
  const actions = [];

  async function run(label, fn) {
    try {
      await fn();
      toast(`${label}しました`);
      m.close();
      onChanged?.();
    } catch (err) {
      toast(err.message, true);
    }
  }

  if (item.status === "draft") {
    actions.push(
      h("button", { class: "btn primary", onclick: async () => {
        const passed = await passesChecks({
          text: item.text || "",
          commentImmediate: item.comment_immediate || "",
          comment: item.comment || "",
          imageCount: (item.image_urls || []).length,
        }, "このまま承認");
        if (!passed) return;
        if (await confirmDialog("承認しますか？", `${whenLabel(item)} に予約されます。\n承認後は予約時刻に自動投稿されます`)) {
          await run("承認", () => transition(account, item, "approve"));
        }
      }}, "承認"),
      h("button", { class: "btn", onclick: () => { m.close(); openPostEditor(item, onChanged); } }, "修正"),
      h("button", { class: "btn danger-text", onclick: () => { m.close(); openRejectDialog(item, onChanged); } }, "却下"),
    );
  } else if (item.status === "pending" && !locked) {
    actions.push(
      h("button", { class: "btn", onclick: () => { m.close(); openPostEditor(item, onChanged); } }, "修正"),
      h("button", { class: "btn", onclick: () => { m.close(); openRetime(item, onChanged); } }, "時刻変更"),
      h("button", { class: "btn danger-text", onclick: async () => {
        if (await confirmDialog("予約をキャンセルしますか？", `${whenLabel(item)} の予約を取り消します`, "キャンセルする")) {
          await run("キャンセル", () => transition(account, item, "cancel"));
        }
      }}, "予約キャンセル"),
    );
  }

  const meta = [];
  if (item.post_type) meta.push(h("span", { class: "pill accent" }, item.post_type));
  if (item.formula) meta.push(h("span", { class: "pill" }, item.formula));
  if (item.posted_at) meta.push(h("span", { class: "pill" }, `投稿 ${item.posted_at.slice(5, 16)}`));

  const m = modal(h("div", {},
    h("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;" },
      h("div", { style: "display:flex;gap:6px;flex-wrap:wrap;" }, statusPill(item.status), meta),
      h("span", { style: "font-size:12.5px;color:var(--text-2);" }, whenLabel(item)),
    ),
    locked ? h("div", { class: "notice warning" }, "投稿予定時刻の15分前を過ぎているため操作できません（自動投稿との衝突防止）") : null,
    item.reject_reason ? h("div", { class: "notice danger" }, `却下理由: ${item.reject_reason}${item.alternative_requested ? "（代替案を依頼済み）" : ""}`) : null,
    item.held_reason ? h("div", { class: "notice danger" }, `停止理由: ${item.held_reason}`) : null,
    item.failed_reason ? h("div", { class: "notice danger" }, `失敗理由: ${item.failed_reason}`) : null,
    postSections(item),
    actions.length > 0 ? h("div", { class: "btn-row" }, actions) : null,
  ));
}

// 却下ダイアログ。理由の記録（→lessons.md経由で次回生成に反映）と代替案依頼をここで受ける
export function openRejectDialog(item, onChanged) {
  const account = activeAccount();
  const reasonArea = h("textarea", { style: "min-height:70px;", placeholder: "例: 1行目が弱い／この商品はもう紹介済み／機能説明っぽい" });
  const altCheck = h("input", { type: "checkbox" });
  let busy = false;

  async function doReject() {
    if (busy) return;
    busy = true;
    const reason = reasonArea.value.trim();
    const wantAlt = altCheck.checked;
    try {
      await transition(account, item, "reject", {
        reject_reason: reason,
        alternative_requested: wantAlt,
      });
      if (wantAlt) {
        await addRequest(account, {
          type: "alternative",
          text: reason,
          post: {
            scheduled_at: item.scheduled_at,
            post_type: item.post_type || "",
            formula: item.formula || "",
            text: item.text || "",
            comment_immediate: item.comment_immediate || "",
            comment: item.comment || "",
          },
        });
        toast("却下し、代替案を依頼しました。次回の投稿作成時に届きます");
      } else {
        toast("却下しました");
      }
      m.close();
      onChanged?.();
    } catch (err) {
      toast(err.message, true);
      busy = false;
    }
  }

  const m = modal(h("div", {},
    h("h2", {}, "却下"),
    h("p", { style: "font-size:13px;color:var(--text-2);margin:0 0 10px;" }, `「${firstLine(item.text).slice(0, 30)}…」をキャンセル扱いにします`),
    h("label", { class: "field" }, h("span", {}, "却下理由（次回以降の投稿に反映されます）"), reasonArea),
    h("label", { style: "display:flex;align-items:center;gap:8px;font-size:13.5px;margin:0 0 4px;cursor:pointer;" },
      altCheck, "この枠の代替案の作成をClaudeに依頼する"),
    h("div", { class: "notice info" }, "理由はlessons.md（失敗の記録）に取り込まれ、次回の生成から避けられます。代替案の依頼は次回のデイリー運用で処理されます"),
    h("div", { class: "btn-row" },
      h("button", { class: "btn", onclick: () => m.close() }, "やめる"),
      h("button", { class: "btn danger-text", style: "border-color:var(--danger);", onclick: doReject }, "却下する"),
    ),
  ));
}

// 入口チェックの実行。block は即中断、warn は確認ダイアログを出す。通過したら true。
// サーバー側の検疫（validate_queue.py）で止まる前に、その場で気づけるようにするためのもの
export async function passesChecks(fields, okLabel = "このまま保存") {
  // fields.stage 未指定時は承認扱い（厳しい側）
  const issues = checkPost(platformOf(activeAccount()), fields);
  const blocking = issues.find((i) => i.level === "block");
  if (blocking) {
    toast(`${blocking.title}。${blocking.message}`, true);
    return false;
  }
  for (const w of issues) {
    if (!(await confirmDialog(w.title, w.message, okLabel))) return false;
  }
  return true;
}

export function openPostEditor(item, onChanged) {
  const account = activeAccount();
  const p = platformOf(account);
  const isPending = item.status === "pending";
  const textArea = h("textarea", {}, item.text || "");
  const counter = h("span", { class: "counter" });
  function drawCounter() {
    const n = [...textArea.value].length;
    counter.textContent = `${n.toLocaleString("ja-JP")} / ${p.textLimit.toLocaleString("ja-JP")}`;
    counter.classList.toggle("over", n > p.textLimit);
  }
  textArea.addEventListener("input", drawCounter);
  drawCounter();
  const commentImmArea = h("textarea", { style: "min-height:60px;" }, item.comment_immediate || "");
  const commentArea = h("textarea", { style: "min-height:70px;" }, item.comment || "");
  const timeInput = h("input", { type: "datetime-local", value: toDatetimeLocal(item.scheduled_at) });
  // 候補画像があれば編集時にも選び直せる（承認後の画像差し替え用）
  const candidates = item.image_candidates || [];
  const picker = candidates.length > 0 ? imagePicker(item) : null;
  let busy = false;

  async function save(alsoApprove) {
    if (busy) return;
    busy = true;
    const edits = {
      text: textArea.value,
      comment_immediate: commentImmArea.value,
      comment: commentArea.value,
      scheduled_at: fromDatetimeLocal(timeInput.value),
    };
    if (picker) {
      const chosen = picker.getSelection();
      if (chosen.length === 0 && (item.image_urls || []).length > 0) {
        if (!(await confirmDialog("画像なしで保存しますか？", "画像を1枚も選んでいません。画像なしの投稿になります", "画像なしで保存"))) {
          busy = false;
          return;
        }
      }
      edits.image_urls = chosen;
      edits.image_selection = {
        chosen,
        rejected: candidates.filter((u) => !chosen.includes(u)),
        decided_at: nowJstString(),
      };
    }
    const passed = await passesChecks({
      text: edits.text,
      commentImmediate: edits.comment_immediate,
      comment: edits.comment,
      imageCount: (edits.image_urls ?? item.image_urls ?? []).length,
      stage: alsoApprove ? "approve" : "save",
    });
    if (!passed) {
      busy = false;
      return;
    }
    try {
      if (alsoApprove) {
        if (!(await confirmDialog("修正して承認しますか？", `${edits.scheduled_at} に予約されます`))) { busy = false; return; }
        await transition(account, item, "approve", edits);
        toast("修正して承認しました");
      } else {
        await updatePost(account, item, edits);
        toast(isPending ? "予約中の投稿を修正しました（予約は維持）" : "下書きを保存しました");
      }
      m.close();
      onChanged?.();
    } catch (err) {
      toast(err.message, true);
      busy = false;
    }
  }

  const m = modal(h("div", {},
    h("h2", {}, isPending ? "予約中の投稿を修正" : "下書きを修正"),
    isPending ? h("div", { class: "notice info" }, "承認済みの予約です。保存すると予約は維持されたまま内容が更新されます（投稿15分前まで修正可）") : null,
    h("label", { class: "field" },
      h("span", { class: "field-head" }, h("span", {}, `本文（${p.label}）`), counter), textArea),
    h("label", { class: "field" }, h("span", {}, `コメント欄①（${p.comment1.inputNote}）`), commentImmArea),
    h("label", { class: "field" }, h("span", {}, `コメント欄②（${p.comment2.inputNote}）`), commentArea),
    h("label", { class: "field" }, h("span", {}, "予約時刻"), timeInput),
    picker ? picker.el : null,
    h("div", { class: "btn-row" },
      isPending
        ? h("button", { class: "btn primary", onclick: () => save(false) }, "保存する（予約は維持）")
        : [
            h("button", { class: "btn", onclick: () => save(false) }, "保存のみ"),
            h("button", { class: "btn primary", onclick: () => save(true) }, "保存して承認"),
          ],
    ),
  ));
}

export function openRetime(item, onChanged) {
  const account = activeAccount();
  const timeInput = h("input", { type: "datetime-local", value: toDatetimeLocal(item.scheduled_at) });
  let busy = false;
  const m = modal(h("div", {},
    h("h2", {}, "予約時刻を変更"),
    h("label", { class: "field" }, h("span", {}, "新しい時刻（15分以上あと）"), timeInput),
    h("div", { class: "btn-row" },
      h("button", { class: "btn primary", onclick: async () => {
        if (busy) return;
        busy = true;
        try {
          await retime(account, item, fromDatetimeLocal(timeInput.value));
          toast("時刻を変更しました");
          m.close();
          onChanged?.();
        } catch (err) {
          toast(err.message, true);
          busy = false;
        }
      }}, "変更する"),
    ),
  ));
}
