# 第一日赤研修医同期会デスク Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 試作（保存なし）を、Google Apps Script に保存する本番の同期会デスクにし、GitHub Pages に合言葉付きで置く。

**Architecture:** 画面は1枚の HTML（`src/web/`）をビルドで1ファイルにまとめ、StatiCrypt で暗号化してリポジトリ直下の `index.html` に出す（GitHub Pages はブランチ main のルート）。データは Apps Script の Web アプリが受け、スプレッドシートと Google ドライブに保存する。入力の検査・集計など純粋な処理は `src/core.js` に集め、Apps Script と画面の両方で同じものを使い、Node の組み込みテストで確かめる。

**Tech Stack:** プレーン JavaScript（ES2020、ビルドは bash＋Node のみ）、Google Apps Script（V8）、StatiCrypt 3.5.4（npx で固定版）、テストは `node --test`。

**Spec:** `docs/superpowers/specs/2026-12-20-dokikai-desk-design.md`（画面の手本は同じフォルダの `prototype.html`）

## Global Constraints

- 文言は試作 `prototype.html`（2026-12-19 23:09 版）に合わせる。見出し「第一日赤研修医同期会デスク」、タブ「同期会／日程・出欠」「みんな」「トーク」「わたし」、「2027年 同期会」「17時スタートを考えています」
- 回答の選択肢: 1=参加できる、2=前向きに予定を調整する、3=調整はするが可能性は低め、4=参加できない。2と3は結論時期が必須
- 結論時期の選択肢・候補日（2/13(土)、2/20(土)）・見出し・開始時刻は config シートから読む（コードに直書きしない）
- 暗証番号は4桁の数字。保存はソルト付き SHA-256 のみ
- 合言葉の文字列はリポジトリ・ログ・ファイルに一切書かない。ビルド時に環境変数 `DOKIKAI_PASS` で渡す。入口に「ヒント：院長」と表示
- 未登録者・未回答者の一覧を作らない
- 日本語フォント（Zen Kaku Gothic New、フォールバック Hiragino Sans／Yu Gothic UI／Meiryo）、`lang="ja"`
- `index.html` の `<head>` 直後に `<meta name="robots" content="noindex, nofollow">`
- 外部ライブラリは画面側で使わない（フォント以外）

## Review Focus

1. **LINE 内ブラウザと Safari の行き来で合鍵が消える** → 名前＋暗証番号で入り直せ、元の回答がそのまま出る（Task 3 `login keeps data`）
2. **名前の表記ゆれで二重登録**（「小林博喜」「小林 博喜」「小林　博喜」）→ 同一人物として「その名前はもう登録されています」（Task 1 `normalizeName`）
3. **電波が弱く送信が二重になる** → 同じ投稿・トークが2件にならない（クライアントが作る `cid` で重複を捨てる。Task 3 `duplicate cid ignored`）
4. **書き込みに HTML や長文が入る** → 画面に文字として出て、壊れない。長すぎる入力は理由つきで断る（Task 1 上限、Task 5 `esc` のテスト）
5. **暗証番号の総当たり** → 同じ名前で5回続けて失敗したら10分ロック（Task 3 `lock after 5 failures`）

---

## File Structure

| ファイル | 役割 |
| :--- | :--- |
| `src/core.js` | 純粋関数（名前の正規化、入力検査、PIN ハッシュ、集計、並べ替え）。GAS と画面の両方で使う。末尾で `if (typeof module!=='undefined') module.exports=…` |
| `src/gas/store.js` | シートの読み書きの薄い層（`Store` インターフェース）。本番は SpreadsheetApp、テストは `test/fakeStore.js` |
| `src/gas/api.js` | `handle(req, store, env)`：アクションごとの処理。GAS に依存しない（テスト可能） |
| `src/gas/main.js` | `doPost`・`setup`・Drive の写真保存。GAS 専用 |
| `src/web/index.html` | 試作を元にした画面（CSS と HTML） |
| `src/web/app.js` | 画面の処理。API 呼び出し、描画、写真の縮小 |
| `tools/build.sh` | 画面を1ファイルに結合→StatiCrypt→ルートの `index.html`。GAS 用に `dist/apps-script.gs` を結合 |
| `test/*.test.js` | `node --test test/` |
| `docs/setup-for-kobayashi.md` | 小林が Google 側で行う手順（スクショなしで迷わない粒度） |

### API（Task 3 で作り、Task 5 が使う）

すべて `POST`（`Content-Type: text/plain`、本文は JSON）。応答は `{ok:true, ...}` か `{ok:false, error:"<日本語の理由>"}`。

| act | 入力 | 出力 |
| :--- | :--- | :--- |
| `register` | name, pin | token, me |
| `login` | name, pin | token, me |
| `state` | token | config, me, members[], answers[], updates[], talk[]（最新200件） |
| `saveAnswer` | token, skip, d1, d1when, d2, d2when, comment | answers[] |
| `saveFinal` | token, attend(bool), after(bool) | answers[] |
| `saveProfile` | token, now, area, bio | me |
| `postUpdate` | token, cid, text, photos[]（base64 JPEG） | updates[] |
| `postTalk` | token, cid, text | talk[] |
| `talkSince` | token, afterId | talk[] |
| `deleteMe` | token | — |

全リクエストに `key`（合言葉の SHA-256 の16進）を付け、config の `keyHash` と一致しなければ `error:"合言葉が違います"`。

---

### Task 1: core.js（正規化・検査・ハッシュ）

**Files:**
- Create: `src/core.js`, `test/core.test.js`, `package.json`（`"test":"node --test test/"`、依存なし）

**Interfaces:**
- Produces:
  - `normalizeName(s: string) -> string`（NFKC、全空白除去）
  - `validateName(s) -> string|null`（null=OK。空・21文字以上は理由）
  - `validatePin(s) -> string|null`（`/^\d{4}$/`）
  - `validateAnswer(a, config) -> string|null`（skip=true なら他は無視。d1/d2 は1〜4必須、2・3は `config.whenOptions` の値が必須、comment ≤100字）
  - `validateProfile(p) -> string|null`（now ≤100、area ≤100、bio ≤1000）
  - `validateText(s, max) -> string|null`（空白のみ不可）
  - `LIMITS = {talk:500, update:2000, photos:4, photoBytes:1500000}`
  - `hashPin(pin, salt, sha256hex) -> string`（`sha256hex(salt+':'+pin)`。sha256hex は環境から渡す：GAS は Utilities、Node は crypto）

- [ ] **Step 1: テストを書く** — `test/core.test.js`
  - `normalizeName('小林　博喜') === normalizeName('小林博喜')` かつ `normalizeName('ｺﾊﾞﾔｼ') === 'コバヤシ'`
  - `validateName('') !== null`、`validateName('あ'.repeat(21)) !== null`、`validateName('小林 博喜') === null`
  - `validatePin('123') !== null`、`validatePin('12a4') !== null`、`validatePin('0123') === null`
  - `validateAnswer({skip:true}, cfg) === null`
  - `validateAnswer({d1:2,d2:1}, cfg) !== null`（2 に時期なし）、`validateAnswer({d1:3,d1when:'1月中旬',d2:4}, cfg) === null`、`validateAnswer({d1:5,d2:1}, cfg) !== null`
  - `validateText('   ', 500) !== null`、`validateText('a'.repeat(501), 500) !== null`
  - `hashPin('1234','s',sha) === sha('s:1234')`
  - cfg は `{whenOptions:['1月上旬','1月中旬','1月下旬','2月上旬']}`
- [ ] **Step 2: `npm test` で失敗を確認**（core.js がない）
- [ ] **Step 3: `src/core.js` を書く**（グローバル関数で宣言し、末尾で module.exports。GAS ではそのままグローバルになる）
- [ ] **Step 4: `npm test` が全部 PASS**
- [ ] **Step 5: コミット** `git commit -m "core: 入力の検査と正規化"`

### Task 2: core.js（集計・並べ替え）

**Files:**
- Modify: `src/core.js`, `test/core.test.js`

**Interfaces:**
- Produces:
  - `tally(answers, dateIds) -> {skip:[memberId], dates:{d1:{1:[id],2:[id],3:[id],4:[id]}, d2:…}}`
  - `listMembers(members, updates, sort:'new'|'abc') -> member[]`（プロフィール3項目のどれかか近況1件以上がある人だけ。`'new'` は最終更新の降順、`'abc'` は `localeCompare(…,'ja')`）
  - `isNew(updatedAt: ISO文字列, now: Date) -> bool`（7日以内）

- [ ] **Step 1: テスト** — `tally` で skip の人が dates に入らないこと、`listMembers` で全項目空かつ近況0件の人が除かれること、名前順が「伊藤 < 佐藤 < 山田」（読みではなく文字コード順でよい。テストは `localeCompare('ja')` の結果に合わせる）、`isNew` が6日前 true・8日前 false
- [ ] **Step 2: 失敗を確認**
- [ ] **Step 3: 実装**
- [ ] **Step 4: PASS**
- [ ] **Step 5: コミット** `"core: 集計と一覧"`

### Task 3: api.js（アクションと保存層）

**Files:**
- Create: `src/gas/api.js`, `src/gas/store.js`, `test/fakeStore.js`, `test/api.test.js`

**Interfaces:**
- Consumes: Task 1・2 の関数
- Produces:
  - `Store` インターフェース: `all(table) -> row[]`、`insert(table,row)`、`update(table,id,patch)`、`remove(table, pred)`、`config() -> object`、`lock(fn)`（fn を排他で実行）
  - テーブルと列は設計書4章の表どおり。`members` に `failCount, lockUntil` を追加、`answers` に `final, finalAfter` を追加、`updates`・`talk` に `cid` を追加
  - `handle(req, store, env) -> object`。env = `{now:()=>Date, sha256hex, randomToken:()=>string, savePhoto:(b64)=>id, deletePhoto:(id)=>void}`
  - `members[]` として返すのは `{id,name,now,area,bio,updatedAt}` のみ（pinHash・salt・token は絶対に返さない）

- [ ] **Step 1: テスト**（`test/api.test.js`、fakeStore と固定の env で）
  - `wrong key rejected`：key 違いで `{ok:false,error:'合言葉が違います'}`
  - `register then duplicate`：「小林 博喜」の後に「小林博喜」で `ok:false`
  - `login keeps data`：register→saveAnswer→別の token で login→state の answers に元の回答
  - `lock after 5 failures`：誤 PIN 5回で6回目は正しい PIN でも `ok:false`（「10分後に」を含む）、env.now を11分進めると成功
  - `cannot touch others`：A の token で saveProfile しても B の行は変わらない
  - `secrets never returned`：state の応答 JSON に `pinHash`・`salt`・`token` の文字列が含まれない
  - `duplicate cid ignored`：同じ cid の postTalk 2回で talk が1件
  - `profile notice`：saveProfile で now が変わると talk に `kind:'notice'`、本文「いまの居場所を『△△』に更新しました」。now 以外の変更は「プロフィールを更新しました」。postUpdate は「近況を載せました」
  - `deleteMe removes all`：deleteMe 後、members・answers・updates・talk にその id の行がなく、env.deletePhoto がその人の写真 id 全部で呼ばれ、他人の talk 中の notice（refMemberId がその人）も消える
  - `final mode`：config.decided が空なら saveFinal は `ok:false`
- [ ] **Step 2: 失敗を確認**
- [ ] **Step 3: 実装**（各書き込みは `store.lock` の中。token は `randomToken()` を login ごとに新しく発行し、古いものも残す（端末ごとの合鍵）ため `tokens` 列は JSON 配列で最大5件）
- [ ] **Step 4: PASS**
- [ ] **Step 5: コミット** `"api: アクションと保存層"`

### Task 4: main.js（GAS 専用部分）と結合ビルド

**Files:**
- Create: `src/gas/main.js`, `tools/build-gas.sh`, `docs/setup-for-kobayashi.md`

**Interfaces:**
- Consumes: `handle`、`Store`
- Produces: `dist/apps-script.gs`（core.js＋store.js＋api.js＋main.js を結合し `module.exports` 行を除いたもの）

- [ ] **Step 1: `main.js` を書く**
  - `doPost(e)`：`JSON.parse(e.postData.contents)` → `handle` → `ContentService.createTextOutput(JSON.stringify(r)).setMimeType(JSON)`。例外は `{ok:false,error:'うまく保存できませんでした。もう一度お試しください'}`
  - `SheetStore`：SpreadsheetApp で Store を実装。`lock` は `LockService.getScriptLock().waitLock(10000)`
  - `setup()`：スプレッドシートに5シートと見出し行を作り、config に年度「2027年 同期会」、開始「17時スタートを考えています」、候補日 `[{id:'d1',label:'2/13(土)'},{id:'d2',label:'2/20(土)'}]`、結論時期4つ、decided 空を書く。ドライブにフォルダ「同期会デスク_写真」を作り ID をスクリプトプロパティへ
  - `setKey()`：`Browser.inputBox('合言葉')` の SHA-256 を config の keyHash に書く（合言葉をコードに書かないため）
  - `savePhoto(b64)`：JPEG として保存→「リンクを知っている人は閲覧可」→ id を返す。表示 URL は `https://lh3.googleusercontent.com/d/<id>=w1600`
- [ ] **Step 2: `tools/build-gas.sh` を書き、`bash tools/build-gas.sh && node --check dist/apps-script.gs` が通る**
- [ ] **Step 3: `docs/setup-for-kobayashi.md`** — kobahim@gmail.com で①スプレッドシート新規作成→②拡張機能→Apps Script→`apps-script.gs` の中身を全部貼る→③`setup` を実行して許可→④`setKey` を実行して合言葉を入れる→⑤デプロイ→新しいデプロイ→種類ウェブアプリ、実行ユーザー「自分」、アクセス「全員」→⑥表示された URL をチャットに貼る。各段で画面に出る英語のボタン名を併記
- [ ] **Step 4: コミット** `"gas: 本番用の入口とセットアップ手順"`

### Task 5: 画面（試作→本番）

**Files:**
- Create: `src/web/index.html`（`prototype.html` から CSS・HTML を移し、見本データと「試作品」の帯を外す）, `src/web/app.js`, `test/web.test.js`

**Interfaces:**
- Consumes: API 表、`tally`・`listMembers`・`isNew`・`validate*`
- Produces: `window.DOKIKAI_API`（ビルドで埋め込む Apps Script の URL）を読む

- [ ] **Step 1: テスト**（app.js の純粋部分を export して Node で）
  - `esc('<img src=x onerror=1>')` に `<` が残らない
  - `whenLabel` など表示用の小関数があればその結果
- [ ] **Step 2: 失敗を確認**
- [ ] **Step 3: 実装**
  - 起動：localStorage の token があれば `state`、なければ登録画面。token 無効なら登録画面へ
  - 合言葉画面は StatiCrypt が受け持つので、試作の合言葉画面は消す。合言葉の SHA-256 は StatiCrypt 解錠後に `sessionStorage` から得られないため、ビルド時に `keyHash` を埋め込む（`tools/build.sh` が `DOKIKAI_PASS` から計算。暗号化された中に入る）
  - 送信中はボタンを無効化して「送信中…」。失敗時はエラー文をトーストで出し、入力は消さない
  - 投稿・トークは `cid = Date.now()+乱数` を付ける
  - 写真：`<input type=file accept=image/*>` → canvas で長辺1600px・JPEG 品質0.8に縮小→base64。4枚まで
  - トーク：開いている間 30秒ごとに `talkSince`。描画後 `#talk` を一番下へ
  - 「わたし」に「写真は外に転送しないでください」
  - config.decided があれば日程タブを最終出欠（出席／欠席、二次会 参加／不参加）に切替
- [ ] **Step 4: PASS、`node --check src/web/app.js`**
- [ ] **Step 5: コミット** `"web: 本番の画面"`

### Task 6: ビルドと暗号化

**Files:**
- Create: `tools/build.sh`, `.gitignore`（`dist/`、`node_modules/`）

**Interfaces:**
- Consumes: `src/web/*`、環境変数 `DOKIKAI_PASS`、`DOKIKAI_API`
- Produces: ルートの `index.html`（暗号化済み）

- [ ] **Step 1: `build.sh`**：core.js と app.js を index.html に inline → `dist/plain.html` → `npx staticrypt@3.5.4 dist/plain.html -p "$DOKIKAI_PASS" --short --template-title "第一日赤研修医同期会デスク" --template-instructions "ヒント：院長" --template-button "入る" --template-placeholder "合言葉" -d dist/enc` → `<head>` 直後に noindex を挿入 → ルートの `index.html`
- [ ] **Step 2: 確認**：`grep -c noindex index.html` が1、`grep -c "$DOKIKAI_PASS" index.html` が0、`grep -c "ヒント：院長" index.html` が1
- [ ] **Step 3: コミット** `"build: 暗号化ビルド"`（`DOKIKAI_PASS` はコマンドにだけ渡し、履歴・ファイルに残さない）

### Task 7: 公開と通し確認

- [ ] **Step 1:** 小林が `docs/setup-for-kobayashi.md` を行い、Apps Script の URL を受け取る
- [ ] **Step 2:** `DOKIKAI_API=<URL> DOKIKAI_PASS=… bash tools/build.sh` → push
- [ ] **Step 3:** 小林が GitHub の Settings → Pages → Branch `main`、フォルダ `/ (root)` → Save
- [ ] **Step 4:** 通し確認（クラウドのブラウザで）：合言葉で解錠→登録→2/13 に②＋時期→送る→「みんなの回答」に出る→プロフィール保存→トークにお知らせ→写真1枚の近況→みんな の一覧に出る→別名で登録しトーク→自分のデータを消す→一覧から消える。確認用の登録はすべて最後に消す
- [ ] **Step 5:** LINE グループへの案内文の下書きを作る（送信は小林）。台帳 T169 を更新

---

## Self-Review メモ

- 設計書の全項目（入口・登録・4タブ・写真・トーク30秒・最終出欠・削除・守り）に対応するタスクあり。開催記録・通知は対象外のまま
- 型と名前：`handle`・`Store`・`tally`・`listMembers` は Task 2・3・5 で同じ名前
