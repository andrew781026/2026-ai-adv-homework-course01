# 更新日誌

格式參考 [Keep a Changelog](https://keepachangelog.com/zh-TW/1.1.0/)。

## [Unreleased]

### Added
- ESLint 10 + Google JavaScript Style（`eslint.config.js`、`npm run lint` / `lint:fix`、CI `lint` job），並將既有程式碼修正為 0 錯誤
- Playwright E2E（`e2e/`）：權限導向、前台購物、綠界付款導轉、後台管理；每個測試錄影與截圖，重要畫面做視覺回歸比對
- GitHub Actions：`ci.yml`（Vitest + E2E、上傳報告 artifact、PR 結果留言）、`update-snapshots.yml`（PR 標籤或手動更新視覺基準圖）
- `DB_PATH` 環境變數：E2E 使用獨立資料庫 `e2e/.tmp/e2e.sqlite`
- `docs/agents/test-runner.md.example`：支援 E2E 的新版 test-runner agent 範本
- 綠界 ECPay 全方位金流（AIO）付款：`POST /api/orders/:id/ecpay/checkout`、`POST /api/orders/:id/ecpay/query`、`POST /ecpay/result`（OrderResultURL）、`POST /ecpay/notify`（ReturnURL）
- 本機無法接收 Server Notify，付款結果改由 `QueryTradeInfo/V5` 主動查詢並驗證 CheckMacValue、回應對象與金額；查詢涵蓋訂單所有待付款交易，並有原子節流與 403 冷卻
- `ecpay_transactions` 資料表（新表，不需重建既有資料庫）
- 訂單詳情頁「前往綠界付款」、「重新查詢付款狀態」按鈕；原本的模擬付款按鈕改標為開發用
- `tests/ecpay.test.js`
- 建立 AI 輔助開發文件：`CLAUDE.md`、`docs/`（README、ARCHITECTURE、DEVELOPMENT、FEATURES、TESTING、CHANGELOG、plans/）
- `.claude/settings.json`：sandbox、權限與 hooks 設定
- `.claude/rules/`：api-design、database、testing、git-commit、security
- `.claude/hooks/`：敏感檔案保護、自動產生 openapi.json、compact 規則提醒、macOS 通知
- `.claude/agents/`：code-reviewer、security-auditor、test-runner、debugger
- `.claude/skills/init-project-docs/`：初始化文件與設定的 skill

## [1.0.0] - 初始版本

### Added
- 會員註冊、登入、個人資料（JWT）
- 商品列表與詳情（分頁）
- 購物車：訪客（`X-Session-Id`）與會員雙模式
- 從購物車建立訂單，transaction 內扣庫存
- 模擬付款（success / fail）
- 後台商品 CRUD、後台訂單列表與詳情
- EJS + Vue 3 前台與後台頁面、Tailwind v4 樣式
- OpenAPI 文件產生、Vitest 測試
