# 架構

## 目錄結構

```
.
├── server.js                  # 入口：檢查 JWT_SECRET 後 listen（PORT，預設 3001）
├── app.js                     # 建立並匯出 Express app（測試直接 require 這個檔案）
├── swagger-config.js          # swagger-jsdoc 設定（securitySchemes: bearerAuth、sessionId）
├── generate-openapi.js        # 產生 openapi.json
├── vitest.config.js           # 測試設定（序列執行）
├── CLAUDE.md                  # Claude Code 專案指引
├── database.sqlite            # 執行時產生，已 gitignore
├── openapi.json               # npm run openapi 或 hook 產生（未 gitignore，不要 commit）
├── .claude/
│   ├── settings.json          # sandbox、權限、hooks 設定
│   ├── rules/                 # 依路徑套用的開發規則
│   ├── hooks/                 # protect-files.sh、auto-api-docs.sh、compact-reminder.sh
│   ├── agents/                # code-reviewer、security-auditor、test-runner、debugger
│   └── skills/                # init-project-docs
├── docs/                      # 專案文件與 plans/
├── src/
│   ├── database.js            # 開啟 SQLite、建表、seed，匯出 db 實例
│   ├── middleware/
│   │   ├── authMiddleware.js  # 驗證 JWT，設定 req.user
│   │   ├── adminMiddleware.js # 要求 req.user.role === 'admin'
│   │   ├── sessionMiddleware.js # 讀 X-Session-Id header 存到 req.sessionId
│   │   └── errorHandler.js    # 全域錯誤處理，避免洩漏內部訊息
│   ├── services/
│   │   ├── ecpay.js           # 綠界 AIO：CheckMacValue、建單欄位、QueryTradeInfo
│   │   └── ecpayPayment.js    # 綠界交易建立、查詢同步、狀態更新與節流
│   └── routes/
│       ├── authRoutes.js      # /api/auth：註冊、登入、個人資料
│       ├── productRoutes.js   # /api/products：公開商品列表與詳情
│       ├── cartRoutes.js      # /api/cart：購物車（雙模式認證）
│       ├── orderRoutes.js     # /api/orders：建立訂單、查詢、模擬付款、綠界付款與查詢
│       ├── ecpayRoutes.js     # /ecpay：綠界 OrderResultURL / ReturnURL
│       ├── adminProductRoutes.js # /api/admin/products：商品 CRUD
│       ├── adminOrderRoutes.js   # /api/admin/orders：訂單列表與詳情
│       └── pageRoutes.js      # EJS 頁面路由
├── views/
│   ├── layouts/front.ejs      # 前台 layout（header、footer、共用 script）
│   ├── layouts/admin.ejs      # 後台 layout（側邊欄，內嵌 Auth.requireAdmin()）
│   ├── pages/*.ejs            # 各頁面內容（Vue 掛載點 #app）
│   └── partials/*.ejs         # head、header、footer、notification、admin-header、admin-sidebar
├── public/
│   ├── css/input.css          # Tailwind 原始檔（@theme 自訂色票）
│   ├── css/output.css         # 建置產物，已 gitignore
│   ├── stylesheets/style.css  # Express generator 殘留，未被引用
│   └── js/
│       ├── auth.js            # 全域 Auth：token / user / session ID（localStorage）
│       ├── api.js             # 全域 apiFetch()
│       ├── notification.js    # 全域 Notification.show()
│       ├── header-init.js     # 前台 header 登入狀態與購物車徽章
│       └── pages/*.js         # 每頁一個 Vue app
├── tests/                     # Vitest + supertest
├── e2e/                       # Playwright E2E（spec、fixtures、視覺基準圖 __screenshots__/、docker.sh）
├── playwright.config.js       # E2E 設定（錄影、截圖、webServer port 3100、DB_PATH）
└── .github/workflows/         # ci.yml（Vitest + E2E + PR 留言）、update-snapshots.yml
```

## 啟動流程

1. `server.js` require `app.js`。
2. `app.js` 執行 `dotenv.config()`，接著 require `src/database.js`：開啟 `database.sqlite`、啟用 WAL 與 `foreign_keys`、`CREATE TABLE IF NOT EXISTS`、seed 管理員（不存在時）和商品（`products` 表為空時）。
3. 依序掛上：EJS view engine → `express.static('public')` → `cors`（origin 為 `FRONTEND_URL`）→ `express.json()` / `urlencoded` → `sessionMiddleware` → API 路由 → 頁面路由 → 404 → `errorHandler`。
4. `server.js` 只在直接執行時（`require.main === module`）檢查 `JWT_SECRET` 並 listen；被測試 require 時不會 listen。

404 處理：路徑以 `/api` 開頭回 JSON `{ data: null, error: 'NOT_FOUND', message: '找不到該路徑' }`，其他回 `pages/404` 頁面。

## API 路由總覽

| 前綴 | 檔案 | 認證 | 說明 |
|------|------|------|------|
| `/api/auth` | authRoutes.js | `/profile` 需 JWT，其餘公開 | 註冊、登入、個人資料 |
| `/api/products` | productRoutes.js | 公開 | 商品列表（分頁）、商品詳情 |
| `/api/cart` | cartRoutes.js | JWT 或 `X-Session-Id`（`dualAuth`） | 購物車 CRUD |
| `/api/orders` | orderRoutes.js | JWT（`router.use`） | 建立訂單、我的訂單、模擬付款 |
| `/api/admin/products` | adminProductRoutes.js | JWT + admin（`router.use`） | 商品 CRUD |
| `/api/admin/orders` | adminOrderRoutes.js | JWT + admin（`router.use`） | 全部訂單列表、詳情 |
| `/ecpay` | ecpayRoutes.js | 無（綠界呼叫；結果只信任主動查詢） | OrderResultURL 導回、ReturnURL 通知 |
| `/` | pageRoutes.js | 無（頁面權限由前端 JS 檢查） | EJS 頁面 |

## 統一回應格式

所有 API 都回傳三個欄位：

```json
// 成功
{ "data": { "id": "..." }, "error": null, "message": "成功" }

// 失敗
{ "data": null, "error": "VALIDATION_ERROR", "message": "quantity 必須為正整數" }
```

- `error` 是大寫錯誤碼：`VALIDATION_ERROR`、`UNAUTHORIZED`、`FORBIDDEN`、`NOT_FOUND`、`CONFLICT`、`STOCK_INSUFFICIENT`、`CART_EMPTY`、`INVALID_STATUS`、`INTERNAL_ERROR`。
- `message` 是給使用者看的中文訊息。
- 列表型回應會把陣列包在物件裡：`data: { products: [...], pagination: { total, page, limit, totalPages } }`。
- 未被路由處理的例外交給 `errorHandler`：500 一律回「伺服器內部錯誤」；其他狀態碼只有在 `err.isOperational === true` 時才回 `err.message`，否則用預設的安全訊息。`error` 欄位固定是 `INTERNAL_ERROR`。

## 認證與授權

### JWT

- 註冊與登入成功時用 `jwt.sign({ userId, email, role }, JWT_SECRET, { expiresIn: '7d' })` 簽發，演算法 HS256。
- 用戶端用 `Authorization: Bearer <token>` 傳送。
- 沒有 refresh token，也沒有登出 API；登出只是前端清掉 localStorage。

### authMiddleware

1. 沒有 `Bearer` header → 401「請先登入」。
2. `jwt.verify`（限定 HS256）失敗或過期 → 401「Token 無效或已過期」。
3. 查 `users` 表確認使用者仍存在，否則 401「使用者不存在，請重新登入」。
4. 設定 `req.user = { userId, email, role }`。注意 `role` 來自 token，不是即時查資料庫。

### adminMiddleware

必須接在 `authMiddleware` 之後；`req.user.role !== 'admin'` 時回 403 `FORBIDDEN`「權限不足」。

### sessionMiddleware 與雙模式認證

`sessionMiddleware` 全域執行，只把 `X-Session-Id` header 存到 `req.sessionId`，不做驗證。購物車路由的 `dualAuth` 決定擁有者：

1. 有 `Bearer` header：驗證 JWT 並確認使用者存在 → 用 `user_id` 當擁有者。驗證失敗直接 401，**不會**退回 session。
2. 沒有 `Bearer` header 但有 `X-Session-Id` → 用 `session_id` 當擁有者。
3. 兩者都沒有 → 401。

前端 `Auth.getAuthHeaders()` 每次請求都同時送 JWT（若有）和 session ID（第一次用 `crypto.randomUUID()` 產生，存在 localStorage）。登入後購物車改用 `user_id`，訪客時加入的商品**不會**合併過去。

### 前端頁面權限

伺服器對所有頁面路由都直接渲染。權限檢查在瀏覽器：`Auth.requireAuth()`（checkout、orders、order-detail）導到 `/login?redirect=...`；後台 layout 內嵌 `Auth.requireAdmin()`。真正的資料保護靠 API 的 middleware。`apiFetch` 收到 401 時會清掉 token 並導到 `/login`。

## 資料庫 Schema

所有主鍵都是 `uuidv4()` 產生的 TEXT。時間欄位是 SQLite `datetime('now')` 產生的 UTC 字串（`YYYY-MM-DD HH:MM:SS`）。金額是整數（新台幣元）。

### users

| 欄位 | 型別 | 約束 |
|------|------|------|
| id | TEXT | PRIMARY KEY |
| email | TEXT | UNIQUE NOT NULL |
| password_hash | TEXT | NOT NULL（bcrypt） |
| name | TEXT | NOT NULL |
| role | TEXT | NOT NULL DEFAULT 'user'，CHECK IN ('user','admin') |
| created_at | TEXT | NOT NULL DEFAULT datetime('now') |

### products

| 欄位 | 型別 | 約束 |
|------|------|------|
| id | TEXT | PRIMARY KEY |
| name | TEXT | NOT NULL |
| description | TEXT | |
| price | INTEGER | NOT NULL，CHECK > 0 |
| stock | INTEGER | NOT NULL DEFAULT 0，CHECK >= 0 |
| image_url | TEXT | |
| created_at / updated_at | TEXT | NOT NULL DEFAULT datetime('now') |

### cart_items

| 欄位 | 型別 | 約束 |
|------|------|------|
| id | TEXT | PRIMARY KEY |
| session_id | TEXT | 訪客購物車使用 |
| user_id | TEXT | FK → users(id)，會員購物車使用 |
| product_id | TEXT | NOT NULL，FK → products(id) |
| quantity | INTEGER | NOT NULL DEFAULT 1，CHECK > 0 |

每一列只會填 `session_id` 或 `user_id` 其中一個。沒有 (owner, product_id) 的 UNIQUE 約束，重複加入的累加邏輯在程式裡。

### orders

| 欄位 | 型別 | 約束 |
|------|------|------|
| id | TEXT | PRIMARY KEY |
| order_no | TEXT | UNIQUE NOT NULL，格式 `ORD-YYYYMMDD-XXXXX` |
| user_id | TEXT | NOT NULL，FK → users(id) |
| recipient_name / recipient_email / recipient_address | TEXT | NOT NULL |
| total_amount | INTEGER | NOT NULL |
| status | TEXT | NOT NULL DEFAULT 'pending'，CHECK IN ('pending','paid','failed') |
| created_at | TEXT | NOT NULL DEFAULT datetime('now') |

### order_items

| 欄位 | 型別 | 約束 |
|------|------|------|
| id | TEXT | PRIMARY KEY |
| order_id | TEXT | NOT NULL，FK → orders(id) |
| product_id | TEXT | NOT NULL（**沒有** FK，商品刪除後仍保留） |
| product_name / product_price | TEXT / INTEGER | NOT NULL，下單當下的快照 |
| quantity | INTEGER | NOT NULL |

### ecpay_transactions

每次「前往綠界付款」建立一筆，一張訂單可以有多筆（付款失敗後重付）。

| 欄位 | 型別 | 約束 |
|------|------|------|
| id | TEXT | PRIMARY KEY |
| order_id | TEXT | NOT NULL，FK → orders(id)，有索引 |
| merchant_trade_no | TEXT | UNIQUE NOT NULL，送給綠界的 MerchantTradeNo（`FL` 開頭、≤20 英數） |
| status | TEXT | NOT NULL DEFAULT 'pending'，CHECK IN ('pending','paid','failed') |
| trade_no | TEXT | 綠界交易編號 |
| trade_status | TEXT | 最近一次查詢的 TradeStatus（`0` / `1` / `10200095`） |
| payment_type | TEXT | 例如 `Credit_CreditCard`、`ATM_LAND`、`CVS_CVS` |
| trade_amt | INTEGER | 綠界回報的金額 |
| payment_date | TEXT | 綠界回報的付款時間（UTC+8） |
| last_queried_at | TEXT | 最近一次查詢時間（ISO 8601），用於 30 秒節流 |
| created_at / updated_at | TEXT | NOT NULL DEFAULT datetime('now') |

### Schema 變更

沒有 migration 機制。建表用 `CREATE TABLE IF NOT EXISTS`，所以修改既有資料表的欄位後，必須刪除 `database.sqlite`（以及 `-wal`、`-shm`）讓它重建。

## 資料流範例：下單

```
checkout.js ──POST /api/orders──▶ authMiddleware ──▶ orderRoutes
                                                     │ 1. 驗證收件資料
                                                     │ 2. 讀 user 的 cart_items JOIN products
                                                     │ 3. 檢查庫存
                                                     │ 4. db.transaction:
                                                     │    insert orders → insert order_items
                                                     │    → 扣 products.stock → 清空 cart_items
                                                     ▼
                                     201 { id, order_no, total_amount, status, items }
checkout.js ──▶ 導向 /orders/:id ──▶ order-detail.js ──PATCH /api/orders/:id/pay──▶ paid / failed
```

## 金流與第三方整合

### 綠界 ECPay 全方位金流（AIO）

專案只在本機執行，綠界的 ReturnURL（Server Notify）無法送達，所以**付款結果一律由伺服器主動呼叫 `QueryTradeInfo/V5` 確認**。只有在查詢回應的 CheckMacValue 驗證通過、且 `TradeAmt` 等於訂單 `total_amount` 時才把訂單改為 `paid`。綠界 POST 回來的資料只用來取得 `MerchantTradeNo`。

```
order-detail.js ──POST /api/orders/:id/ecpay/checkout──▶ 建立 ecpay_transactions，回傳 { action, fields }
      │
      └─ 動態建立 <form> POST ──▶ 綠界 AioCheckOut/V5（ChoosePayment=ALL）
                                         │
         信用卡等即時付款 ◀──────────────┤ 瀏覽器 POST /ecpay/result（OrderResultURL）
         │  ecpayRoutes ─▶ QueryTradeInfo ─▶ 更新 ─▶ 302 /orders/:id?payment=success|pending|failed
         │
         ATM / 超商取號 ◀────────────────┘ 「返回商店」GET /orders/:id（ClientBackURL）

order-detail.js「重新查詢付款狀態」──POST /api/orders/:id/ecpay/query──▶ QueryTradeInfo ─▶ 更新
```

- **CheckMacValue**：`src/services/ecpay.js`，依綠界 AIO 規則（參數依 key 不分大小寫排序 → 前後加 HashKey / HashIV → ECPay 專用 URL encode → SHA256 → 大寫），驗證使用 `crypto.timingSafeEqual`。
- **建單欄位**：`MerchantTradeDate` 為 UTC+8；`ItemName` 以 `#` 分隔並截到 200 字元；`CustomField1` 存訂單 ID；`ReturnURL=/ecpay/notify`、`OrderResultURL=/ecpay/result`、`ClientBackURL=/orders/:id`，都以 `BASE_URL` 為前綴。
- **狀態對照**：`TradeStatus=1` 且金額相符 → 交易與訂單 `paid`；`0` → 維持 `pending`；`10200095` 或金額不符 → 交易 `failed`、訂單維持 `pending`，可以再付一次（產生新的 MerchantTradeNo）。
- **查詢範圍**：依建立順序查詢該訂單**所有** `pending` 交易，避免較早取號、後來才繳費的交易被漏掉；訂單一變成 `paid` 就停止。查詢回應的 `MerchantTradeNo` / `MerchantID` 必須與請求相符。
- **節流**：查詢前先以 `UPDATE ... WHERE last_queried_at < 30 秒前` 原子地搶下查詢時段，所以同時到達的請求只有一個會呼叫綠界，查詢失敗也算一次。綠界回 HTTP 403 後，全站暫停查詢 30 分鐘（記在記憶體，重啟 server 會清除），期間 API 回 429 `ECPAY_RATE_LIMITED`。綠界建議信用卡付款後約 10 分鐘再查（銀行尚未回覆時為 `0`）。
- **ATM / 超商代碼 / 條碼**：不支援 OrderResultURL，取號後訂單維持 `pending`，消費者繳費後要按「重新查詢付款狀態」才會更新。
- **ReturnURL**：`POST /ecpay/notify` 會驗證 CheckMacValue、再以查詢 API 確認，並回應純文字 `1|OK`。本機收不到，接上 ngrok 等 tunnel 後即可使用。
- **環境**：只有 `ECPAY_ENV=production` 會使用正式環境 `payment.ecpay.com.tw`，其他值（含未設定）都使用 `payment-stage.ecpay.com.tw`。

### 模擬付款

`PATCH /api/orders/:id/pay` 加 `{ action: 'success' | 'fail' }` 仍保留給開發與測試，訂單頁以「模擬付款（開發用）」按鈕呼叫。注意它沒有任何付款檢查：登入的使用者可以直接把自己的訂單標為 `paid`；若先用它把訂單改成 `failed`，之後綠界交易即使付款成功也不會再被查詢。上線前應移除或限制在測試環境。
