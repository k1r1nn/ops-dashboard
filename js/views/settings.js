import { h, setChildren, toast, uid } from "../util.js";
import { getSettings, saveSettings } from "../store.js";
import { PLATFORM_CHOICES } from "../platform.js";

function snsChoices(current) {
  return PLATFORM_CHOICES.includes(current) || !current ? PLATFORM_CHOICES : [...PLATFORM_CHOICES, current];
}

export function renderSettings(container, onSaved, firstRun = false) {
  const s = getSettings();
  let accounts = s.accounts.map((a) => ({ ...a }));

  const tokenInput = h("input", { type: "password", value: s.githubToken, placeholder: "github_pat_…", autocomplete: "off" });
  const rakAppId = h("input", { type: "password", value: s.rakuten.appId, autocomplete: "off" });
  const rakAccessKey = h("input", { type: "password", value: s.rakuten.accessKey, autocomplete: "off" });
  const rakAffId = h("input", { type: "password", value: s.rakuten.affiliateId, autocomplete: "off" });

  const accountsEl = h("div", {});
  function drawAccounts() {
    setChildren(accountsEl, 
      accounts.map((a, i) =>
        h("div", { class: "card" },
          h("div", { style: "display:flex;gap:8px;" },
            h("label", { class: "field", style: "flex:1;" }, h("span", {}, "表示名"),
              h("input", { type: "text", value: a.name, oninput: (e) => (a.name = e.target.value) })),
            h("label", { class: "field", style: "width:130px;" }, h("span", {}, "SNS"),
              h("select", { onchange: (e) => (a.sns = e.target.value) },
                snsChoices(a.sns).map((v) =>
                  h("option", { value: v, selected: v === a.sns ? "selected" : null }, v)))),
          ),
          h("label", { class: "field" }, h("span", {}, "GitHubリポジトリ（owner/name）"),
            h("input", { type: "text", value: a.repo, placeholder: "owner/repo", oninput: (e) => (a.repo = e.target.value.trim()) })),
          h("div", { style: "display:flex;gap:8px;" },
            h("label", { class: "field", style: "flex:1;" }, h("span", {}, "キューJSON"),
              h("input", { type: "text", value: a.queuePath, oninput: (e) => (a.queuePath = e.target.value.trim()) })),
            h("label", { class: "field", style: "flex:1;" }, h("span", {}, "実績CSV"),
              h("input", { type: "text", value: a.logPath, oninput: (e) => (a.logPath = e.target.value.trim()) })),
          ),
          h("button", { class: "btn danger-text", onclick: () => { accounts.splice(i, 1); drawAccounts(); } }, "このアカウントを削除"),
        ),
      ),
      h("button", { class: "btn full", onclick: () => {
        accounts.push({ id: uid("acct"), name: "", sns: "Threads", repo: "", branch: "main",
          queuePath: "scheduled_posts.json", logPath: "post_log.csv", requestsPath: "requests.json" });
        drawAccounts();
      }}, "＋ アカウントを追加"),
    );
  }
  drawAccounts();

  const importArea = h("textarea", { style: "min-height:60px;", placeholder: "設定JSONを貼り付け（トークン以外を一括設定）" });

  function save(demo = false) {
    const valid = accounts.filter((a) => a.name && a.repo);
    if (!demo && !tokenInput.value.trim()) {
      toast("GitHubトークンを入力してください", true);
      return;
    }
    if (!demo && valid.length === 0) {
      toast("アカウントを1つ以上設定してください", true);
      return;
    }
    const cur = getSettings();
    saveSettings({
      githubToken: tokenInput.value.trim(),
      rakuten: { appId: rakAppId.value.trim(), accessKey: rakAccessKey.value.trim(), affiliateId: rakAffId.value.trim() },
      accounts: valid,
      activeAccountId: valid.find((a) => a.id === cur.activeAccountId) ? cur.activeAccountId : valid[0]?.id ?? null,
      demo,
    });
    toast(demo ? "デモモードで開始します" : "設定を保存しました");
    onSaved();
  }

  setChildren(container, 
    h("h2", {}, firstRun ? "はじめに設定" : "設定"),
    firstRun
      ? h("div", { class: "notice info" }, "このダッシュボードはあなたのGitHubリポジトリと直接通信します。トークン・設定はこの端末のブラウザ内にだけ保存され、外部サーバーには送信されません")
      : null,
    h("h3", {}, "GitHub"),
    h("label", { class: "field" }, h("span", {}, "Fine-grained PAT（対象リポジトリ限定・Contents読み書き）"), tokenInput),
    h("h3", {}, "アカウント"),
    accountsEl,
    h("h3", {}, "楽天API（商品検索に使用・任意）"),
    h("label", { class: "field" }, h("span", {}, "アプリID"), rakAppId),
    h("label", { class: "field" }, h("span", {}, "アクセスキー"), rakAccessKey),
    h("label", { class: "field" }, h("span", {}, "アフィリエイトID"), rakAffId),
    h("h3", {}, "設定インポート"),
    importArea,
    h("button", { class: "btn", style: "margin-top:8px;", onclick: () => {
      try {
        const data = JSON.parse(importArea.value);
        if (data.accounts) {
          accounts = data.accounts.map((a) => ({ id: uid("acct"), branch: "main", requestsPath: "requests.json", ...a }));
          drawAccounts();
        }
        if (data.rakuten) {
          rakAppId.value = data.rakuten.appId || "";
          rakAccessKey.value = data.rakuten.accessKey || "";
          rakAffId.value = data.rakuten.affiliateId || "";
        }
        toast("読み込みました。内容を確認して保存してください");
      } catch {
        toast("JSONが読み取れませんでした", true);
      }
    }}, "貼り付けた設定を読み込む"),
    h("div", { class: "btn-row" },
      firstRun ? h("button", { class: "btn", onclick: () => save(true) }, "デモデータで試す") : null,
      h("button", { class: "btn primary", onclick: () => save(false) }, "保存して開始"),
    ),
  );
}
