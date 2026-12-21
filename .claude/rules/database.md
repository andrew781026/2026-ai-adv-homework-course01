---
paths:
  - "src/database.js"
  - "src/routes/**"
---

# 資料庫規則

- 使用 better-sqlite3 的同步 API（`db.prepare(...).get/all/run`），從 `require('../database')` 取得共用的 `db`，不要另開連線。
- SQL 值一律用 `?` 參數綁定。欄位名或表名需要動態時，只能來自程式內固定的白名單（例如 `getOwnerCondition` 回傳的 `user_id` / `session_id`），不可來自 request。
- 會寫入多張表或「檢查後再寫入」的操作，包在 `db.transaction(() => { ... })` 裡（參考 `orderRoutes.js` 建立訂單）。
- 表名用 snake_case 複數，欄位用 snake_case。主鍵為 `TEXT`，由 `uuidv4()` 產生。
- 金額與數量用 `INTEGER` 並加 `CHECK`（如 `price > 0`、`stock >= 0`、`quantity > 0`）；列舉值用 `CHECK(col IN (...))`。
- 時間欄位用 `TEXT NOT NULL DEFAULT (datetime('now'))`（UTC）；更新資料時手動設定 `updated_at = datetime('now')`。
- 訂單相關資料要快照（`order_items` 存 `product_name`、`product_price`），不要依賴商品表的現值。
- 已啟用 `foreign_keys = ON`：刪除被 `cart_items` 或 `orders` 參照的資料會失敗，刪除前要先處理參照或回 409。
- 沒有 migration：schema 只在 `initializeDatabase()` 的 `CREATE TABLE IF NOT EXISTS`。修改既有表後須提醒刪除 `database.sqlite`、`-wal`、`-shm`，並更新 `docs/ARCHITECTURE.md` 的 schema 表。
- seed 函式必須冪等（先查再插），因為每次啟動與每次測試都會執行；測試依賴預設 admin 帳號與 seed 商品。
