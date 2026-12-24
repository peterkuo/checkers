# 專案交接（Checkers）

## 目標與使用情境
建立 8×8 英美標準西洋跳棋（`checkers`）離線優先靜態 Web App，100% 對齊 `xiangqi` 母版體驗與 `TWO-PLAYER-GAME-SPEC.md` 9 項憲法清單，支援桌機橫向雙欄與手機直向單欄（`390×844` 0px 水平溢出）。

## 使用者已確認的偏好、專案例外及原因
- 僅專注 8×8 英美標準跳棋（WCDF），不混入 10×10 國際飛王；附帶「標準開局 / 隨機三步開局（3-Move Ballot）」切換與 3 套護眼棋盤配色（松綠米白／經典胡桃木／高對比石板）。
- 40 步和局規則採 WCDF 正式定義：雙方各 40 步（80 半步）無吃子無動兵。
- 單出純 JS 輕量版（MIT），無須額外推出 `checkers-master`。
- 憲法 9 項清單 0 項省略。

## 檔案分工、資料保存、版本與快取機制
- 核心程式：`engine.js`（32-bit Bitboard 規則與 PDN/FEN）、`ai.js`（Zobrist TT + PVS + Q-Search + 6 級校準）、`classics.js`（14 局驗證名局與殘局）、`pvp.js`（WebRTC P2P + 8 人觀戰）、`qr.js`（純 JS SVG QR）、`app.js`（UI/互動/狀態）、`locales.js`（18 語系）。
- 資料保存：`localStorage` 鍵 `taione:checkers:v1`（存語言、難度、偏好設定與單人對局進度）。
- 版本：`v001`（尚未初始化 Git / 未提交 / 未發布）。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生單檔 `offline.html`（不含外連與追蹤碼），`tools/verify.mjs` 18/18 全過。
- 授權：MIT License；`qr.js` 內嵌 `@paulmillr/qr` MIT 授權；圖示由 `tools/icons.mjs` 程式生成原創棋盤圖樣。

## 本機預覽、測試、建置及發布指令
- 區網預覽（執行中）：`http://192.168.1.25:4196`（`node tools/preview.mjs 4196 --lan 192.168.1.25`）
- 測試：`node --test tools/verify.mjs`、`node tools/audit-engine.mjs`、`node tools/audit-mutation.mjs`、`node tools/audit-p2p.mjs`、`node tools/calibrate-levels.mjs --games 36`

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 儲存庫：`https://github.com/peterkuo/checkers`（Public，分支 `main`）
- 首次發布提交：`f32921d927f5afeefbe8408a3f5b129cbf08f7db`（`v001`）
- GitHub Pages 來源：`main` 根目錄（`/`，`https_enforced: true`），API 建置狀態 `built`（無錯誤）
- 正式網址：`https://peterkuo.github.io/checkers/`

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- **Local 測試清單（`webapp-kit/webApps.html`）**：已透過 `catalog.mjs --add checkers "西洋跳棋"` 登記並刷新。
- **GitHub 公開目錄（`webApps`）**：待補同步（發布當下有 14 個並行任務排隊競爭 `webApps` 鎖，且此環境對 `peterkuo.github.io` 連線逾時，待網路恢復與鎖清空後執行 `node tools/publish-app.mjs checkers --sync` 補齊首次收錄，並先由使用者確認總覽介紹文案）。

## 已測項目與結果、實機待測項目
- 詳見 [AUDIT_REPORT.md](../AUDIT_REPORT.md)：6 道品質驗收、L1–L6 36 局校準、`verify.mjs` 18/18、以及桌機 `1280×800`＋手機 `390×844` 實機瀏覽器 E2E 皆全數 PASS。
- 本機對 `https://peterkuo.github.io/checkers/` 直接 HTTP 探測逾時，待手機或一般網路實開確認正式站頁面與 `version.js`。

## 已知限制與下一步
- 下一步：請使用者確認公開目錄 `webApps` 的總覽介紹文案後，於 `webApps` 鎖空閒時補跑 `node C:\projects\webApp\webapp-kit\tools\publish-app.mjs checkers --sync` 完成公開清單首次收錄。
