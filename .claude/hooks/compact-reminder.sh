#!/bin/bash
# SessionStart (compact)：context 壓縮後重新注入專案關鍵規則（stdout 會加入 context）。

cat <<'EOF'
[專案關鍵規則提醒]
- API 回應一律 { data, error, message }：成功 error: null；失敗 data: null、error 為大寫錯誤碼、message 為繁體中文。
- 路由直接用同步 db.prepare(...)，SQL 一律用 ? 參數；多表寫入用 db.transaction。
- 購物車雙模式認證：有 Bearer token 用 user_id（無效直接 401），否則用 X-Session-Id；建立訂單只讀會員購物車。
- 沒有 migration：改既有表要刪除 database.sqlite*；測試與開發共用同一個資料庫。
- 修改端點要同步更新 @openapi JSDoc 和 tests/；完成功能後更新 docs/FEATURES.md 與 docs/CHANGELOG.md。
- 前端 JS 不打包，使用全域 Vue / Auth / apiFetch / Notification。
- Commit 格式 `type: 描述`，不加 Co-Authored-By。
- 詳細文件見 docs/（ARCHITECTURE、FEATURES、DEVELOPMENT、TESTING）。
EOF
