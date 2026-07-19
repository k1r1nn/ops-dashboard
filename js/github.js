import { getSettings } from "./store.js";

const API = "https://api.github.com";

export class ConflictError extends Error {
  constructor() {
    super("リモートが先に更新されています。再読み込みしてからやり直してください");
    this.name = "ConflictError";
  }
}

function headers() {
  return {
    Authorization: `Bearer ${getSettings().githubToken}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

function b64ToUtf8(b64) {
  const bin = atob(b64.replace(/\n/g, ""));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function utf8ToB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(bin);
}

export async function getFile(repo, path, branch = "main") {
  const res = await fetch(`${API}/repos/${repo}/contents/${encodeURIComponent(path)}?ref=${branch}`, {
    headers: headers(),
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (res.status === 401) throw new Error("GitHubトークンが無効です。設定で貼り直してください");
  if (!res.ok) throw new Error(`GitHub読み込みエラー (${res.status})`);
  const data = await res.json();
  return { text: b64ToUtf8(data.content), sha: data.sha };
}

export async function putFile(repo, path, text, message, sha, branch = "main") {
  const body = { message, content: utf8ToB64(text), branch };
  if (sha) body.sha = sha;
  const res = await fetch(`${API}/repos/${repo}/contents/${encodeURIComponent(path)}`, {
    method: "PUT",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 409 || res.status === 422) throw new ConflictError();
  if (!res.ok) throw new Error(`GitHub書き込みエラー (${res.status})`);
  const data = await res.json();
  return { sha: data.content.sha };
}

export async function putBinaryFile(repo, path, base64Content, message, branch = "main") {
  const res = await fetch(`${API}/repos/${repo}/contents/${encodeURIComponent(path)}`, {
    method: "PUT",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({ message, content: base64Content, branch }),
  });
  if (res.status === 409 || res.status === 422) throw new ConflictError();
  if (!res.ok) throw new Error(`画像アップロードエラー (${res.status})`);
  return res.json();
}
