---
paths:
  - "src/routes/**"
  - "src/middleware/**"
  - "app.js"
---

# API 設計規則

- 每個回應都是 `{ data, error, message }`：成功時 `error: null`；失敗時 `data: null`、`error` 為 UPPER_SNAKE_CASE 錯誤碼、`message` 為繁體中文。
- 沿用既有錯誤碼：`VALIDATION_ERROR`(400)、`UNAUTHORIZED`(401)、`FORBIDDEN`(403)、`NOT_FOUND`(404)、`CONFLICT`(409)、`STOCK_INSUFFICIENT`(400)、`CART_EMPTY`(400)、`INVALID_STATUS`(400)。新增錯誤碼時同步更新 `docs/FEATURES.md`。
- 驗證失敗用 `return res.status(4xx).json(...)` 直接回應，不要 `throw` 給 `errorHandler`（它只在 `err.isOperational` 時保留訊息，`error` 固定為 `INTERNAL_ERROR`）。
- 建立資源回 201；更新、刪除、加入購物車回 200。刪除成功時 `data: null`。
- 列表型回應把陣列包在物件裡；有分頁時加 `pagination: { total, page, limit, totalPages }`，並沿用 `page` 最小 1、`limit` 限制 1–100、預設 10 的寫法。
- 路徑用小寫複數名詞（`/api/products/:id`），後台放在 `/api/admin/*`。
- 認證：整個 router 需要登入時用 `router.use(authMiddleware)`；後台用 `router.use(authMiddleware, adminMiddleware)`；購物車類「訪客也能用」的端點參考 `cartRoutes.js` 的 `dualAuth`。
- 查詢使用者自己的資源時，SQL 條件要包含擁有者（`AND user_id = ?`），找不到一律回 404，不要用 403 洩漏資源存在。
- 新 router 在 `app.js` 的 API Routes 區塊掛載，必須在 `pageRoutes` 與 404 handler 之前。
- 每個端點在 handler 正上方寫 `@openapi` JSDoc（完整路徑、`tags`、`security` 用 `bearerAuth` / `sessionId`、requestBody、responses），修改參數或回應時同步更新，並跑 `npm run openapi` 確認能解析。
