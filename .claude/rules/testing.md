---
paths:
  - "tests/**"
  - "vitest.config.js"
---

# 測試規則

- 框架是 Vitest（`globals: true`，不用 import `describe` / `it` / `expect`）+ supertest，測試檔用 CommonJS `require`。
- 從 `./setup` 取得 `app`、`request`、`getAdminToken()`、`registerUser()`；直接對 `app` 發請求，不要啟動 server。
- 測試檔命名 `<feature>.test.js`（camelCase），新檔案要加進 `vitest.config.js` 的 `sequence.files`。
- 測試檔序列執行（`fileParallelism: false`），共用專案根目錄的 `database.sqlite`。每個 describe 在 `beforeAll` 自行建立使用者與資料，不依賴其他測試檔的狀態。
- 需要一般使用者時呼叫 `registerUser()`（每次產生唯一 email）；需要 admin 時用 `getAdminToken()`（預設帳密 `admin@hexschool.com` / `12345678`）。
- 訪客購物車用 `.set('X-Session-Id', 'test-session-' + Date.now())`；會員用 `.set('Authorization', \`Bearer ${token}\`)`。
- 每個成功案例都驗證狀態碼與 `data` / `error: null` / `message`；失敗案例驗證狀態碼，必要時驗證 `error` 錯誤碼。
- 每個需要認證的端點至少涵蓋：未帶 token（401），後台端點再加一般使用者（403）。
- 不要假設資料庫是乾淨的：用 `toBeGreaterThan` 而非固定筆數，並用自己建立的資料 ID 做斷言。
- 下單會扣 seed 商品庫存；測試需要大量庫存時，先用 admin API 建立專用商品。
- 執行：`npm test`、`npx vitest run tests/<file>.test.js`、`npx vitest run -t "<名稱>"`。
