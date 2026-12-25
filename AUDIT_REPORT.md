# Checkers (`v001`) 品質驗收報告

日期：2026-12-25

## 1. 六道品質驗收總表

| 驗收項目 | 腳本／環境 | 結果 | 關鍵數據 |
| --- | --- | --- | --- |
| 1. 獨立 Reference Model 差分測試 | `tools/audit-engine.mjs` | **PASS** | 2,000 局、138,998 半步、33,624 吃子、4,377 連跳、6,335 升王，0 差異 |
| 2. Property-Based 不變量與對稱性 | `tools/audit-engine.mjs` | **PASS** | 3,979 次 180° 旋轉對稱＋Bitboard 守恆＋PDN/FEN 往返＋升王當步結算 |
| 3. AI 戰術回歸測試 | `tools/audit-engine.mjs` | **PASS** | 6/6 全過（連跳勝、圍堵勝、防守避敗、雙王殘局優勢） |
| 4. 隔離環境定向 Mutation Testing | `tools/audit-mutation.mjs` | **PASS** | **12/12（100% KILLED）**，於獨立 VM 執行不污染原始碼 |
| 5. P2P 故障注入與協議對抗測試 | `tools/audit-p2p.mjs` | **PASS** | 房號清理、輔助權限、重複／亂序／非法步／畸形封包攔截、認輸分離全過 |
| 6. `verify.mjs`＋`offline.html`＋雙視窗 E2E | `tools/verify.mjs` + 實機瀏覽器 | **PASS** | `verify.mjs` **18/18**；桌機 `1280×800` 與手機 `390×844` **0 錯誤、0px 溢出、QR `<svg>` 216×216 實機渲染** |

## 2. L1–L6 難度分級校準（`tools/calibrate-levels.mjs --games 36`）

- **相鄰勝率階梯（目標 65%–92%）**：
  - `L2 vs L1`: **84.7%** (W:27 D:7 L:2) — PASS
  - `L3 vs L2`: **88.9%** (W:28 D:8 L:0) — PASS
  - `L4 vs L3`: **75.0%** (W:20 D:14 L:2) — PASS
  - `L5 vs L4`: **77.8%** (W:20 D:16 L:0) — PASS
  - `L6 vs L5`: **83.3%** (W:24 D:12 L:0) — PASS
- **戰術下限防呆（L3–L6 漏殺率 = 0%）**：L3–L6 皆 **6/6 (0 miss)** — PASS
- **確定性與對手勝率模型**：L4–L6 連續 5 次重跑 **100% 一致**；開局 `opponentLevel` 勝率對 L1 = **93%**、對 L6 = **51%** — PASS
- **回應延遲**：L1–L5 P95 **≤ 6.3ms**（門檻 400ms）、L6 P95 **213.1ms**（門檻 1000ms）— PASS

## 3. 實機瀏覽器雙視窗 E2E 摘要（`http://192.168.1.25:4196`）
- **桌機 `1280×800`**：0 Console Error、0px 水平溢出、`◎ 評估` 隨 `opponentLevel` 動態變化（Lv.3 73% / Lv.1 93% / Lv.6 50%）、QR `<svg>` 216×216 實機渲染、PDN/FEN 手動貼上匯入、名局打譜與「↩ 回打譜」、擺殘局預設開打全部實測通過。
- **手機 `390×844`**：0 Console Error、0px 水平溢出（191 個可見元素最大右緣 388px ≤ 390px）、棋盤／操作列／語言選單完整可見不截字。

## 4. `v002` R2 規範升級與 UI 打磨回歸（2026-12-25）
- `tools/verify.mjs`：**19/19 PASS**（含新增 Open Graph、CSS Design Tokens、`prefers-reduced-motion`、無未定義變數、R053 分享、`schemaVersion`、全域錯誤逃生列與零 CDN 檢查）。
- `tools/audit-engine.mjs`：**PASS**（2,000 局 138,998 半步 0 差異、3,979 次不變量對稱、6/6 戰術）。
- `tools/audit-mutation.mjs`：**12/12 (100% KILLED)**。
- `tools/audit-p2p.mjs`：**PASS**。
- 無頭 Edge Playwright E2E：桌機 `1280×800`（棋盤修正為精準 `780×780` 1:1、評估列並排）、手機 `390×844`（棋盤 `386×386`、`playBar` 可見、觸控目標 ≥ 44×44px）、`file://` `offline.html`（`v002`）與 `history/v001.html`（`v001`）皆 **0 Error / 0px 溢位**；核心落子/AI/悔棋、R053 分享與降級複製＋1.8s Toast、QR `<svg>` 216×216、`schemaVersion: 1` 重整還原、損毀 JSON 降級、錯誤逃生列全過。
