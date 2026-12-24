# Checkers（西洋跳棋）｜專案知識庫

> 最後更新：2026-12-25

## 🏛️ 第一層：憲法原則（不可動底線）
1. 100% 遵守 [TWO-PLAYER-GAME-SPEC.md](../../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md) 9 項強制核對清單，無任何省略項目。
2. 8×8 WCDF 標準規則：黑先（1–12）、強制吃子、強制連續跳吃、兵升王當步結束回合、80 半步（40 步規則）與三次重複判和。
3. 單一純 JS 輕量版（MIT），以 32-bit Bitboard + Zobrist TT + PVS + 殘局深搜達人類天花板，不另出 `checkers-master`。

## ⭐ 第二層：核心重點與現行決策
- **Bitboard 座標與視角**：邏輯採標準 PDN 1–32（黑 1–12 往下走、白 21–32 往上走）；UI 預設 `flipped = false` 將黑方置於底部往上走，確保 PDN 100% 標準且體感直覺。
- **AI 分層 TT 隔離**：`ai.js` 的 `evalTier`（0–3）切換時必須清空共用 TT（`lastTTEvalTier !== evalTier`），避免 L5 低階評估寫入的條目污染 L6 高階搜尋（實測修正後 L6 vs L5 從 62.5% 躍升至 83.3% 且 0 敗）。
- **`qr.js` 整合要點**：全域匯出改名為 `QrEncode`，且 `@paulmillr/qr` 的 `ecc` 參數須傳 `'medium'`（非 `'M'`），否則會在 `try/catch` 中靜默退回純文字網址。
- **`BoardPvP` 介面**：`pvp.js` 匯出 `createRoom` / `joinRoom`（非 `openSession`）；`assist` 規則對應 `off / both / black / white`。

## 📥 第三層：近期討論收件區
- 2026-12-25：完成 v001 全功能建置、6 道驗收、L1–L6 校準與雙視窗實機 E2E，待使用者試玩後決定是否發布。
