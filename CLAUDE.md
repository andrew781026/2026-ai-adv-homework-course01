# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 專案概述
花卉電商 Demo（backend-project）— Express 4 + SQLite（better-sqlite3）REST API，同一個服務以 EJS 渲染前台與後台頁面，前端互動用 Vue 3（CDN，無打包），樣式用 Tailwind v4，測試用 Vitest + supertest。

## 常用指令
```bash
cp .env.example .env                       # 必須設定 JWT_SECRET，否則 server 不啟動、測試失敗
npm start                                  # 建置 CSS 後啟動 http://localhost:3001
npm run dev:server                         # 只啟動 server
npm run dev:css                            # Tailwind watch
npm test                                   # 全部測試
npx vitest run tests/cart.test.js          # 單一測試檔
npx vitest run -t "guest mode"             # 依名稱執行
npm run openapi                            # 從 @openapi 註解產生 openapi.json
npm run test:e2e                           # Playwright E2E（本機，忽略視覺比對；自動啟動 port 3100 與獨立資料庫）
npx playwright test -g "<名稱>" --ignore-snapshots  # 單一 E2E 測試
npm run test:e2e:report                    # 開啟 E2E 報告（錄影、截圖、diff）
```
```bash
npm run lint                               # ESLint（Google JavaScript Style）
npm run lint:fix                           # 自動修正排版
```
程式碼風格採 Google JavaScript Style（`eslint.config.js`）：單引號、分號、2 格縮排、`{a}` 大括號內不留空格、多行尾逗號、每行 80 字元（長字串、SQL template literal、註解不計）。改完程式先跑 `npm run lint`，CI 的 `lint` job 會檢查。

## 關鍵規則
- 所有 API 回應都是 `{ data, error, message }`：成功時 `error: null`；失敗時 `data: null`、`error` 為大寫錯誤碼、`message` 為繁體中文。
- 路由裡直接用同步的 `db.prepare(...)`（沒有 model 層；只有綠界金流抽到 `src/services/`），SQL 一律用 `?` 參數；多表寫入用 `db.transaction`。
- 購物車是雙模式認證：有 Bearer token 就用 `user_id`（token 無效直接 401），否則用 `X-Session-Id` 的 `session_id`。建立訂單只讀會員購物車。
- 沒有 migration：schema 寫在 `src/database.js` 的 `CREATE TABLE IF NOT EXISTS`，改既有表後要刪除 `database.sqlite*`。測試和開發共用這個資料庫。
- 綠界付款結果只信任伺服器主動呼叫 `QueryTradeInfo/V5` 的回應（驗證 CheckMacValue + 金額相符），不信任瀏覽器或通知 POST 的內容；本機收不到 ReturnURL。實作在 `src/services/ecpay.js`、`ecpayPayment.js`。
- E2E 在 `e2e/`，用 `e2e/fixtures.js` 的 `test`；視覺基準圖（`e2e/__screenshots__/`）只由 CI 的 Linux 映像產生，PR 加 `update-snapshots` 標籤即可更新，不要 commit macOS 產生的圖。CI 設定在 `.github/workflows/`。
- 功能開發使用 docs/plans/ 記錄計畫；完成後移至 docs/plans/archive/

## 詳細文件
- ./docs/README.md — 項目介紹與快速開始
- ./docs/ARCHITECTURE.md — 架構、目錄結構、資料流
- ./docs/DEVELOPMENT.md — 開發規範、命名規則
- ./docs/FEATURES.md — 功能列表與完成狀態
- ./docs/TESTING.md — 測試規範與指南
- ./docs/CHANGELOG.md — 更新日誌

## AI 輔助設定（`.claude/`）
- `rules/`：`api-design.md`、`database.md`、`testing.md` 依路徑自動套用；`git-commit.md`、`security.md` 全域套用。
- `agents/`：`code-reviewer`、`security-auditor`（只回報）、`test-runner`（只回報）、`debugger`（最小修復）。
- `hooks/`：編輯 `.env`、lock 檔、`*.sqlite*`、`public/css/output.css` 會被擋下；編輯 `src/routes/*.js` 後自動重新產生 `openapi.json`，失敗時要修正 `@openapi` 註解；context 壓縮後會重新注入關鍵規則。
- `skills/init-project-docs/`：產生這套文件與設定的 skill。

## 必要遵守項目
- Commit 格式 `type: 描述`（feat / fix / docs / style / refactor / test / chore），不加 Co-Authored-By；詳見 `.claude/rules/git-commit.md`。
- 新增或修改端點時同步更新該 handler 上方的 `@openapi` JSDoc，並補上 `tests/` 的測試。
- 新的 API router 要在 `app.js` 中掛在 `pageRoutes` 與 404 handler 之前；後台路由用 `router.use(authMiddleware, adminMiddleware)`。
- 前端 JS 不經打包，靠全域 `Vue`、`Auth`、`apiFetch`、`Notification`；不要在 `public/js` 使用 `import` / `require`。
- 頁面權限只在前端檢查，資料保護一定要靠 API middleware。
- 使用者看得到的文字（API `message`、頁面）使用繁體中文。
- 完成功能後更新 `docs/FEATURES.md` 和 `docs/CHANGELOG.md`。
