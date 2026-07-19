# ops-dashboard

SNS自動投稿の運用ダッシュボード（静的SPA）。予約キューの確認・投稿案の承認・実績の可視化・商品検索をスマホから行う。

## 仕組み

- サーバーレス。ブラウザから GitHub Contents API で運用リポジトリの
  キューJSON（`scheduled_posts.json` 形式）と実績CSV（`post_log.csv` 形式）を直接読み書きする
- 認証は Fine-grained PAT（対象リポジトリ限定・Contents Read/Write）。
  トークン・設定はブラウザの localStorage にのみ保存され、外部サーバーには送信されない
- このリポジトリのコードは汎用で、アカウント情報・トークン類は一切含まない

## 安全設計

- ステータス遷移はホワイトリスト（draft→pending / draft→canceled / pending→canceled）のみ
- 却下時は理由を記入でき（`reject_reason`としてキューに保存）、代替案の作成依頼（`requests.json`にalternative型）も送れる。どちらも次回のデイリー運用でClaudeが取り込む
- 商品タブはキーワードのほか楽天商品URLでも検索できる（itemCode照合。特定できないURLはそのまま依頼として送れる）
- 書き込みは SHA 付き PUT（楽観ロック）。競合時は自動リトライせずエラー表示
- 投稿予定時刻の15分前を過ぎた予約は操作不可（自動投稿ジョブとの衝突防止）
- 一括承認なし。承認は1件ずつ確認ダイアログ付き

## 開発

ビルド不要。`python3 -m http.server` などで配信して開く。
