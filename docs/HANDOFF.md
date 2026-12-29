# 專案交接（Checkers）

## 目標與使用情境
建立 8×8 英美標準西洋跳棋（`checkers`）離線優先靜態 Web App，100% 對齊 `xiangqi` 母版體驗與 `TWO-PLAYER-GAME-SPEC.md` 憲法清單，支援桌機橫向雙欄與手機直向單欄（`390×844` 0px 水平溢出）。

## 使用者已確認的偏好、專案例外及原因
- 僅專注 8×8 英美標準跳棋（WCDF），不混入 10×10 國際飛王；附帶「標準開局 / 隨機三步開局（3-Move Ballot）」切換與 3 套護眼棋盤配色（松綠米白／經典胡桃木／高對比石板）。
- 40 步和局規則採 WCDF 正式定義：雙方各 40 步（80 半步）無吃子無動兵。
- 單出純 JS 輕量版（MIT），無須額外推出 `checkers-master`；憲法核對清單 0 項省略。

## 檔案分工、資料保存、版本與快取機制
- 核心程式：`engine.js`（32-bit Bitboard 規則與 PDN/FEN）、`ai.js`（Zobrist TT + PVS + Q-Search + 6 級校準）、`classics.js`（14 局驗證名局與殘局）、`pvp.js`（WebRTC P2P + 8 人觀戰）、`qr.js`（純 JS SVG QR）、`app.js`（UI/互動/狀態/錯誤逃生出口/R053 分享）、`locales.js`（18 語系、209 鍵）。
- 資料保存：`localStorage` 鍵 `taione:checkers:v1`，帶 `schemaVersion: 1` 並逐欄驗證安全降級，損毀 JSON 不白屏；全域 `error` / `unhandledrejection` 顯示底部自救列（`#errorEscape`）。
- 目前版本：**`v004`**（Wave 2 棋類 `v2`＋`R163` 護眼配色對齊；已封存舊版 `history/v001.html` 與更新 `history/index.json`）。

## 本次修繕摘要（`v004` / Wave 2 棋類 `v2`＋`R163` 對齊，2026-12-27）
- 手機直向改採 5 層 Flex 直列（徹底修復 `.topbar` 75px 雙行與 **`#undoBtn`–`#menuBtn` 320px 巨柱按鈕**，鎖定單行頂列 `≤ 52px`、底部按鈕 `48px` 高），並將 `#language` 收進 `#helpDialog` 頂端、`t(key)` 改安全 fallback、`.menu-stack`/`.newgame-opts` 補 `minmax(0, 1fr)` 清零全部 `stability-lint` 警告。
- 新增 `R163` 護眼背景與功能區同步配色（6 組預設色票＋自訂 `<input type="color">`、深色模式棋盤微降亮度 `0.93`），持久化於 `taione:checkers:v1`；新增 `#evalBar` 細長勝率條（`position: absolute` 0px 擠移）、終局 `#reviewStrip` 覆盤找 3 大失誤＋迷你 SVG 曲線＋`taione:checkers:mistakes:v1` 錯題本分頁、猜招 v2（暫停評估、±3% 好手同認）、進行中 `#newGameBtn` 3 秒二次確認（R099）；18 語系全齊。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生單檔 `offline.html`（413,819 位元組隔離檢核通過，不含外連、CDN、追蹤碼與 `location.reload`）；`tools/verify.mjs` **19/19** 全過。
- 授權：MIT License；`qr.js` 內嵌 `@paulmillr/qr` MIT 授權；圖示由 `tools/icons.mjs` 程式生成原創棋盤圖樣。

## 本次修繕摘要（`v003` / 依 `docs/REVIEW.md` Top 3 與關鍵 Bug 修繕）
- **修好 `#evalProfileQuick` 狀態同步並清除象棋幽靈死碼**：補齊 `renderControls()` 的 `#playBar.eval-open`、`#evalProfileQuick[hidden]` 與 `#evalSlot.is-single/.is-pair` 同步，手機直向開啟 `◎ 評估` 時下方正確展開 ≥ 44px 速度切換選單、桌機關閉時不再佔位；移除 `index.html` 未接線的 `#pvpOppAssistBar`／`#pvpDrawResignBar` 與 `style.css` 逾百行象棋殘留樣式（`.piece-tray`、`#evalSelfSelect`、`#evalOpponentSelect`、`.hold-confirm-btn` 等）。
- **雙人認輸／提和明確入口＋R099 雙擊防誤觸**：線上對戰與同機雙人皆於狀態列提供獨立 `#quickDrawBtn` 與 `#quickResignBtn`（認輸與同機判和採雙擊確認，3.2 秒自動復原防誤觸），不再藏在「規則」按鈕內。
- **分享與 PDN/FEN 棋譜分流＋終局戰績重播分享**：頂部 `#quickShareBtn` 開啟精簡分享面板（分享西洋跳棋、QR Code、本局／打譜連結，附切換至 PDN/FEN 棋譜工具連結）；`☰ 模式 → 匯出／匯入棋譜` 專注 PDN/FEN 專業工具；終局 `#resultShareBtn` 改為組合勝負摘要＋`?pdn=` 重播連結（超長時安全退回乾淨首頁網址）。
- **首屏 80/20 微減法與微回饋**：第 0 步隱藏 `#moveLog`；手機直向 `#playBar` 收斂為 5 鍵（收納 `#swapBtn` 並於 `#newGameDialog` 補上 `#flipBoardBtn`）；強制吃子誤觸不可動棋子時顯示輕 Toast 提示；`#newGameDialog` 補上 `3-Move Ballot` 白話說明；補上鍵盤 `←` / `→` 方向鍵切步與 18 語系 9 個新鍵值。
- **驗證結果**：`node --test tools/verify.mjs` **19/19 PASS**、`stability-lint checkers` **0 error / 0 warn**、`stability-smoke checkers` **5/5 gates PASS**、`tools/audit-p2p.mjs` **PASS**、`offline.html` 重建通過。

## 本次更新的通用偏好與範本同步狀態（`v002` / R2）
- 對齊 `webapp-kit` `d6540e5`（`2026-12-25`）：
  - `docs/KNOWLEDGE.md` 升級為四層黃金結構（≤ 150 行）。
  - 補齊 Open Graph（`og:type`、`og:title`、`og:description`、`og:url`、`og:image`）。
  - 補齊 CSS Design Tokens（`--bg`、`--surface`、`--ink`、`--accent`、`--line`、`--radius`、`--tap-min: 44px`）、WCAG AA `--muted: #5c564c`、`prefers-reduced-motion: reduce` 與主要觸控目標 ≥ 44×44px。
  - R053 分享按鈕：保留右上角 `#quickShareBtn` 開啟 `#notationDialog`（QR／PDN／FEN／殘局連結），並新增頂部「分享西洋跳棋（`#shareAppBtn`）」與終局膠囊（`#resultShareBtn`），皆優先呼叫 `navigator.share`、降級複製乾淨正式網址（`https://peterkuo.github.io/checkers/`）＋ 1.8 秒淡出不擠動版面 Toast。
  - 統一快捷鍵：`?` 開說明、`Esc` 關彈窗／取消選子／關閉複製降級列、`Ctrl/⌘+S` 下載離線單檔。
  - 新增 `tools/smoke.mjs` 與 `.github/workflows/verify.yml`（含 static verify、3 項 audit、Playwright 雙視窗 smoke、Pages 上線煙霧檢核）。
  - 修正 4 項既有問題：`site.js` 殘留未定義變數 `count`、`style.css` 未定義 `var(--wood-mid)` / `var(--panel)`、桌機棋盤誤沿用象棋 `0.902` 比例導致上下留邊（修正為 1:1 `780×780`）、以及 `#evalSlot` 桌機版改並排 `[◎ 評估 | 快速 ▾]`；另強化擺殘局棋子 SVG 圖示、PDN 數字可讀性、歷史步 `is-future` 視覺、打譜播放/暫停按鈕切換、同機翻盤 Undo/Redo 同步與 RTL 邏輯屬性。

## 本機預覽、測試、建置及發布指令
- 本機預覽：`node tools/preview.mjs 4196 --lan 192.168.1.25`
- 離線單檔：`node tools/offline.mjs`
- 編版：`node tools/prepare-preview.mjs`
- 驗證：`node --test tools/verify.mjs`、`node tools/audit-engine.mjs`、`node tools/audit-mutation.mjs`、`node tools/audit-p2p.mjs`、`node tools/calibrate-levels.mjs --games 36`

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 儲存庫：`https://github.com/peterkuo/checkers`（Public，分支 `main`）
- 歷史發布：`v001`（`89bbeb8` / `f32921d`）已封存至 `history/v001.html`
- GitHub Pages 來源：`main` 根目錄（`/`）
- 正式網址：`https://peterkuo.github.io/checkers/`

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- **Local 測試清單（`webapp-kit/webApps.html`）**：已於 `v001` 登記（本輪未更動）。
- **GitHub 公開目錄（`webApps`）**：本輪依協調指示未改動，待協調者統一批次同步與使用者確認總覽介紹文案。

## 已測項目與結果、實機待測項目
- `node --test tools/verify.mjs`：**19/19 PASS**
- `tools/audit-engine.mjs`（2,000 局差分＋對稱不變量＋6/6 戰術）：**PASS**
- `tools/audit-mutation.mjs`：**12/12 (100% KILLED)**
- `tools/audit-p2p.mjs`：**PASS**
- `fixedHTML`（`v002` `offline.html` 隔離檢查）：**PASS**
- 無頭 Edge Playwright 煙霧測試：桌機 `1280×800`（棋盤 `780×780`、評估與速度並排）、手機 `390×844`（棋盤 `386×386`、`playBar` 完整可見、0px 溢位）、`file://` 離線單檔 `v002`、以及封存檔 `history/v001.html` 皆 **0 console error / 0 pageerror / 0 溢位**；核心落子＋AI 回應＋悔棋 `is-future`、R053 `navigator.share`／降級複製乾淨網址＋Toast、QR `<svg>` 216×216、`?` 快捷鍵、擺殘局 5 枚圖示、`localStorage` `schemaVersion: 1` 還原、損毀 JSON 降級、全域錯誤逃生列皆 **PASS**。
- 待實機確認：手機實機點擊 `navigator.share` 原生分享面板與線上 `https://peterkuo.github.io/checkers/` 部署後 `version.js` 顯示 `v002`。

## 已知限制與下一步
- 本機未連外測試 GitHub Actions 執行結果，推送後可於 Actions 頁檢視 `Verify Web App` workflow；`webApps` 公開目錄待協調者批次同步。

## v005 回歸檢查

進入連線房時撤銷舊 AI 計時器。R252 再核對棋局與控制權，避免延遲動作干擾新局。
