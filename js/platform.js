// SNSごとの差分（文言・入力チェック・指標名）をここに集約する。
// アカウント設定の sns 値から引き、未設定・未知の値は Threads 扱い（従来挙動の維持）。

const THREADS = {
  id: "threads",
  label: "Threads",
  textLimit: 500,
  imagesMin: 0,
  imagesMax: 20,
  hashtagMax: null,
  comment1: {
    note: "本文の続き・同時投稿",
    inputNote: "本文の続き・同時投稿。リンク禁止",
    link: "block",
    linkTitle: "コメント欄①にリンクは入れられません",
    linkMessage: "リンクはコメント欄②へ。自動投稿側でブロックされ尻切れになります",
  },
  comment2: {
    inputNote: "アフィリンク含む",
    gatedNote: "views1,000到達で自動投稿",
    plainNote: "自動投稿",
    link: "allow",
  },
  // 開示表記（PR等）をどこで確認するか。Threadsはリンクを置くコメント欄②のみ
  disclosureScope: "comment",
  permalinkLabel: "Threadsで見る",
  reachLabel: "views",
  reachCols: ["views"],
  reachThreshold: 1000,
};

const INSTAGRAM = {
  id: "instagram",
  label: "Instagram",
  // キャプション上限。ハッシュタグもこの2,200字に含まれる
  textLimit: 2200,
  // フィード投稿は画像必須（テキストのみ不可）・カルーセルは10枚まで
  imagesMin: 1,
  imagesMax: 10,
  hashtagMax: 30,
  comment1: {
    note: "1件目コメント・同時投稿",
    inputNote: "1件目コメント・同時投稿。ハッシュタグはここへ",
    link: "warn",
    linkTitle: "コメントのリンクは踏めません",
    linkMessage: "Instagramはコメント内のURLがリンクになりません。誘導はプロフィールのリンクへ寄せてください",
  },
  comment2: {
    inputNote: "追いコメント。URLはリンクになりません",
    gatedNote: "自動投稿",
    plainNote: "自動投稿",
    link: "warn",
    linkTitle: "コメントのリンクは踏めません",
    linkMessage: "Instagramはコメント内のURLがリンクになりません。誘導はプロフィールのリンクへ寄せてください",
  },
  // 本文（キャプション）に書くのが通例なので投稿全体を見る
  disclosureScope: "all",
  permalinkLabel: "Instagramで見る",
  reachLabel: "リーチ",
  // 実績CSVに reach 列があればそれを、なければ views 列を使う
  reachCols: ["reach", "views"],
  reachThreshold: 1000,
};

export const PLATFORMS = { threads: THREADS, instagram: INSTAGRAM };

// 設定画面の選択肢（保存される値は label と同じ表記）
export const PLATFORM_CHOICES = [THREADS.label, INSTAGRAM.label];

const ALIASES = {
  threads: "threads", thread: "threads", スレッズ: "threads",
  instagram: "instagram", insta: "instagram", ig: "instagram",
  インスタ: "instagram", インスタグラム: "instagram",
};

export function platformOf(account) {
  const key = String(account?.sns || "").trim().toLowerCase();
  return PLATFORMS[ALIASES[key]] || THREADS;
}

const DISCLOSURE = /(PR|ＰＲ|広告|プロモーション|アフィリエイト)/;

function countHashtags(text) {
  return (String(text).match(/(^|\s)#[^\s#]+/g) || []).length;
}

// 投稿内容の入口チェック。level: "block" は保存/承認を止め、"warn" は確認ダイアログを出す。
// サーバー側の検疫で止まる前にその場で気づけるようにするのが目的
// stage: "approve"（承認・投稿確定）か "save"（下書き保存）。保存時は画像未選択をwarnに落とす
export function checkPost(platform, { text = "", commentImmediate = "", comment = "", imageCount = 0, stage = "approve" }) {
  const issues = [];
  const len = [...text].length;
  if (platform.textLimit && len > platform.textLimit) {
    issues.push({
      level: "block",
      title: "本文が長すぎます",
      message: `${platform.label}の本文上限は${platform.textLimit.toLocaleString("ja-JP")}字です（現在${len.toLocaleString("ja-JP")}字）`,
    });
  }
  if (imageCount < platform.imagesMin) {
    issues.push({
      level: stage === "save" ? "warn" : "block",
      title: "画像が必要です",
      message: `${platform.label}は画像が${platform.imagesMin}枚以上必要です（テキストのみの投稿はできません）。このままでは承認できません`,
    });
  }
  if (imageCount > platform.imagesMax) {
    issues.push({
      level: "block",
      title: "画像が多すぎます",
      message: `${platform.label}の画像は${platform.imagesMax}枚までです（現在${imageCount}枚）`,
    });
  }
  if (commentImmediate.includes("http")) {
    issues.push({ level: platform.comment1.link, title: platform.comment1.linkTitle, message: platform.comment1.linkMessage });
  }
  const commentHasLink = /https?:\/\//.test(comment);
  if (commentHasLink && platform.comment2.link !== "allow") {
    issues.push({ level: platform.comment2.link, title: platform.comment2.linkTitle, message: platform.comment2.linkMessage });
  }
  const scope = platform.disclosureScope === "all" ? [text, commentImmediate, comment] : [comment];
  const scopeHasLink = scope.some((s) => /https?:\/\//.test(s));
  if (scopeHasLink && !scope.some((s) => DISCLOSURE.test(s))) {
    issues.push({
      level: "warn",
      title: "開示表記がありません",
      message: platform.disclosureScope === "all"
        ? "リンクがありますがPR表記が見当たりません。このままだと検疫で投稿が停止されます"
        : "コメント欄②にリンクがありますがPR表記が見当たりません。このままだと検疫で投稿が停止されます",
    });
  }
  if (platform.hashtagMax) {
    const n = countHashtags(`${text}\n${commentImmediate}\n${comment}`);
    if (n > platform.hashtagMax) {
      issues.push({
        level: "warn",
        title: "ハッシュタグが多すぎます",
        message: `${platform.label}のハッシュタグは1投稿${platform.hashtagMax}個までです（現在${n}個）。超過分は無視されます`,
      });
    }
  }
  return issues;
}

// 実績CSVの列名ゆれを吸収して数値を取り出す
export function metricValue(row, cols) {
  for (const c of cols) {
    if (row[c] !== undefined && row[c] !== "") return row[c];
  }
  return "";
}
