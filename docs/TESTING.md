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

## Playwright E2E

### 設定

- `playwright.config.js`：chromium、`workers: 1`、每個測試都錄影（`video: 'on'`）與截圖（`screenshot: 'on'`），失敗時保留 trace；重試 CI 1 次、本機 0 次；`globalTimeout` 15 分鐘。
- `webServer` 執行 `node e2e/reset-db.js && npm run css:build && node server.js`：port 3100、`DB_PATH=e2e/.tmp/e2e.sqlite`（每次刪除重建，資料可重現）、測試用 `JWT_SECRET` 與綠界公開測試帳號。本機已有 server 在 3100 時會重用，此時資料庫不會重設。
- 報告：`playwright-report/`（HTML）、`playwright-results.json`（CI 產生 PR 留言用）、`test-results/`（錄影、截圖、diff、trace）。

```bash
npx playwright install chromium            # 第一次
npm run test:e2e                           # 全部（忽略視覺比對）
npx playwright test e2e/03-ecpay.spec.js --ignore-snapshots
npx playwright test --ignore-snapshots -g "重新付款"
npx playwright test --ignore-snapshots --repeat-each=3   # 檢查是否不穩定
npm run test:e2e:docker                    # CI 同款 Linux 映像（含視覺比對，需要 Docker）
npm run test:e2e:report                    # 開啟報告
```

### 測試檔案

檔名前的數字決定執行順序。

| 檔案 | 涵蓋範圍 | 視覺比對 |
|------|----------|----------|
| `01-auth-guard.spec.js` | 未登入進結帳 / 訂單導向登入、一般會員進後台被導走、token 失效時 401 清除登入 | — |
| `02-shopping.spec.js` | 首頁 → 商品詳情 → 訪客加入購物車 → 調整數量 → 結帳導向登入 → 註冊（會員購物車是空的，不合併訪客購物車）→ 下單 → 模擬付款成功 → 我的訂單 | 首頁、商品詳情、購物車、結帳、訂單詳情（待付款 / 已付款） |
| `03-ecpay.spec.js` | 前往綠界付款：攔截表單並驗證欄位與 CheckMacValue、重新付款產生新的 MerchantTradeNo、訂單頁顯示交易 | 模擬綠界付款頁 |
| `04-admin.spec.js` | 商品新增 / 編輯 / 刪除、訂單列表狀態篩選與詳情 | 商品列表、待付款訂單列表（表格內容遮罩） |

### 共用 fixture（`e2e/fixtures.js`）

| 匯出 | 說明 |
|------|------|
| `test` | 擴充的 test：套用 `installOfflineRoutes`；`page.goto` 後自動等 Vue 掛載；結束時 `unrouteAll` |
| `installOfflineRoutes(page)` | 讓 E2E 不依賴外部網路：unpkg 的 Vue 改用本地 `node_modules/vue`（devDependency）、Google Fonts 回傳空 CSS（使用系統字型）、Unsplash 圖片換成 `e2e/fixtures/placeholder.png`。自己建立的 context / page 也要呼叫 |
| `waitForVue(page)` | 等 `#app.__vue_app__` 出現（每 100ms 輪詢） |
| `snap(page, testInfo, name)` | 附加全頁截圖到報告 |
| `expectPage(page, name, { mask })` | 視覺比對（全頁、遮罩 toast、訂單編號、日期、MerchantTradeNo） |
| `register(page, opts)` / `login(page, creds, redirect)` / `loginAsAdmin(page)` | 透過 UI 註冊、登入 |
| `placeOrder(page, { quantity })` / `fillCheckoutForm(page)` | 透過 UI 下單 |

### 視覺回歸

- 基準圖在 `e2e/__screenshots__/<spec>/<name>.png`，只在 Linux（CI 映像）產生；macOS 字型渲染不同，本機一律 `--ignore-snapshots`。Apple Silicon 上的 Docker 是 arm64，與 CI（amd64）可能有細微差異，以 CI 產生的圖為準。
- 門檻：`maxDiffPixelRatio: 0.01`、停用動畫、隱藏游標。
- 更新基準圖：PR 加上 `update-snapshots` 標籤（見 [DEVELOPMENT.md](./DEVELOPMENT.md) §CI 與審核流程）。

### 撰寫 E2E 的注意事項

- 頁面使用 Vue in-DOM template，掛載前 `v-if` / `v-else` 的元素會同時存在（例如登入頁的兩個 Email 欄位）。導頁一律用 fixture 的 `page.goto`；用 `waitForURL` 等待導頁後要再呼叫 `waitForVue`。
- 結帳頁等非同步載入的表單，資料回來後才渲染，太早填寫會被清空：用 `fillCheckoutForm()` 或填完後 `toHaveValue` 確認。
- 註冊後若 redirect 到結帳頁，因為會員購物車是空的，會被導回 `/cart`。
- 不要連外部服務；新的動態內容要遮罩。頁面若新增外部資源（CDN、字型、圖片），要在 `installOfflineRoutes` 加上對應的攔截，否則 `load` 事件可能卡住、畫面也不穩定。
- E2E 截圖使用系統字型而不是 Noto Sans TC，畫面與正式環境字型略有不同，這是刻意的。

## 使用 Claude Code 執行測試

- `test-runner` agent 會檢查前置條件（`node_modules`、`.env` 的 `JWT_SECRET`）、依修改的路由挑選對應測試檔，並分析失敗原因，但不會修改程式碼。
- 需要修復時交給 `debugger` agent，它會重現問題、做最小修復並重跑相關測試。
- 撰寫測試的規範同時寫在 `.claude/rules/testing.md`，編輯 `tests/**` 時會自動套用。

## 程式碼檢查

CI 另有 `lint` job 執行 `npm run lint`（見 [DEVELOPMENT.md](./DEVELOPMENT.md) §程式碼風格）。測試檔同樣受 Google 風格規範。

## 常見陷阱

- **測試和開發共用 `database.sqlite`**：測試會在你的開發資料庫留下測試使用者、訂單和後台建立的商品，並不會清理。
- **庫存會被消耗**：`orders.test.js` 和 `adminOrders.test.js` 每次執行都會對 `products[0]` 下單並扣庫存。`products[0]` 是 `created_at` 最新的商品，執行很多次後庫存可能歸零，導致 `STOCK_INSUFFICIENT`。遇到時刪除 `database.sqlite*` 重新 seed。
- **admin 帳密寫死**：`getAdminToken()` 使用預設帳密；`.env` 改了 `ADMIN_EMAIL` / `ADMIN_PASSWORD` 會讓後台測試失敗。
- **改 schema 後要刪資料庫**：沒有 migration，舊的 `database.sqlite` 不會套用新欄位。
- **刪除商品可能 500**：若商品還在購物車裡，`cart_items` 外鍵會讓刪除失敗。測試新建的商品不要先加入購物車再刪除。
- **E2E 在 Claude Code sandbox 中無法啟動 Chromium**：macOS sandbox 會擋下 Chromium 的 mach port（`MachPortRendezvousServer ... Permission denied`），需要在 sandbox 外執行。
- **bcrypt 速度**：註冊固定用 cost 10，`registerUser()` 呼叫次數多會變慢；只有 seed admin 在 `NODE_ENV=test` 時用 cost 1。
