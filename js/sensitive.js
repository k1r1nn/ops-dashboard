// Threadsの「自殺・自傷行為・摂食障害」ガイドライン（18歳未満に非表示）に引っかかりやすい表現の検出。
// 判定は機械的で文脈を読まないため、育児の比喩・誇張でも暗い言葉が重なると対象になる。
// 実例（2026-11）: 「夜中」「真っ暗な廊下へ出ていく」「肩をすくめて歩く夜は、今年で終わりにしてほしい」
//   → 防寒グッズの紹介なのに、暗闇＋「終わりにしてほしい」の組み合わせで制限された。
// 運用リポジトリの検疫（validate_queue.py）にも同じリストを入れる前提。ここは承認前の入口チェック。

// 直接的な言及。1つでもあれば書き直し必須
const DIRECT = [
  /死にたい|死のう|死ねば|自殺|自死|自害|自傷/,
  /リスカ|リストカット|手首を切|首を吊|首吊り|飛び降り|身投げ|練炭|オーバードーズ|過量服薬/,
  /消えたい|消えてしまいたい|いなくなりたい|生きてる意味|生きる意味|生きるのが(つら|辛|しんど)|楽になりたい/,
  /拒食|過食|食べ吐き|吐き戻し|摂食障害|痩せすぎ|ガリガリになりたい/,
];

// 単体ではセーフでも、組み合わさると「希死念慮」と誤判定されやすい言い回し
const INDIRECT = [
  /終わりに(したい|して(ほしい|欲しい))|終わらせたい|もう終わり/,
  /真っ暗|暗闇|闇の中|闇に/,
  /限界|もう無理|耐えられ(ない|ません)|心が折れ|折れそう|追い詰め|絶望/,
  /消え(る|て|ちゃ)|いなくな(る|って)|ひとりぼっち|孤独/,
  /涙が止まら|泣き崩れ|泣き続け/,
  /死ぬほど|死にそう|死ぬかと|死んだ|死んでる|地獄/,
];

function collect(text, patterns) {
  const hits = new Set();
  for (const re of patterns) {
    const g = new RegExp(re.source, "g");
    for (const m of text.matchAll(g)) hits.add(m[0]);
  }
  return [...hits];
}

// 本文・コメント欄①②をまとめて判定（Threadsはスレッド単位で見られるため）
export function checkSensitive({ text = "", comment_immediate = "", comment = "" }) {
  const all = [text, comment_immediate, comment].join("\n");
  const direct = collect(all, DIRECT);
  const indirect = collect(all, INDIRECT);
  // 直接表現1つ、または比喩的な表現2つ以上で「高リスク」
  const level = direct.length > 0 || indirect.length >= 2 ? "high" : indirect.length === 1 ? "low" : "none";
  return { level, direct, indirect, words: [...direct, ...indirect] };
}

export function sensitiveMessage(result) {
  const list = result.words.map((w) => `「${w}」`).join("");
  return result.level === "high"
    ? `Threadsの自殺・自傷・摂食障害ガイドラインに引っかかる可能性が高い表現があります: ${list}\n比喩や誇張でも機械判定で18歳未満に非表示になります。明るい言い方に書き換えてください（例: 「真っ暗な廊下」→「冷えた廊下」、「〜を終わりにしてほしい」→「今年は〜しなくて済みそう」）`
    : `Threadsのガイドラインで誤判定されやすい表現があります: ${list}\n他の暗い言葉と重なると制限されやすくなります。言い換えられるなら言い換えてください`;
}
