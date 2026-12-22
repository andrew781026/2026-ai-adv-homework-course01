# 開發規範

## 模組系統

- 後端與測試都用 **CommonJS**（`require` / `module.exports`）。唯一例外是 `vitest.config.js` 用 ESM `import`。
- 前端 JS 不經過打包，以 `<script>` 依序載入，靠全域變數溝通：`Vue` → `Auth` → `apiFetch` → `Notification` →（前台才有）`header-init.js` → `pages/<pageScript>.js`。不要在前端使用 `import` / `require`。
- 資料庫用 better-sqlite3 的**同步** API，路由 handler 不需要 `async`。

## 程式碼風格（ESLint）

採用 [Google JavaScript Style Guide](https://google.github.io/styleguide/jsguide.html)，設定在 `eslint.config.js`（ESLint 10 flat config）：

- `@eslint/js` 的 recommended 規則 + `eslint-config-google` 0.14.0。
- `eslint-config-google` 是為舊版 ESLint 寫的，設定檔會在載入時轉換：排版規則改用 `@stylistic/*`；`func-call-spacing`、`no-new-object`、`no-new-symbol` 對應到新名稱；`require-jsdoc`、`valid-jsdoc` 已從 ESLint 移除，不檢查 JSDoc。
- 專案調整：
  - `max-len` 維持 80，但不計長字串、template literal（SQL）、正規表達式與註解（含 `@openapi` YAML）。
  - `no-unused-vars` 忽略 `_` 開頭的參數（例如 `errorHandler` 的 `_next`）。
  - `new-cap` 允許 `express.Router()`。
- 依檔案設定環境：後端 / 測試 / e2e 為 Node + CommonJS；`tests/` 加 Vitest globals；`public/js/` 為瀏覽器 script，宣告 `Vue`、`Auth`、`apiFetch`、`Notification` 全域變數，並禁止 `import` / `require`。
- 定義全域變數給其他 script 用的檔案（`auth.js`、`api.js`、`notification.js`）開頭有 `/* exported ... */` 標註。
- API 欄位維持 snake_case（如 `image_url`）；`camelcase` 規則只檢查變數名稱，解構時請改名（`const {image_url: imageUrl} = req.body`）。

```bash
npm run lint        # 檢查
npm run lint:fix    # 自動修正排版
```

執行時會看到 `@stylistic` 對 `array-bracket-spacing`、`object-curly-spacing` 的棄用提示，那是 Google 設定沿用的舊規則名稱，不影響結果。

## 命名規則

| 對象 | 規則 | 範例 |
|------|------|------|
| 路由檔 | camelCase + `Routes.js` | `adminProductRoutes.js` |
| Middleware 檔 | camelCase + `Middleware.js` | `authMiddleware.js` |
| 前端頁面 script | kebab-case，與 `pageScript` 相同 | `public/js/pages/order-detail.js` |
| EJS 頁面 | kebab-case | `views/pages/order-detail.ejs` |
| 測試檔 | camelCase + `.test.js` | `adminOrders.test.js` |
| 資料表 / 欄位 | snake_case，表名複數 | `cart_items.product_id` |
| API 路徑 | 小寫複數名詞 | `/api/admin/products/:id` |
| Request body 欄位 | 大多 camelCase（`productId`、`recipientName`）；後台商品沿用欄位名 snake_case（`image_url`） | |
| Response 欄位 | 直接回資料庫欄位，snake_case | `order_no`、`total_amount` |
| 錯誤碼 | UPPER_SNAKE_CASE | `STOCK_INSUFFICIENT` |
| 使用者訊息 | 繁體中文 | `'商品不存在'` |

## 新增 API 的步驟

1. 在 `src/routes/` 新增或修改路由檔，用 `express.Router()`。
2. 需要認證時：整個 router 用 `router.use(authMiddleware)`，後台再加 `adminMiddleware`；單一端點則放在 handler 參數裡（如 `/profile`）。
3. 所有回應都用 `{ data, error, message }`。驗證失敗直接 `return res.status(4xx).json(...)`，不要丟例外給 `errorHandler`（它會把訊息換成通用文字）。
4. SQL 一律用 `?` 參數。只有欄位名稱這類無法參數化的部分可以內插，而且必須來自程式內部固定值（如 `cartRoutes.js` 的 `getOwnerCondition`），不能來自使用者輸入。
5. 會修改多張表時用 `db.transaction(() => { ... })()`。
6. 新的 router 要在 `app.js` 的「API Routes」區塊掛上，並放在 `pageRoutes` 與 404 handler 之前。
7. 為每個端點加上 `@openapi` JSDoc（見下方格式），並執行 `npm run openapi` 確認可以解析。
8. 在 `tests/` 加上測試（見 [TESTING.md](./TESTING.md)）。

## 新增 Middleware 的步驟

1. 在 `src/middleware/` 建立 `xxxMiddleware.js`，匯出 `function (req, res, next)`。
2. 拒絕請求時同樣回 `{ data: null, error, message }`。
3. 全域 middleware 掛在 `app.js` 的 `sessionMiddleware` 附近；只用於部分路由時在路由檔裡 `router.use`。
4. 會讀取 `req.user` 的 middleware 必須放在 `authMiddleware` 之後。

## 修改資料庫的步驟

1. 在 `src/database.js` 的 `initializeDatabase()` 裡修改 `CREATE TABLE IF NOT EXISTS`。
2. 主鍵用 `TEXT` + `uuidv4()`；金額、數量用 `INTEGER` 並加 `CHECK`；時間用 `TEXT DEFAULT (datetime('now'))`。
3. 沒有 migration：修改既有表後要刪除 `database.sqlite`、`database.sqlite-wal`、`database.sqlite-shm`，下次啟動會重建並重新 seed。
4. seed 函式要保持冪等（先檢查再插入），因為每次啟動和每次測試都會執行。

## 新增頁面的步驟

1. 建立 `views/pages/<name>.ejs`，最外層放 `<div id="app">`；伺服器端的值用 `data-*` 屬性傳給 Vue（例如 `data-product-id="<%= productId %>"`，必須用會跳脫的 `<%= %>`）。
2. 在 `pageRoutes.js` 用 `renderFront` 或 `renderAdmin` 註冊路由，並傳入 `title`、`pageScript`（後台另需 `currentPath` 給側邊欄高亮）。
3. 建立 `public/js/pages/<name>.js`，用 `const { createApp, ref, ... } = Vue;` 掛載到 `#app`。呼叫 API 用 `apiFetch`，需要登入時在 `setup()` 開頭 `if (!Auth.requireAuth()) return {};`。
4. 樣式用 Tailwind class 和 `input.css` `@theme` 裡的自訂色票（`rose-primary`、`sage`、`cream` 等）。

## 環境變數

| 變數 | 用途 | 必要性 | 預設值 |
|------|------|--------|--------|
| `JWT_SECRET` | JWT 簽章金鑰 | **必要**（缺少時 server 不啟動） | 無 |
| `PORT` | 監聽 port | 選填 | `3001` |
| `FRONTEND_URL` | CORS 允許的 origin | 選填 | `http://localhost:3001` |
| `ADMIN_EMAIL` | seed 管理員帳號 | 選填 | `admin@hexschool.com` |
| `ADMIN_PASSWORD` | seed 管理員密碼 | 選填 | `12345678` |
| `NODE_ENV` | 為 `test` 時 seed 管理員的 bcrypt cost 降為 1 | 選填 | 無 |
| `DB_PATH` | SQLite 檔案路徑（E2E 用 `e2e/.tmp/e2e.sqlite`） | 選填 | 專案根目錄的 `database.sqlite` |
| `BASE_URL` | 綠界 ReturnURL / OrderResultURL / ClientBackURL 的網址前綴 | 選填 | `http://localhost:3001` |
| `ECPAY_MERCHANT_ID` / `ECPAY_HASH_KEY` / `ECPAY_HASH_IV` | 綠界特店編號與金鑰 | 使用綠界付款時**必要**（缺少時付款 API 回 500 `ECPAY_NOT_CONFIGURED`） | `.env.example` 為公開測試帳號 3002607 |
| `ECPAY_ENV` | `production` 用正式環境 `payment.ecpay.com.tw`，其他值用 `payment-stage.ecpay.com.tw` | 選填 | 未設定時為測試環境 |

ECPay 金鑰只能放在伺服器端環境變數，不可出現在前端程式或 commit 中；正式環境不能使用公開測試帳號。

`ADMIN_EMAIL` / `ADMIN_PASSWORD` 只在該 email 不存在時才會建立帳號，修改後不會更新既有帳號。測試的 `getAdminToken()` 寫死預設帳密，改了這兩個變數測試會失敗。

## JSDoc / OpenAPI 格式

`swagger-config.js` 掃描 `./src/routes/*.js` 中的 `@openapi` 區塊。每個端點都寫在 handler 正上方：

```js
/**
 * @openapi
 * /api/cart/{itemId}:
 *   patch:
 *     summary: 修改購物車商品數量
 *     tags: [Cart]
 *     security:
 *       - bearerAuth: []
 *       - sessionId: []
 *     parameters:
 *       - in: path
 *         name: itemId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [quantity]
 *             properties:
 *               quantity:
 *                 type: integer
 *                 minimum: 1
 *     responses:
 *       200:
 *         description: 數量已更新
 *       404:
 *         description: 購物車項目不存在
 */
router.patch('/:itemId', dualAuth, (req, res) => { ... });
```

- 路徑寫完整路徑（含 `/api/...` 前綴），路徑參數用 `{param}`。
- `security` 使用 `bearerAuth`（JWT）或 `sessionId`（`X-Session-Id`），定義在 `swagger-config.js`。
- `tags` 沿用既有分類：`Auth`、`Products`、`Cart`、`Orders`、`Admin Products`、`Admin Orders`。
- 成功回應的 schema 要描述 `data` / `error` / `message` 三個欄位。
- 修改端點的參數或回應時，同步更新這段註解。
- 使用 Claude Code 時，編輯 `src/routes/*.js` 後 `auto-api-docs.sh` hook 會自動執行 `generate-openapi.js`；YAML 縮排錯誤會讓 hook 回報失敗。`openapi.json` 是產生檔，不要 commit。

## Git Commit

格式為 `type: 描述`，描述用繁體中文、不加句號，例如 `feat: 新增商品搜尋 API`。

| type | 用途 |
|------|------|
| `feat` | 新功能 |
| `fix` | 修正 bug |
| `docs` | 只改文件 |
| `style` | 不影響邏輯的格式調整 |
| `refactor` | 重構，不改變行為 |
| `test` | 新增或修改測試 |
| `chore` | 建置設定、依賴、雜項 |

- 不加 `Co-Authored-By` 或 AI 生成標註。
- 不要 commit：`.env`、`database.sqlite*`、`node_modules/`、`public/css/output.css`、`openapi.json`、`.claude/*.local.json`。
- commit 前先執行 `npm test`。

完整規則在 `.claude/rules/git-commit.md`。

## CI 與審核流程

`.github/workflows/ci.yml` 在 PR（目標 main）與 push 到 main 時執行：

| Job | 內容 |
|---|---|
| `lint` | Node 24，`npm ci` → `npm run lint` |
| `unit` | Node 24，`npm ci` → `npm test`（Vitest） |
| `e2e` | 在 `mcr.microsoft.com/playwright:v1.66.1-noble` 容器中跑 Playwright；上傳報告、錄影、截圖、diff、trace（artifact 保留 14 天）；在 PR 留一則會自動更新的結果留言，並寫入 job summary |

審核 PR 時：

1. 看 PR 上的 **Playwright E2E** 留言：通過 / 失敗 / 不穩定數量、失敗測試、視覺差異清單。
2. 從留言的連結下載 artifact，解壓後執行 `npx playwright show-report playwright-report`，可看每個測試的錄影與步驟截圖；視覺差異會並排顯示 Expected / Actual / Diff。
3. 畫面改動是預期中的：在 PR 加上 `update-snapshots` 標籤，`update-snapshots.yml` 會在同一個 Linux 映像重新產生基準圖並 commit 回分支，完成後自動移除標籤並留言。GITHUB_TOKEN 推送的 commit 不會觸發 CI，要到 CI 執行頁按 **Re-run all jobs**。
4. 合併後，也可以從 Actions → **Update Playwright snapshots** 手動對任一分支執行（不可對 main）。

要讓 E2E 真正擋住合併：GitHub → Settings → Branches → main 的 branch protection rule，勾選 **Require status checks to pass before merging**，加入 `lint`、`unit` 和 `e2e`。

第一次建立這套流程時還沒有基準圖，`e2e` 會失敗並在 artifact 附上 actual 圖；在 PR 加上 `update-snapshots` 標籤建立基準圖後重跑即可。

## Claude Code 工具

| 類型 | 名稱 | 用途 |
|------|------|------|
| Agent | `code-reviewer` | 對照 `.claude/rules/` 審查變更，只回報 |
| Agent | `security-auditor` | SQL injection、XSS、授權、機密外洩審計，只回報 |
| Agent | `test-runner` | 執行 Vitest 並分析失敗原因，只回報 |
| Agent | `debugger` | 重現問題並做最小修復 |
| Hook | `protect-files.sh` | 阻止編輯 `.env`、lock 檔、`*.sqlite*`、`output.css` |
| Hook | `auto-api-docs.sh` | 編輯路由後重新產生 `openapi.json` |
| Hook | `compact-reminder.sh` | context 壓縮後重新注入關鍵規則 |
| Hook | Notification / Stop | macOS 通知與完成音效 |

建議流程：功能開發完成 → `test-runner` 驗證 → `code-reviewer`（動到認證、輸入或輸出時加 `security-auditor`）→ commit。

## 計畫歸檔流程

1. 計畫檔案命名格式：`YYYY-MM-DD-<feature-name>.md`，放在 `docs/plans/`
2. 計畫文件結構：User Story → Spec → Tasks
3. 功能完成後：移至 `docs/plans/archive/`
4. 更新 `docs/FEATURES.md` 和 `docs/CHANGELOG.md`
