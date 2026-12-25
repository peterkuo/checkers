# Checkers (`checkers`) 專案規範

- 本專案為 8×8 標準英美跳棋（English Draughts / American Checkers，WCDF 標準），採純 JS 32-bit Bitboard 單一輕量版（MIT 授權），不另開 `checkers-master`。
- 遵循 `C:\projects\webApp\webapp-kit\AGENTS.md`、`docs\KNOWLEDGE.md`（四層結構：開工必讀第一、二層且絕不擅改真人原話與憲法；口令 `收尾` 依 SOP 更新交接與知識庫、盤點並釋鎖）與 `C:\projects\webApp\webapp-kit\docs\TWO-PLAYER-GAME-SPEC.md` 憲法核對清單（0 項省略）。
- 規則特例與確認事項：
  - 黑方先手（標準 PDN 1–12 格），白方後手（21–32 格）；預設將玩家執子方置於棋盤下方。
  - 強制吃子與強制連續跳吃；兵走到底線升王並立即結束回合；王可前後斜走與前後連跳（不飛王）。
  - 和局規則：雙方各 40 步（80 半步 `noProgress >= 80`）無吃子無動兵，或三次重複局面。
  - 內建「標準開局」與「隨機三步開局（3-Move Ballot）」切換。
- 常用指令（於 `C:\projects\webApp\checkers` 執行）：
  - 本機預覽：`node tools/preview.mjs 4196 --lan 192.168.1.25`
  - 建置離線單檔：`node tools/offline.mjs`
  - 規範驗證：`node --test tools/verify.mjs`
  - 6 道品質驗收：`node tools/audit-engine.mjs && node tools/audit-mutation.mjs && node tools/audit-p2p.mjs`
  - AI 難度校準：`node tools/calibrate-levels.mjs --games 36`
