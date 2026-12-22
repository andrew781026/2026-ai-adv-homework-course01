// 以綠界 QueryTradeInfo 的結果同步本地交易與訂單狀態。
// 本專案只在本機執行，收不到 ReturnURL，因此付款結果只信任這裡的查詢結果
// （CheckMacValue 與回應對象已在 queryTradeInfo 內驗證，這裡再檢查金額）。

const db = require('../database');
const ecpay = require('./ecpay');

const {EcpayError} = ecpay;

// 綠界呼叫過快會回 HTTP 403 並封鎖約 30 分鐘：
// - 同一筆交易 30 秒內只查一次（查詢失敗也算）
// - 收到 403 後全站暫停查詢 30 分鐘
const QUERY_THROTTLE_MS = 30 * 1000;
const RATE_LIMIT_COOLDOWN_MS = 30 * 60 * 1000;

const TRADE_STATUS = {
  PAID: '1',
  UNPAID: '0',
  FAILED: '10200095',
};

let rateLimitedUntil = 0;

function resetRateLimitState() {
  rateLimitedUntil = 0;
}

function createTransaction(id, orderId, merchantTradeNo) {
  db.prepare(
      'INSERT INTO ecpay_transactions (id, order_id, merchant_trade_no) VALUES (?, ?, ?)',
  ).run(id, orderId, merchantTradeNo);
  return db.prepare('SELECT * FROM ecpay_transactions WHERE id = ?').get(id);
}

function getLatestTransaction(orderId) {
  return db.prepare(
      'SELECT * FROM ecpay_transactions WHERE order_id = ? ORDER BY rowid DESC LIMIT 1',
  ).get(orderId);
}

function getPendingTransactions(orderId) {
  return db.prepare(
      'SELECT * FROM ecpay_transactions WHERE order_id = ? AND status = \'pending\' ORDER BY rowid ASC',
  ).all(orderId);
}

function getTransactionByMerchantTradeNo(merchantTradeNo) {
  return db.prepare('SELECT * FROM ecpay_transactions WHERE merchant_trade_no = ?').get(merchantTradeNo);
}

// 原子地搶下查詢時段：同一筆交易同時有多個請求時只有一個會真的呼叫綠界
function claimQuerySlot(transactionId) {
  const now = new Date();
  const cutoff = new Date(now.getTime() - QUERY_THROTTLE_MS).toISOString();
  const result = db.prepare(
      `UPDATE ecpay_transactions SET last_queried_at = ?
     WHERE id = ? AND status = 'pending' AND (last_queried_at IS NULL OR last_queried_at < ?)`,
  ).run(now.toISOString(), transactionId, cutoff);
  return result.changes === 1;
}

async function callQuery(merchantTradeNo) {
  if (Date.now() < rateLimitedUntil) {
    throw new EcpayError('查詢綠界過於頻繁，請稍後再試', {status: 429, code: 'ECPAY_RATE_LIMITED'});
  }
  try {
    return await ecpay.queryTradeInfo(merchantTradeNo);
  } catch (err) {
    if (err instanceof EcpayError && err.code === 'ECPAY_RATE_LIMITED') {
      rateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
    }
    throw err;
  }
}

function applyQueryResult(transactionId, result) {
  const tradeStatus = String(result.TradeStatus);
  const tradeAmt = parseInt(result.TradeAmt, 10);

  const apply = db.transaction(() => {
    const tx = db.prepare('SELECT * FROM ecpay_transactions WHERE id = ?').get(transactionId);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(tx.order_id);

    let newStatus = 'pending';
    if (tradeStatus === TRADE_STATUS.PAID) {
      if (tradeAmt === order.total_amount) {
        newStatus = 'paid';
      } else {
        // 金額不符視為異常的終止狀態，停止重複查詢，需人工確認
        newStatus = 'failed';
        console.error(
            `ECPay 金額不符：MerchantTradeNo=${tx.merchant_trade_no} TradeAmt=${result.TradeAmt} total_amount=${order.total_amount}`,
        );
      }
    } else if (tradeStatus === TRADE_STATUS.FAILED) {
      newStatus = 'failed';
    }

    db.prepare(
        `UPDATE ecpay_transactions
       SET status = ?, trade_status = ?, trade_no = ?, payment_type = ?, trade_amt = ?, payment_date = ?,
           updated_at = datetime('now')
       WHERE id = ? AND status = 'pending'`,
    ).run(
        newStatus,
        tradeStatus,
        result.TradeNo || null,
        result.PaymentType || null,
      Number.isNaN(tradeAmt) ? null : tradeAmt,
      result.PaymentDate || null,
      tx.id,
    );

    if (newStatus === 'paid') {
      const changed = db.prepare(
          'UPDATE orders SET status = \'paid\' WHERE id = ? AND status = \'pending\'',
      ).run(order.id).changes;
      if (changed === 0 && order.status !== 'paid') {
        console.error(
            `ECPay 已付款但訂單狀態為 ${order.status}：order=${order.id} MerchantTradeNo=${tx.merchant_trade_no}，需人工處理`,
        );
      } else if (changed === 0) {
        console.error(
            `ECPay 訂單已付款，又收到另一筆已付款交易：order=${order.id} MerchantTradeNo=${tx.merchant_trade_no}，可能需要退款`,
        );
      }
    }
  });
  apply();
}

/**
 * 查詢單筆交易並更新。已不是 pending 或在節流時間內時不呼叫綠界。
 * @returns {Promise<boolean>} 是否真的呼叫了綠界
 */
async function syncTransaction(transaction) {
  if (!claimQuerySlot(transaction.id)) return false;
  const result = await callQuery(transaction.merchant_trade_no);
  applyQueryResult(transaction.id, result);
  return true;
}

/**
 * 依建立順序查詢訂單的所有 pending 交易（避免較早取號、後來才繳費的交易被漏掉）。
 * @returns {Promise<{ order: object, transaction: object|undefined, queried: boolean }>}
 */
async function syncOrder(orderId) {
  let queried = false;
  for (const tx of getPendingTransactions(orderId)) {
    const order = db.prepare('SELECT status FROM orders WHERE id = ?').get(orderId);
    if (order.status !== 'pending') break;
    if (await syncTransaction(tx)) queried = true;
  }
  return {
    order: db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId),
    transaction: getLatestTransaction(orderId),
    queried,
  };
}

// 對應 /orders/:id?payment=... 頁面訊息
function paymentResultKey(transaction, order) {
  if (order.status === 'paid') return 'success';
  if (transaction && transaction.status === 'failed') return 'failed';
  return 'pending';
}

function toPaymentSummary(transaction) {
  if (!transaction) return null;
  return {
    merchant_trade_no: transaction.merchant_trade_no,
    status: transaction.status,
    trade_status: transaction.trade_status,
    payment_type: transaction.payment_type,
    payment_date: transaction.payment_date,
    last_queried_at: transaction.last_queried_at,
  };
}

module.exports = {
  QUERY_THROTTLE_MS,
  RATE_LIMIT_COOLDOWN_MS,
  TRADE_STATUS,
  createTransaction,
  getLatestTransaction,
  getPendingTransactions,
  getTransactionByMerchantTradeNo,
  syncTransaction,
  syncOrder,
  paymentResultKey,
  toPaymentSummary,
  resetRateLimitState,
};
