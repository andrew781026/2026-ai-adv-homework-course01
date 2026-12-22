---
paths:
  - "tests/**"
  - "vitest.config.js"
  - "e2e/**"
  - "playwright.config.js"
---

# 測試規則

- 框架是 Vitest（`globals: true`，不用 import `describe` / `it` / `expect`）+ supertest，測試檔用 CommonJS `require`。
- 從 `./setup` 取得 `app`、`request`、`getAdminToken()`、`registerUser()`；直接對 `app` 發請求，不要啟動 server。
- 測試檔命名 `<feature>.test.js`（camelCase），放在 `tests/`（`vitest.config.js` 只收 `tests/**/*.test.js`），並加進 `sequence.files`。
- 測試檔序列執行（`fileParallelism: false`），共用專案根目錄的 `database.sqlite`。每個 describe 在 `beforeAll` 自行建立使用者與資料，不依賴其他測試檔的狀態。
- 需要一般使用者時呼叫 `registerUser()`（每次產生唯一 email）；需要 admin 時用 `getAdminToken()`（預設帳密 `admin@hexschool.com` / `12345678`）。
- 訪客購物車用 `.set('X-Session-Id', 'test-session-' + Date.now())`；會員用 `.set('Authorization', \`Bearer ${token}\`)`。
- 每個成功案例都驗證狀態碼與 `data` / `error: null` / `message`；失敗案例驗證狀態碼，必要時驗證 `error` 錯誤碼。
- 每個需要認證的端點至少涵蓋：未帶 token（401），後台端點再加一般使用者（403）。
- 不要假設資料庫是乾淨的：用 `toBeGreaterThan` 而非固定筆數，並用自己建立的資料 ID 做斷言。
- 下單會扣 seed 商品庫存；測試需要大量庫存時，先用 admin API 建立專用商品。
- 執行：`npm test`、`npx vitest run tests/<file>.test.js`、`npx vitest run -t "<名稱>"`。

## Playwright E2E（`e2e/`）

- 檔名 `NN-<feature>.spec.js`，數字決定執行順序（`workers: 1`，共用 `e2e/.tmp/e2e.sqlite`）。
- 一律從 `./fixtures` 取得 `test` / `expect`，不要直接用 `@playwright/test` 的 `test`：fixture 會替換外部圖片、每次 `page.goto` 都等 Vue 掛載，並在結束時移除 route。
- 選擇器優先用 `getByRole`、`getByText`、`getByPlaceholder`；頁面的 `<label>` 沒有 `for`，表單欄位用 placeholder 或 `label:has-text(...) + input`。
- 用 `page.waitForURL` 等導頁後，若頁面會再導頁或渲染，先呼叫 `waitForVue(page)` 再操作；非同步載入後才渲染的表單，填完要用 `toHaveValue` 確認。
- 關鍵步驟用 `snap(page, testInfo, name)` 附加截圖；重要畫面用 `expectPage(page, 'name.png')` 做視覺比對。
- 視覺比對前要讓畫面可重現：訂單編號、日期、MerchantTradeNo、toast 已由 `dynamicMasks()` 遮罩，其他會變動的區塊用 `{ mask: [...] }`。
- 不連外部服務：綠界用 `page.route` 攔截；Vue（unpkg）、Google Fonts、Unsplash 由 `installOfflineRoutes` 換成本地資源。頁面新增外部資源時要一併加入攔截；自己建立的 context 也要呼叫 `installOfflineRoutes`。
- 視覺基準圖只由 CI（Linux Playwright 映像）產生：PR 加 `update-snapshots` 標籤或執行 Update Playwright snapshots workflow；不要 commit 在 macOS 產生的 `e2e/__screenshots__/`。
- 執行：`npm run test:e2e`（本機，忽略視覺比對）、`npm run test:e2e:docker`（含視覺比對）、`npm run test:e2e:report`。
