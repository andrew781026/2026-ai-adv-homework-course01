const express = require('express');
const ecpay = require('../services/ecpay');
const ecpayPayment = require('../services/ecpayPayment');

const router = express.Router();

// 綠界送來的 MerchantTradeNo 只用來找本地交易；付款結果一律以 QueryTradeInfo 查詢為準
function findTransaction(body) {
  const merchantTradeNo = typeof body.MerchantTradeNo === 'string' ? body.MerchantTradeNo : '';
  if (!/^[A-Za-z0-9]{1,20}$/.test(merchantTradeNo)) return null;
  return ecpayPayment.getTransactionByMerchantTradeNo(merchantTradeNo);
}

/**
 * @openapi
 * /ecpay/result:
 *   post:
 *     summary: 綠界 OrderResultURL（消費者瀏覽器付款完成後導回）
 *     description: 綠界以 Form POST 帶回付款結果。伺服器只取 MerchantTradeNo，改呼叫 QueryTradeInfo 確認後更新訂單，再 302 導向 /orders/{orderId}?payment=success|pending|failed。ATM、超商代碼、條碼與銀聯不會呼叫此網址。
 *     tags: [ECPay]
 *     requestBody:
 *       content:
 *         application/x-www-form-urlencoded:
 *           schema:
 *             type: object
 *             properties:
 *               MerchantTradeNo:
 *                 type: string
 *     responses:
 *       302:
 *         description: 導向訂單詳情頁；找不到交易時導向 /orders
 */
router.post('/result', async (req, res) => {
  const transaction = findTransaction(req.body || {});
  if (!transaction) {
    return res.redirect(302, '/orders');
  }

  let paymentResult = 'pending';
  try {
    const result = await ecpayPayment.syncOrder(transaction.order_id);
    paymentResult = ecpayPayment.paymentResultKey(
        result.transaction, result.order,
    );
  } catch (err) {
    console.error('ECPay OrderResultURL 查詢失敗:', err.message);
  }
  res.redirect(302, `/orders/${encodeURIComponent(transaction.order_id)}?payment=${paymentResult}`);
});

/**
 * @openapi
 * /ecpay/notify:
 *   post:
 *     summary: 綠界 ReturnURL（Server 端付款結果通知）
 *     description: 本專案只在本機執行，綠界無法送達此網址；接上 ngrok 等 tunnel 後可用。驗證 CheckMacValue 後同樣以 QueryTradeInfo 確認付款，並回應純文字 1|OK。
 *     tags: [ECPay]
 *     requestBody:
 *       content:
 *         application/x-www-form-urlencoded:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: 固定回應 1|OK
 *         content:
 *           text/plain:
 *             schema:
 *               type: string
 *               example: 1|OK
 */
router.post('/notify', async (req, res) => {
  try {
    const body = req.body || {};
    const {hashKey, hashIv} = ecpay.getConfig();
    if (!ecpay.verifyCheckMacValue(body, hashKey, hashIv)) {
      console.error('ECPay ReturnURL CheckMacValue 驗證失敗');
    } else {
      const transaction = findTransaction(body);
      if (transaction) await ecpayPayment.syncTransaction(transaction);
    }
  } catch (err) {
    console.error('ECPay ReturnURL 處理失敗:', err.message);
  }
  res.status(200).type('text/plain').send('1|OK');
});

module.exports = router;
