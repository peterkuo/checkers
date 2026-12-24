# Checkers（西洋跳棋）

- **線上正式站**：https://peterkuo.github.io/checkers/
- **公開目錄**：https://peterkuo.github.io/webApps/

靜態、離線優先的 8×8 英美標準西洋跳棋（English Draughts / American Checkers）Web App，內建 6 級校準純 JS 32-bit Bitboard AI、名局打譜、擺殘局、PDN/FEN 匯出與匯入、以及零伺服器 WebRTC P2P 雙人對戰與觀戰。

## 主要功能
- **WCDF 標準規則**：強制吃子、強制連續跳吃、升王當步結束回合、80 半步（40 步規則）與三次重複判和；支援「標準開局」與「隨機三步開局（3-Move Ballot）」。
- **6 級校準純 JS 32-bit Bitboard AI**：Zobrist 置換表＋PVS＋連跳靜態搜尋＋開局庫＋殘局深搜，搭配依對手難度換算的「◎ 評估」。
- **名局打譜與擺殘局**：內建 14 局經典開局、戰術打擊、標準殘局與大師名局（支援猜著模式與接手對弈），並提供互動擺殘局與一鍵 QR 分享。
- **完整 PDN / FEN 支援**：複製／下載 `.txt`、手動貼上 PDN/FEN 直接開打／打譜／核對。
- **雙人對戰與觀戰**：同機雙人（同向／自動翻轉）與線上 4 碼房號＋QR 掃碼＋最多 8 人觀戰，支援雙方同意悔棋／提和／電腦輔助。
- **18 語系與單檔離線版**：支援 `Ctrl+S` / `⌘S` 下載單檔 `offline.html`。

## 開發與測試
```powershell
node tools/preview.mjs 4196 --lan 192.168.1.25
node tools/offline.mjs
node --test tools/verify.mjs
node tools/audit-engine.mjs
node tools/audit-mutation.mjs
node tools/audit-p2p.mjs
node tools/calibrate-levels.mjs --games 36
```
