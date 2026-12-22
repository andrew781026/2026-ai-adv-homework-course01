# 測試

## 工具與設定

- **Vitest 2**，`globals: true`（`describe` / `it` / `expect` / `beforeAll` 不用 import）。
- **supertest** 直接對 `app.js` 匯出的 app 發請求，不需要啟動 server。
- `fileParallelism: false`：測試檔一個接一個執行，因為全部共用同一個 SQLite 檔。
- `hookTimeout: 10000`。
- 需要 `.env` 裡有 `JWT_SECRET`（`app.js` 透過 dotenv 載入），否則簽發 token 會失敗。

```bash
npm test                                  # 全部
npx vitest run tests/orders.test.js       # 單一檔案
npx vitest run -t "should create an order" # 依測試名稱
npx vitest                                # watch 模式
```

## 測試檔案

| 檔案 | 涵蓋範圍 | 依賴的資料 |
|------|----------|------------|
| `auth.test.js` | 註冊、重複 email、登入、錯誤密碼、profile | 無（自行註冊） |
| `products.test.js` | 列表、分頁、詳情、404 | seed 商品 |
| `cart.test.js` | 訪客 CRUD、會員加入、不存在的商品 | seed 商品 |
| `orders.test.js` | 建立訂單、空購物車、未登入、列表、詳情、404 | seed 商品（會扣庫存） |
| `adminProducts.test.js` | 後台列表、新增、修改、刪除、一般使用者 403、無 token 401 | seed admin |
| `adminOrders.test.js` | 後台列表、狀態篩選、詳情、一般使用者 403 | seed admin、seed 商品（`beforeAll` 自行下一筆訂單） |
| `ecpay.test.js` | CheckMacValue 官方測試向量、建單欄位、查詢同步（TradeStatus 1 / 0 / 10200095、金額不符、CMV 錯誤、回應不符、403 冷卻、失敗後節流、較早交易付款）、OrderResultURL 導向、ReturnURL `1\|OK` | seed 商品（挑庫存最多的商品下單）；綠界公開測試帳號寫在檔案開頭 |

`ecpay.test.js` 不會連線到綠界：用 `vi.spyOn(globalThis, 'fetch')` 回傳以測試金鑰簽好 CheckMacValue 的 URL-encoded 字串，`afterEach` 以 `vi.restoreAllMocks()` 還原，並呼叫 `ecpayPayment.resetRateLimitState()` 清掉 403 冷卻狀態，避免影響下一個測試。新增綠界相關測試時沿用 `signedQueryResponse()` 與 `mockQueryResponse()`。

`vitest.config.js` 的 `sequence.files` 列出上表的預期順序，但 Vitest 2 實際上不會依這個清單排序（執行時順序會不同），所以測試檔之間不能有順序依賴。各檔案都在自己的 `beforeAll` 準備資料，彼此不共用狀態，所以可以單獨執行；共用的只有資料庫裡的 seed 資料。

## 輔助函式（`tests/setup.js`）

| 匯出 | 說明 |
|------|------|
| `app` | `require('../app')`，第一次 require 時會初始化資料庫 |
| `request` | supertest |
| `getAdminToken()` | 用 `admin@hexschool.com` / `12345678` 登入並回傳 token |
| `registerUser(overrides?)` | 註冊新使用者，email 預設為 `test-<時間戳>-<亂數>@example.com`，回傳 `{ token, user }`；可覆寫 `email`、`password`、`name` |

## 撰寫新測試

1. 在 `tests/` 建立 `<feature>.test.js`，並加到 `vitest.config.js` 的 `sequence.files`。
2. 從 `./setup` 取得 `app`、`request` 與需要的輔助函式。
3. 每個 describe 在 `beforeAll` 建立自己的使用者與資料，不要依賴其他測試檔留下的資料。
4. 驗證狀態碼和統一回應格式。

```js
const { app, request, registerUser } = require('./setup');

describe('Wishlist API', () => {
  let token;
  let productId;

  beforeAll(async () => {
    ({ token } = await registerUser());
    const res = await request(app).get('/api/products');
    productId = res.body.data.products[0].id;
  });

  it('should add product to wishlist', async () => {
    const res = await request(app)
      .post('/api/wishlist')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('error', null);
    expect(res.body).toHaveProperty('message');
    expect(res.body.data).toHaveProperty('product_id', productId);
  });

  it('should require auth', async () => {
    const res = await request(app).post('/api/wishlist').send({ productId });
    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body).toHaveProperty('error', 'UNAUTHORIZED');
  });
});
```

訪客購物車的測試用 `.set('X-Session-Id', 'test-session-' + Date.now())`。

## 使用 Claude Code 執行測試

- `test-runner` agent 會檢查前置條件（`node_modules`、`.env` 的 `JWT_SECRET`）、依修改的路由挑選對應測試檔，並分析失敗原因，但不會修改程式碼。
- 需要修復時交給 `debugger` agent，它會重現問題、做最小修復並重跑相關測試。
- 撰寫測試的規範同時寫在 `.claude/rules/testing.md`，編輯 `tests/**` 時會自動套用。

## 常見陷阱

- **測試和開發共用 `database.sqlite`**：測試會在你的開發資料庫留下測試使用者、訂單和後台建立的商品，並不會清理。
- **庫存會被消耗**：`orders.test.js` 和 `adminOrders.test.js` 每次執行都會對 `products[0]` 下單並扣庫存。`products[0]` 是 `created_at` 最新的商品，執行很多次後庫存可能歸零，導致 `STOCK_INSUFFICIENT`。遇到時刪除 `database.sqlite*` 重新 seed。
- **admin 帳密寫死**：`getAdminToken()` 使用預設帳密；`.env` 改了 `ADMIN_EMAIL` / `ADMIN_PASSWORD` 會讓後台測試失敗。
- **改 schema 後要刪資料庫**：沒有 migration，舊的 `database.sqlite` 不會套用新欄位。
- **刪除商品可能 500**：若商品還在購物車裡，`cart_items` 外鍵會讓刪除失敗。測試新建的商品不要先加入購物車再刪除。
- **bcrypt 速度**：註冊固定用 cost 10，`registerUser()` 呼叫次數多會變慢；只有 seed admin 在 `NODE_ENV=test` 時用 cost 1。
