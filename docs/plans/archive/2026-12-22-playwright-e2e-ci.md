# Playwright E2E + GitHub Actions 審核機制

## User Story

身為審核 PR 的開發者，我希望每個 PR 都自動跑瀏覽器端的 E2E 測試，留下每個測試的錄影與截圖，並在畫面意外改變時擋下合併，讓我不用自己在本機操作就能確認功能與畫面。

## Spec

- Playwright（chromium）涵蓋：權限導向、前台購物流程、綠界付款導轉（攔截表單，不連真正的綠界）、後台管理。
- 每個測試都錄影、截圖，失敗時保留 trace；關鍵步驟額外附加全頁截圖。
- 視覺回歸：`toHaveScreenshot`，基準圖 commit 進 `e2e/__screenshots__/`，只在 CI 的 Linux Playwright 映像產生；遮罩訂單編號、日期、MerchantTradeNo、toast，外部圖片換成固定圖。
- E2E 使用獨立資料庫（`DB_PATH=e2e/.tmp/e2e.sqlite`），每次重建。
- GitHub Actions：
  - `ci.yml`：`unit`（Vitest）與 `e2e`（Playwright）兩個 job；上傳報告 artifact；PR 留一則會自動更新的結果留言；E2E 失敗時檢查失敗。
  - `update-snapshots.yml`：PR 加上 `update-snapshots` 標籤或手動執行，重新產生基準圖並 commit 回分支。
- `.claude/agents/` 沒有寫入權限，新版 test-runner 放在 `docs/agents/test-runner.md.example`。

## Tasks

- [x] `@playwright/test` 1.66.1、`playwright.config.js`、npm scripts、`e2e/docker.sh`
- [x] `src/database.js` 支援 `DB_PATH`；`vitest.config.js` 只收 `tests/`；`.gitignore`
- [x] `e2e/fixtures.js`、`e2e/reset-db.js`、`e2e/fixtures/placeholder.png`
- [x] 4 個 spec（10 個測試），本機重複執行 3 次穩定
- [x] `.github/workflows/ci.yml`、`update-snapshots.yml`
- [x] `docs/agents/test-runner.md.example`、`.claude/rules/testing.md`
- [x] 更新 TESTING、DEVELOPMENT、README、ARCHITECTURE、CHANGELOG、CLAUDE.md
- [ ] 使用者：push、開 PR、加 `update-snapshots` 標籤建立基準圖、設定 branch protection、複製 test-runner 範本
