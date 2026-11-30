# 2026年11月30日 管理画面「送迎スケジュール一覧」スマホ縦表示対応 検証・配信報告

> **運用境界の維持**: 顧客確認 `CUST-01`〜`CUST-06` は `NOT_RUN`（0/6）、`thirdPartyPassed: 0`、`release: "HOLD"`（本番運用未開始）を維持しています。本検証は **公開フロントエンドのデモ経路** であり、実 Google OAuth ログイン・実 GAS／スプレッドシート／カレンダー書込み・物理モバイル実機検証および顧客本人確認の合格には該当しません。

## 1. 背景と変更内容

- **きっかけ**: 2026-11-30、小林さんから「管理画面の送迎スケジュール一覧は携帯を横にしないと全項目が見えない。縦でも見えるようにできるか」とのご指摘。
- **変更**（[src/components/TeacherDashboard.tsx](../../src/components/TeacherDashboard.tsx)、PR [#16](https://github.com/kanta13jp1/eigo-taxi-management/pull/16)、コミット `d09b56c`）:
  - 768px 未満（Tailwind `md` 未満）では、表の各行を1件ずつのカードとして表示する。1行目に日時・区分・状態、続けて生徒名、送迎場所と連絡メモ、予約者、予定中の予約のみ「完了」「取消」ボタン（スマホでは大きめ）を並べる。
  - 768px 以上では従来どおりの7列の表（見出し行あり）を維持する。
  - CSS の表示切替のみで、`table/tbody/tr/td` の DOM 構造は変えていない。既存テストの `tbody tr` セレクターはそのまま有効。

## 2. 事前検証

- `tsc --noEmit` PASS、`oxlint src/` 0 件、旧 Tailwind v4／アニメクラス 0 件、新規クラスの `dist/assets/index-*.css` 実ルール出力を確認。
- `npm run test:traceability` **34/34 PASS**。
- Playwright ローカル回帰 4 スイート: `test_trace_ui.mjs` 6/6、`test_booking_modal_scroll.mjs` 2/2、`tests/reviewer-ui/run.mjs` 8/8、`run_local_acceptance.mjs` 14/14（計 **30/30 PASS**）。
  - 補足: テストが参照する `.manual-build-20261020/node_modules/playwright` が空だったため、gitignore 対象の同フォルダへ `playwright@1.56.1` を再導入した（ブラウザ本体はシステムの Chrome）。

## 3. 検証サイト配備・公開 SHA-256 照合

- Firebase CLI の認証失効を検知したため配備を停止し、ユーザーによる `firebase login --reauth` 後に再開した。
- 配備先: `eigo-taxi-app` / Hosting `eigo-taxi-test`（`https://eigo-taxi-test.web.app/`）のみ。
- 反映版: releaseId `ad7fc6979e1e752f`、`builtAt` `2026-11-30T04:52:49.720Z`、`baseCommit` `23e9a60f354c32f8705733cf21554160a045143b`、`sourceDigest` `ad7fc6979e1e752fdbfef605fa7363d6189b81e6180dba1a83a3e99628633470`。
- `verify_mighty_release.cjs` PASS、`verify_mighty_release_snapshot.cjs` PASS（6/6 URL 一致、[照合結果](../acceptance/deployment-verification/public-2026-11-30T04-54-26-665Z.json)）。

## 4. 公開サイトの実ブラウザ監査・目視確認

- 監査スクリプト [audit.mjs](../../outputs/daily-20261130/live-audit/audit.mjs)・[結果](../../outputs/daily-20261130/live-audit/results.json)。対象は公開サイトの管理者デモ（架空データ）。
- **375×667（スマホ縦）**: 表はカード表示（table=block、見出し行非表示）、横はみ出し 0 行、ページ幅 375px のまま、見出し階層 h1→h2 で飛び級なし、旧クラス 0 件。
- **1280×900（PC）**: 従来どおりの表表示、見出し階層・旧クラスとも問題なし。
- スクリーンショット [スマホ](../../outputs/daily-20261130/live-audit/admin-schedule-mobile.png)・[PC](../../outputs/daily-20261130/live-audit/admin-schedule-desktop.png) を2枚とも開いて目視確認した。最初のスマホ画像は全ページ撮影で固定ヘッダーが一覧に重なったため、画面サイズで撮り直した。

## 5. 独立 AI レビュー

- 判定 **APPROVE**（ブロッカー 0 件）。詳細は [review-20261130/frontend-review.json](../traceability/reports/review-20261130/frontend-review.json)。
- 指摘（minor）: スマホ幅では表を block/flex 表示にしているため、一部のスクリーンリーダーで表としての読み上げ（列見出し）が失われる可能性がある。各セルの内容とボタンの aria-label で内容は伝わるため、今回は既知のトレードオフとして受け入れた。
- 指摘（nit）: スマホのボタン高さは 32px（WCAG 2.2 の 24px 基準は満たすが、44px の推奨には届かない）。今後の改善候補。

## 6. 残課題

- iPhone／Android 実機での表示確認。
- 小林さんへの反映済みの連絡（送信はユーザーが行う）。
- 上記 minor／nit の改善は必要に応じて別途対応する。
