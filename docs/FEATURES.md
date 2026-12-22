# 功能清單

狀態：✅ 已完成　🚧 部分完成　⬜ 未開始

| 功能 | 狀態 | 備註 |
|------|------|------|
| 會員註冊 / 登入 / 個人資料 | ✅ | JWT 7 天，無 refresh / 登出 API |
| 商品列表與詳情 | ✅ | 分頁，無搜尋、分類 |
| 購物車（訪客 + 會員） | ✅ | 登入後不會合併訪客購物車 |
| 建立訂單 | ✅ | transaction 內扣庫存、清空購物車 |
| 模擬付款 | ✅ | 付款失敗不會回補庫存 |
| ECPay 金流（AIO） | ✅ | 本機無法接收 Server Notify，付款結果由主動查詢確認 |
| 後台商品管理 | ✅ | CRUD |
| 後台訂單管理 | 🚧 | 只有列表和詳情，不能修改狀態 |

---

## 認證（`/api/auth`）

| 方法 | 路徑 | 認證 | 成功 |
|------|------|------|------|
| POST | `/register` | 公開 | 201 |
| POST | `/login` | 公開 | 200 |
| GET | `/profile` | JWT | 200 |

**註冊**：body 必填 `email`、`password`、`name`。email 需符合 `^[^\s@]+@[^\s@]+\.[^\s@]+$`，密碼至少 6 字元。email 重複回 409 `CONFLICT`。新使用者 role 固定為 `user`（沒有 API 能建立 admin，admin 只能來自 seed）。密碼用 bcrypt（cost 10）雜湊。成功時回 `{ user: { id, email, name, role }, token }`，也就是註冊後直接登入。

**登入**：body 必填 `email`、`password`。帳號不存在和密碼錯誤都回 401「Email 或密碼錯誤」，不區分。成功回傳格式同註冊。

**個人資料**：回傳 `{ id, email, name, role, created_at }`。

| 錯誤碼 | 情境 |
|--------|------|
| 400 `VALIDATION_ERROR` | 缺欄位、email 格式錯、密碼太短 |
| 401 `UNAUTHORIZED` | 登入失敗、沒有或無效的 token |
| 409 `CONFLICT` | email 已註冊 |

## 商品（`/api/products`）

| 方法 | 路徑 | 認證 |
|------|------|------|
| GET | `/` | 公開 |
| GET | `/:id` | 公開 |

**列表**：查詢參數 `page`（預設 1，最小 1）、`limit`（預設 10，限制在 1–100）；無效值會改用預設值，不會回錯誤。依 `created_at DESC` 排序。回傳 `{ products, pagination: { total, page, limit, totalPages } }`。首頁用 `limit=9`。

**詳情**：找不到回 404 `NOT_FOUND`「商品不存在」。

## 購物車（`/api/cart`）

| 方法 | 路徑 | Body |
|------|------|------|
| GET | `/` | — |
| POST | `/` | `productId`（必填）、`quantity`（選填，預設 1） |
| PATCH | `/:itemId` | `quantity`（必填） |
| DELETE | `/:itemId` | — |

**雙模式認證**：所有端點都使用 `dualAuth`。有 `Authorization: Bearer` 時用會員購物車（`user_id`），token 無效直接 401，不會退回訪客模式；沒有 token 但有 `X-Session-Id` 時用訪客購物車（`session_id`）；兩者都沒有回 401。所有查詢都會加上擁有者條件，所以存取別人的 `itemId` 會得到 404。

**查看**：回傳 `{ items: [{ id, product_id, quantity, product: { name, price, stock, image_url } }], total }`。`total` 依目前商品價格計算。

**加入**：`quantity` 經 `parseInt` 後必須是正整數。商品不存在回 404。同一商品已在購物車時**累加數量**，累加後超過庫存回 400 `STOCK_INSUFFICIENT`；新加入時數量超過庫存也一樣。成功回 200（不是 201），`data` 為 `{ id, product_id, quantity }`（累加後的數量）。

**修改數量**：直接設定為新值（不是累加），不能超過庫存。數量不能設為 0，要移除請用 DELETE。

**移除**：成功時 `data` 為 `null`。

| 錯誤碼 | 情境 |
|--------|------|
| 400 `VALIDATION_ERROR` | 缺 `productId`、`quantity` 不是正整數 |
| 400 `STOCK_INSUFFICIENT` | 數量超過庫存 |
| 401 `UNAUTHORIZED` | 沒有身分、token 無效 |
| 404 `NOT_FOUND` | 商品或購物車項目不存在（或不屬於自己） |

注意：加入購物車時只檢查庫存，不會預扣；真正扣庫存是在建立訂單時。

## 訂單（`/api/orders`，全部需要 JWT）

| 方法 | 路徑 | Body |
|------|------|------|
| POST | `/` | `recipientName`、`recipientEmail`、`recipientAddress`（皆必填） |
| GET | `/` | — |
| GET | `/:id` | — |
| PATCH | `/:id/pay` | `action`：`success` 或 `fail` |

**建立訂單**：只會讀取**會員購物車**（`user_id`），訪客購物車不能下單。流程：

1. 驗證收件資料與 email 格式。
2. 購物車為空回 400 `CART_EMPTY`。
3. 任一項目數量超過庫存回 400 `STOCK_INSUFFICIENT`，訊息列出商品名稱。
4. 以目前商品價格計算 `total_amount`。
5. 在 `db.transaction` 中：建立 `orders`（status `pending`）、為每個項目建立 `order_items`（快照商品名稱與價格）、扣 `products.stock`、刪除該使用者的所有 `cart_items`。
6. 回 201：`{ id, order_no, total_amount, status, items: [{ product_name, product_price, quantity }], created_at }`。

訂單編號格式 `ORD-YYYYMMDD-XXXXX`，日期是 UTC，後五碼取自 UUID 的大寫字元。

**我的訂單**：回 `{ orders: [{ id, order_no, total_amount, status, created_at }] }`，依建立時間新到舊，沒有分頁。

**訂單詳情**：只能查自己的訂單，否則 404。回傳訂單所有欄位加上 `items`（完整的 `order_items` 列）。

**模擬付款**：只有 `pending` 可以付款，`success` → `paid`，`fail` → `failed`，其他狀態回 400 `INVALID_STATUS`。`failed` 是終止狀態，不能重新付款，也**不會回補庫存**。回傳更新後的訂單加 `items`。

| 錯誤碼 | 情境 |
|--------|------|
| 400 `VALIDATION_ERROR` | 收件資料缺漏、email 格式錯、`action` 無效 |
| 400 `CART_EMPTY` | 會員購物車為空 |
| 400 `STOCK_INSUFFICIENT` | 庫存不足 |
| 400 `INVALID_STATUS` | 訂單不是 pending |
| 404 `NOT_FOUND` | 訂單不存在或不屬於自己 |

## 後台商品管理（`/api/admin/products`，需 admin）

| 方法 | 路徑 | 成功 |
|------|------|------|
| GET | `/` | 200，分頁規則同前台列表 |
| POST | `/` | 201 |
| PUT | `/:id` | 200 |
| DELETE | `/:id` | 200 |

**新增**：`name` 必填；`price` 必須是 JSON 數字型別的正整數，`stock` 必須是非負整數（這裡用 `Number.isInteger`，字串 `"100"` 會被拒絕，和購物車的 `parseInt` 不同）；`description`、`image_url` 選填，空值存成 `null`。

**修改**：雖然是 PUT，實際行為是**部分更新**：只更新 body 有提供的欄位，其他保留原值，並更新 `updated_at`。`name` 不能是空白字串。

**刪除**：商品若出現在任何 `pending` 訂單中回 409 `CONFLICT`。已付款或失敗訂單的商品可以刪除（`order_items` 有快照）。注意：若商品還在某人的購物車中，`cart_items` 的外鍵會讓 DELETE 失敗，變成 500。

## 綠界付款

| 方法 | 路徑 | 認證 | 說明 |
|------|------|------|------|
| POST | `/api/orders/:id/ecpay/checkout` | JWT | 建立綠界交易，回傳要送往綠界的表單 |
| POST | `/api/orders/:id/ecpay/query` | JWT | 向綠界查詢最新一筆交易並同步訂單 |
| POST | `/ecpay/result` | 無 | OrderResultURL：瀏覽器付款完成後導回 |
| POST | `/ecpay/notify` | 無 | ReturnURL：Server 通知（本機收不到） |

**建立付款**：只能對自己的 `pending` 訂單呼叫，否則 404 / 400 `INVALID_STATUS`。每次呼叫都會建立一筆 `ecpay_transactions` 並產生新的 `MerchantTradeNo`，回 201 與 `{ action, fields }`。前端必須用 POST form 把 `fields` 送到 `action`（綠界規定由前端導轉，不能用 iframe 或 fetch）。付款方式為 `ChoosePayment=ALL`。

**查詢付款**：訂單沒有任何綠界交易時回 404。依建立順序對每筆 `pending` 交易呼叫綠界 `QueryTradeInfo/V5`，回傳訂單、`items`、`payment`（最新一筆交易的 `merchant_trade_no`、`status`、`trade_status`、`payment_type`、`payment_date`、`last_queried_at`）以及 `payment_result`（`success` / `pending` / `failed`）。`GET /api/orders/:id` 也會帶同樣的 `payment` 摘要（沒有交易時為 `null`）。

| TradeStatus | 交易 | 訂單 |
|-------------|------|------|
| `1` 且金額相符 | `paid` | `paid` |
| `1` 但金額不符 | `failed`（記錄錯誤，需人工確認） | `pending` |
| `0` | `pending` | `pending` |
| `10200095` | `failed` | `pending`（可重新付款） |

同一筆交易 30 秒內（含查詢失敗）不會再呼叫綠界，直接回傳目前狀態；綠界回 403 後全站 30 分鐘內不再查詢。交易或訂單已不是 `pending` 時也不會再查詢。

**OrderResultURL**：只讀取 `MerchantTradeNo`（必須是 1–20 個英數字），以查詢結果更新後 302 到 `/orders/:id?payment=success|pending|failed`；查詢失敗時導到 `?payment=pending`；找不到交易時導到 `/orders`。ATM、超商代碼、條碼與銀聯付款不會呼叫此網址，消費者會在綠界取號頁按「返回商店」回到 `/orders/:id`。

**ReturnURL**：驗證 CheckMacValue 後以查詢結果更新，無論成功與否都回 HTTP 200 純文字 `1|OK`。

| 錯誤碼 | 情境 |
|--------|------|
| 400 `INVALID_STATUS` | 訂單不是 pending |
| 404 `NOT_FOUND` | 訂單不存在、不屬於自己，或尚未建立綠界交易 |
| 429 `ECPAY_RATE_LIMITED` | 綠界回 HTTP 403，或仍在 403 後的 30 分鐘冷卻期 |
| 500 `ECPAY_NOT_CONFIGURED` | 缺少 `ECPAY_MERCHANT_ID` / `ECPAY_HASH_KEY` / `ECPAY_HASH_IV` |
| 502 `ECPAY_ERROR` | 無法連線綠界或綠界回應非 200 |
| 502 `ECPAY_INVALID_CHECKMAC` | 綠界回應的 CheckMacValue 驗證失敗 |
| 502 `ECPAY_MISMATCH` | 綠界回應的 MerchantTradeNo / MerchantID 與查詢不符 |
| 500 `INTERNAL_ERROR` | 其他未預期的錯誤 |

**測試付款**（staging）：信用卡 `4311-9522-2222-2222`、有效期限任一未來日期、安全碼任意三碼、3D 驗證碼 `1234`。信用卡付款後若查詢仍為 `0`，等幾分鐘再查。

## 後台訂單管理（`/api/admin/orders`，需 admin）

**列表**：`page`、`limit` 同上；`status` 可選 `pending` / `paid` / `failed`，其他值會被忽略（等於不篩選）。回 `{ orders, pagination }`，包含所有使用者的訂單。

**詳情**：回傳訂單所有欄位、`items`，以及 `user: { name, email }`（使用者不存在時為 `null`）。

## 前端頁面

| 頁面 | Script | 行為 |
|------|--------|------|
| `/` | index.js | 分頁列表（每頁 9 筆），可直接加入購物車 |
| `/products/:id` | product-detail.js | 從 `data-product-id` 讀商品 ID |
| `/cart` | cart.js | 修改數量、刪除；未登入按結帳時導向 `/login?redirect=/checkout` |
| `/checkout` | checkout.js | 需登入；填收件資料並建立訂單 |
| `/login` | login.js | 登入 / 註冊分頁，成功後導向 `redirect` 參數或 `/` |
| `/orders`、`/orders/:id` | orders.js、order-detail.js | 需登入；待付款訂單有「前往綠界付款」、「重新查詢付款狀態」，以及「模擬付款成功 / 失敗」開發用按鈕；`?payment=` 參數（success / pending / failed / cancel） 顯示付款結果訊息 |
| `/admin/products` | admin-products.js | 商品 CRUD 表單 |
| `/admin/orders` | admin-orders.js | 依狀態篩選、查看詳情 |

前台 header（`header-init.js`）依登入狀態顯示登入按鈕或使用者名稱、admin 顯示「後台管理」連結，並呼叫 `/api/cart` 顯示購物車項目數。
