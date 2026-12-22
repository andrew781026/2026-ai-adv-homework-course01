# 綠界 ECPay AIO 金流串接（本地端主動查詢）

## User Story

身為會員，我在訂單詳情頁按「前往綠界付款」後，可以在綠界付款頁用信用卡、ATM、超商代碼等方式付款；付款完成回到網站時，訂單狀態會依綠界的實際結果更新。

## Spec

- 專案只在本機（`http://localhost:3001`）執行，綠界的 ReturnURL（Server Notify）無法送達。付款結果一律由伺服器主動呼叫 `QueryTradeInfo/V5` 確認。
- 只信任查詢 API 的回應：CheckMacValue 驗證通過，且 `TradeAmt` 等於訂單 `total_amount`。
- `ChoosePayment=ALL`。
- 每次付款建立一筆 `ecpay_transactions`，使用新的 `MerchantTradeNo`（≤20 英數、永久唯一）。
- TradeStatus 對照：
  - `1`：交易 `paid`，訂單 `paid`
  - `0`：維持 `pending`
  - `10200095`：交易 `failed`，訂單維持 `pending`，可重新付款
- 同一筆交易 30 秒內不重複查詢，避免觸發綠界 HTTP 403 限速。
- `OrderResultURL=/ecpay/result`：瀏覽器付款後 POST 回本站，伺服器查詢後導向 `/orders/:id?payment=success|pending|failed`。ATM、超商代碼、條碼與銀聯不支援 OrderResultURL。
- `ClientBackURL=/orders/:id`：給 ATM / 超商取號完成頁的「返回商店」按鈕使用。
- `ReturnURL=/ecpay/notify`：必填。驗證 CheckMacValue 後同樣以查詢 API 確認，回應 `1|OK`。本機收不到，接上 tunnel 後即可使用。
- 保留模擬付款 API 與按鈕。

規格來源：https://developers.ecpay.com.tw/2858.md、2862.md、2866.md、2890.md（2026-12-22 讀取）。

## Tasks

- [x] `src/database.js` 新增 `ecpay_transactions` 表
- [x] `src/services/ecpay.js`：CheckMacValue、建單欄位、QueryTradeInfo
- [x] `src/services/ecpayPayment.js`：交易同步、節流、狀態更新
- [x] `orderRoutes.js`：`POST /:id/ecpay/checkout`、`POST /:id/ecpay/query`
- [x] `src/routes/ecpayRoutes.js`：`POST /ecpay/result`、`POST /ecpay/notify`，掛到 `app.js`
- [x] 訂單詳情頁：前往綠界付款、重新查詢付款狀態
- [x] `tests/ecpay.test.js`
- [ ] `.claude/settings.json` 加入 `payment-stage.ecpay.com.tw`（自動模式拒絕修改 settings，需使用者自行加入）
- [x] 更新 ARCHITECTURE、FEATURES、DEVELOPMENT、TESTING、CHANGELOG、CLAUDE.md
