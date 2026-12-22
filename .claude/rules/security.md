# 安全性規則

- **輸入驗證**：所有 request body / query / params 在進資料庫前驗證型別與範圍。數字欄位用 `Number.isInteger` 或 `parseInt` 後檢查；email 沿用 `^[^\s@]+@[^\s@]+\.[^\s@]+$`；驗證失敗回 400 `VALIDATION_ERROR`。
- **SQL injection**：一律用 `?` 參數綁定，禁止把使用者輸入串進 SQL 字串。
- **XSS**：EJS 輸出使用者或 request 資料時用 `<%= %>`（會跳脫），`<%- %>` 只用於 `include` 和 layout 的 `body`。前端顯示資料用 Vue 的 `{{ }}`，避免 `v-html` 與 `innerHTML`；`header-init.js` 目前用 `innerHTML` 拼接使用者名稱，修改時應改用 `textContent`。
- **密碼**：只存 bcrypt 雜湊（cost 10），任何 API 回應都不能包含 `password_hash`；查詢使用者時明確列出欄位，不要 `SELECT *` 後直接回傳。
- **登入失敗**：帳號不存在與密碼錯誤回同一個訊息，不洩漏 email 是否已註冊。
- **JWT**：用 `process.env.JWT_SECRET`，驗證時限定 `algorithms: ['HS256']`，驗證後確認使用者仍存在。不要把金鑰寫死或記錄到 log。
- **授權**：權限檢查必須在 API middleware（`authMiddleware`、`adminMiddleware`）；前端的 `Auth.requireAuth()` / `requireAdmin()` 只是 UX。使用者資源的查詢都要帶擁有者條件。
- **錯誤訊息**：500 錯誤不回傳內部細節，交給 `errorHandler` 處理；不要把 `err.stack` 或 SQL 錯誤回給用戶端。
- **CORS**：origin 只允許 `FRONTEND_URL`，不要改成 `*`。
- **機密資料**：`.env`、ECPay 金鑰、資料庫檔案不可 commit 或寫進文件、log、測試。
- **金額**：訂單金額一律在伺服器端用資料庫的商品價格計算，不信任用戶端傳來的價格或總額。
