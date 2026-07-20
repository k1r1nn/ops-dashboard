import { getFile, putFile, putBinaryFile } from "./github.js";
import { csvToObjects } from "./csv.js";
import { getSettings } from "./store.js";
import { isLocked, nowJstString, uid } from "./util.js";

const demoState = { queue: null, requests: [] };

async function fetchDemo(path) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) throw new Error(`デモデータの読み込みに失敗しました (${path})`);
  return res.text();
}

export async function loadQueue(account) {
  if (getSettings().demo) {
    if (!demoState.queue) demoState.queue = JSON.parse(await fetchDemo("demo/queue.json"));
    return { items: demoState.queue, sha: "demo" };
  }
  const file = await getFile(account.repo, account.queuePath, account.branch);
  if (!file) return { items: [], sha: null };
  return { items: JSON.parse(file.text), sha: file.sha };
}

async function saveQueue(account, items, sha, message) {
  if (getSettings().demo) {
    demoState.queue = items;
    return { sha: "demo" };
  }
  const text = JSON.stringify(items, null, 2) + "\n";
  return putFile(account.repo, account.queuePath, text, message, sha, account.branch);
}

export async function loadLog(account) {
  if (getSettings().demo) return csvToObjects(await fetchDemo("demo/log.csv"));
  const file = await getFile(account.repo, account.logPath, account.branch);
  return file ? csvToObjects(file.text) : [];
}

export async function loadRequests(account) {
  if (getSettings().demo) return { items: demoState.requests, sha: "demo" };
  const file = await getFile(account.repo, account.requestsPath, account.branch);
  if (!file) return { items: [], sha: null };
  return { items: JSON.parse(file.text), sha: file.sha };
}

async function saveRequests(account, items, sha, message) {
  if (getSettings().demo) {
    demoState.requests = items;
    return { sha: "demo" };
  }
  const text = JSON.stringify(items, null, 2) + "\n";
  return putFile(account.repo, account.requestsPath, text, message, sha, account.branch);
}

// ステータス遷移のホワイトリスト。ここにない遷移は実装しない（事故防止）
const TRANSITIONS = {
  approve: { from: "draft", to: "pending" },
  reject: { from: "draft", to: "canceled" },
  cancel: { from: "pending", to: "canceled" },
};

function findItem(items, item) {
  const idx = items.findIndex(
    (x) => x.scheduled_at === item.scheduled_at && x.text === item.text && x.status === item.status,
  );
  if (idx === -1) throw new Error("対象の投稿が見つかりません。再読み込みしてください");
  return idx;
}

export async function transition(account, item, action, edits = {}) {
  const t = TRANSITIONS[action];
  if (!t) throw new Error(`不明な操作: ${action}`);
  // ±15分ガードはActionsが触りうるpendingのみ対象。draftはActionsが触らないので
  // SHA競合チェックだけで安全（却下・修正はいつでも可能にする）
  if (t.from === "pending" && isLocked(item)) {
    throw new Error("投稿予定時刻の15分前を過ぎているため操作できません");
  }
  const { items, sha } = await loadQueue(account);
  const idx = findItem(items, item);
  const target = items[idx];
  if (target.status !== t.from) {
    throw new Error(`状態が変わっています（${target.status}）。再読み込みしてください`);
  }
  if (edits.text != null) target.text = edits.text;
  if (edits.comment != null) target.comment = edits.comment;
  if (edits.comment_immediate != null) target.comment_immediate = edits.comment_immediate;
  if (edits.scheduled_at != null) target.scheduled_at = edits.scheduled_at;
  if (edits.image_urls != null) target.image_urls = edits.image_urls;
  if (edits.image_selection != null) target.image_selection = edits.image_selection;
  if (isLocked(target) && t.to === "pending") {
    throw new Error("予定時刻が近すぎます。15分以上あとの時刻にしてください");
  }
  target.status = t.to;
  const now = nowJstString();
  if (action === "approve") {
    target.approved_at = now;
    target.approved_via = "web";
  } else {
    target.canceled_at = now;
    target.canceled_reason = action === "reject" ? "web_reject" : "web_cancel";
    if (edits.reject_reason) target.reject_reason = edits.reject_reason;
    if (edits.alternative_requested) target.alternative_requested = true;
  }
  const label = { approve: "承認", reject: "却下", cancel: "キャンセル" }[action];
  const res = await saveQueue(account, items, sha, `web: 投稿を${label}（${target.scheduled_at}）`);
  return { item: target, sha: res.sha };
}

// draft（承認前）とpending（承認後）の両方を修正できる。
// pendingはActionsが触りうるため±15分ロックを修正前後の時刻両方に適用する
export async function updatePost(account, item, edits) {
  if (item.status === "pending" && isLocked(item)) {
    throw new Error("投稿予定時刻の15分前を過ぎているため修正できません");
  }
  const { items, sha } = await loadQueue(account);
  const idx = findItem(items, item);
  const target = items[idx];
  if (!["draft", "pending"].includes(target.status) || target.status !== item.status) {
    throw new Error(`状態が変わっています（${target.status}）。再読み込みしてください`);
  }
  if (edits.text != null) target.text = edits.text;
  if (edits.comment != null) target.comment = edits.comment;
  if (edits.comment_immediate != null) target.comment_immediate = edits.comment_immediate;
  if (edits.scheduled_at != null) target.scheduled_at = edits.scheduled_at;
  if (edits.image_urls != null) target.image_urls = edits.image_urls;
  if (edits.image_selection != null) target.image_selection = edits.image_selection;
  if (target.status === "pending" && isLocked(target)) {
    throw new Error("新しい時刻が近すぎます。15分以上あとの時刻にしてください");
  }
  const label = target.status === "pending" ? "予約中の投稿を修正" : "下書きを修正";
  await saveQueue(account, items, sha, `web: ${label}（${target.scheduled_at}）`);
  return target;
}

export async function retime(account, item, newScheduledAt) {
  if (item.status === "pending" && isLocked(item)) {
    throw new Error("投稿予定時刻の15分前を過ぎているため操作できません");
  }
  const { items, sha } = await loadQueue(account);
  const idx = findItem(items, item);
  const target = items[idx];
  if (!["pending", "draft"].includes(target.status)) {
    throw new Error(`状態が変わっています（${target.status}）。再読み込みしてください`);
  }
  const old = target.scheduled_at;
  target.scheduled_at = newScheduledAt;
  if (isLocked(target)) {
    throw new Error("新しい時刻が近すぎます。15分以上あとの時刻にしてください");
  }
  await saveQueue(account, items, sha, `web: 予約時刻を変更（${old} → ${newScheduledAt}）`);
  return target;
}

export async function addRequest(account, { type, text, product, post, imageDataUrls = [] }) {
  const id = uid("req");
  const images = [];
  if (!getSettings().demo) {
    for (let i = 0; i < imageDataUrls.length; i++) {
      const base64 = imageDataUrls[i].split(",")[1];
      const path = `requests/images/${id}-${i + 1}.jpg`;
      await putBinaryFile(account.repo, path, base64, `web: リクエスト画像を追加（${id}）`, account.branch);
      images.push(path);
    }
  }
  const { items, sha } = await loadRequests(account);
  items.push({
    id,
    created_at: nowJstString(),
    type,
    text: text || "",
    product: product || null,
    post: post || null,
    images,
    status: "open",
    processed_at: null,
    result: "",
  });
  await saveRequests(account, items, sha, `web: 投稿リクエストを追加（${type}）`);
  return id;
}
