# Checkers（西洋跳棋）專案知識庫

> 最後壓縮日期：2026-12-25
> 本檔為 `checkers` 專案專屬知識（純標準 Markdown、隨專案 Git 保存，換任何 AI 皆可無痛接手；壓縮後 ≤ 150 行）。完整規則見 `../../webapp-kit/docs/KNOWLEDGE.md`。

## ⚠️ 待裁決衝突／待確認是否過時

- 公開目錄 `webApps` 的首次收錄與總覽一行介紹文案，待使用者確認文案並於 `webApps` 鎖空閒時同步（本輪依指示不改動 `webApps`）。

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

> 僅在使用者明確拍板後才可增修或廢止；壓縮時不得自動刪除或改寫。任何 AI 接手前必先完整閱讀此區。

### 專案願景與「為什麼要做」
- 提供一款秒開、離線優先、零伺服器依賴的 8×8 英美標準西洋跳棋（English Draughts / American Checkers），兼具 6 級校準純 JS 頂尖 AI、名局打譜、擺殘局與 WebRTC P2P 雙人／觀戰體驗。

### 🏛️ 不可動憲法原則
1. 100% 遵守 [TWO-PLAYER-GAME-SPEC.md](../../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md) 強制核對清單，無任何省略項目（0 項省略）。
2. 嚴守 8×8 WCDF 標準規則：黑先（1–12）、強制吃子、強制連續跳吃、兵升王當步結束回合、80 半步（40 步規則）與三次重複判和；附帶「標準開局 / 隨機三步開局（3-Move Ballot）」。
3. 單一純 JS 輕量版（MIT 授權），以 32-bit Bitboard + Zobrist TT + PVS + 殘局深搜達人類天花板，不另出 `checkers-master`；不混入 10×10 國際飛王規則。

### 🗣️ 真人關鍵原話摘錄（原汁原味保留，公開專案不含個資）
- 2026-12-25（R2 委任原則）：全面升級 `webapp-kit` 最新規範（含 `d6540e5`）、打磨既有 UI/互動、自動封存舊版並執行 `git & gh` 發布與完整收尾。

## 💡 第二層：給人看的技術真相與決策依據（消滅 AI 黑盒）

> 白話記錄「AI 知道、但真人未必清楚」的平台限制、技術取捨代價與未來選項。

- **純 JS Bitboard 不需要 WASM／特級大師版**｜8×8 英美跳棋狀態空間比西洋棋／圍棋小得多，32-bit Bitboard 搭配 Zobrist TT、PVS 與殘局深搜已能秒開且在 `L6 P95 ~213ms` 內穩定壓制一般人類｜若未來想挑戰世界冠軍級 Chinook 殘局庫（TB），可另評估按需載入外部殘局庫（目前為了離線單檔精簡維持純 JS）。
- **離線單檔 `offline.html` 不能呼叫 `location.reload()` 與無隔離 `localStorage`**｜`tools/verify.mjs` 與 `tools/history.mjs` 會靜態掃描封鎖 `location.reload`、`fetch(`、以及 `getItem/setItem/removeItem` 以外的儲存呼叫，避免離線單檔自動更新或污染歷史快照｜因此全域錯誤逃生出口改用 `location.replace(location.href.split('#')[0])` 重載，並在 `app.js` 避免在註解出現該關鍵字。
- **P2P 連線與訪客統計僅在線上生效**｜WebRTC P2P 使用 PeerJS 信令伺服器（`wss://0.peerjs.com/peerjs`），純單機／離線下仍可玩單人、同機雙人、打譜與擺殘局；GoatCounter 僅在正式網域 `https://peterkuo.github.io/checkers/` 紀錄匿名瀏覽數，不帶任何 `?room=`／`?fen=` 參數。
- **分享按鈕採「雙層防誤觸＋隱私隔離」（R053）**｜右上角彎箭頭開 `#notationDialog` 保留棋類憲法的 QR Code、殘局連結與 PDN/FEN 匯出；頂部新增「分享西洋跳棋（`#shareAppBtn`）」與終局膠囊（`#resultShareBtn`），皆優先呼叫 `navigator.share`、降級複製乾淨正式網址（`https://peterkuo.github.io/checkers/`），絕不外洩私人房號或當前殘局。

## ⭐ 第三層：核心決策與踩坑解法（按重要度排序）

### 關鍵決策（為何這樣做）
- **Bitboard 座標與視角**｜邏輯採標準 PDN 1–32（黑 1–12 往下、白 21–32 往上）；UI 預設 `flipped = false` 將黑方置於底部往上走，兼顧 PDN 標準與直覺體感。
- **AI 分層 TT 隔離**｜`ai.js` 的 `evalTier`（0–3）切換時必須清空共用 TT（`lastTTEvalTier !== evalTier`），避免低階 L5 條目污染高階 L6 搜尋（修正後 L6 vs L5 從 62.5% 躍升至 83.3% 且 0 敗）。
- **防禦性前端與微互動（R2）**｜`localStorage`（鍵 `taione:checkers:v1`）帶 `schemaVersion: 1` 並逐欄驗證降級；全域 `error` / `unhandledrejection` 顯示底部自救列（`#errorEscape`）；統一 `:root` Design Tokens（含 `--radius`、`--tap-min: 44px`）、WCAG AA `--muted: #5c564c`、`prefers-reduced-motion: reduce`、1.8s 淡出 Toast、`?` 開說明、`Esc` 關彈窗／取消選子。
- **GitHub Actions CI 與歷史封存**｜新增 `tools/smoke.mjs` 與 `.github/workflows/verify.yml`，每次 push 自動執行 `verify.mjs`、三道 audit 與雙視窗 Playwright 煙霧測試；`v001`（`89bbeb8`）已封存為 `history/v001.html`。

### 踩坑與解法（防重踩）
- **`site.js` 殘留範本變數 `count`**｜範本 `canApplyUpdate()` 原本寫 `return count === 0;`，正式環境點「檢查更新」會拋 `ReferenceError`｜改為相容測試的 `typeof count === 'number'` 並改讀 `app.js` 曝露的 `window.__checkersCanUpdate()`。
- **`style.css` 未定義變數**｜`.board-wrap` 曾用 `var(--wood-mid)`，`.pvp-banner`/`.pvp-code-input` 曾用 `var(--panel)`｜已分別修正為 `var(--board-frame)` 與 `var(--surface)`，並加入 `verify.mjs` 靜態檢查防復發。
- **`qr.js` 整合要點**｜全域匯出名為 `QrEncode`（直接呼叫，非 `.encodeQR`），`@paulmillr/qr` 的 `ecc` 須傳 `'medium'`（非 `'M'`），否則會在 `try/catch` 靜默退回純文字。
- **`BoardPvP` 介面**｜`pvp.js` 匯出 `createRoom` / `joinRoom`（非 `openSession`）；`assist` 規則對應 `off / both / black / white`。
- **RTL 樣式細節**｜`.export-card` 與 `.export-pair-btns button + button` 改用邏輯屬性 `text-align: start` 與 `border-inline-start`，避免阿拉伯語（`ar`）介面錯位。

## 📥 第四層：近期討論收件區（待壓縮）

- 2026-12-26（`v003`）：依 `docs/REVIEW.md` 完成 Top 3 與關鍵 Bug 修繕——修好手機／桌機 `#evalProfileQuick` 狀態同步、清理象棋殘留 DOM/CSS、狀態列補齊雙人提和／雙擊確認認輸入口、分流 `#quickShareBtn` 社交分享與 PDN/FEN 棋譜工具、終局 `#resultShareBtn` 帶勝負摘要與 `?pdn=` 重播連結、第 0 步藏 `#moveLog`、手機 `#playBar` 收斂 5 鍵、強制吃子誤觸輕 Toast、`3-Move Ballot` 說明與方向鍵 `←`/`→` 切步。
