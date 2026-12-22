const express = require('express');
const {v4: uuidv4} = require('uuid');
const db = require('../database');
const authMiddleware = require('../middleware/authMiddleware');
const ecpay = require('../services/ecpay');
const ecpayPayment = require('../services/ecpayPayment');

const {EcpayError} = ecpay;

const router = express.Router();

router.use(authMiddleware);

function generateOrderNo() {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const random = uuidv4().slice(0, 5).toUpperCase();
  return `ORD-${dateStr}-${random}`;
}

/**
 * @openapi
 * /api/orders:
 *   post:
 *     summary: 從購物車建立訂單
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [recipientName, recipientEmail, recipientAddress]
 *             properties:
 *               recipientName:
 *                 type: string
 *               recipientEmail:
 *                 type: string
 *                 format: email
 *               recipientAddress:
 *                 type: string
 *     responses:
 *       201:
 *         description: 訂單建立成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                     order_no:
 *                       type: string
 *                     total_amount:
 *                       type: integer
 *                     status:
 *                       type: string
 *                     items:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           product_name:
 *                             type: string
 *                           product_price:
 *                             type: integer
 *                           quantity:
 *                             type: integer
 *                     created_at:
 *                       type: string
 *                 error:
 *                   type: string
 *                   nullable: true
 *                 message:
 *                   type: string
 *       400:
 *         description: 購物車為空或庫存不足或收件資訊缺失
 */
router.post('/', (req, res) => {
  const {recipientName, recipientEmail, recipientAddress} = req.body;
  const userId = req.user.userId;

  if (!recipientName || !recipientEmail || !recipientAddress) {
    return res.status(400).json({
      data: null,
      error: 'VALIDATION_ERROR',
      message: '收件人姓名、Email 和地址為必填欄位',
    });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(recipientEmail)) {
    return res.status(400).json({
      data: null,
      error: 'VALIDATION_ERROR',
      message: 'Email 格式不正確',
    });
  }

  // Get cart items with product info
  const cartItems = db.prepare(
      `SELECT ci.id, ci.product_id, ci.quantity,
            p.name as product_name, p.price as product_price, p.stock as product_stock
     FROM cart_items ci
     JOIN products p ON ci.product_id = p.id
     WHERE ci.user_id = ?`,
  ).all(userId);

  if (cartItems.length === 0) {
    return res.status(400).json({
      data: null,
      error: 'CART_EMPTY',
      message: '購物車為空',
    });
  }

  // Check stock
  const insufficientItems = cartItems.filter(
      (item) => item.quantity > item.product_stock,
  );
  if (insufficientItems.length > 0) {
    const names = insufficientItems.map((i) => i.product_name).join(', ');
    return res.status(400).json({
      data: null,
      error: 'STOCK_INSUFFICIENT',
      message: `以下商品庫存不足：${names}`,
    });
  }

  // Calculate total
  const totalAmount = cartItems.reduce(
      (sum, item) => sum + item.product_price * item.quantity, 0,
  );

  const orderId = uuidv4();
  const orderNo = generateOrderNo();

  // Transaction: create order, order items, deduct stock, clear cart
  const createOrder = db.transaction(() => {
    db.prepare(
        `INSERT INTO orders (id, order_no, user_id, recipient_name, recipient_email, recipient_address, total_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
        orderId, orderNo, userId, recipientName, recipientEmail,
        recipientAddress, totalAmount,
    );

    const insertItem = db.prepare(
        `INSERT INTO order_items (id, order_id, product_id, product_name, product_price, quantity)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );

    const updateStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');

    for (const item of cartItems) {
      insertItem.run(
          uuidv4(), orderId, item.product_id, item.product_name,
          item.product_price, item.quantity,
      );
      updateStock.run(item.quantity, item.product_id);
    }

    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
  });

  createOrder();

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const orderItems = db.prepare(
      'SELECT product_name, product_price, quantity FROM order_items WHERE order_id = ?',
  ).all(orderId);

  res.status(201).json({
    data: {
      id: order.id,
      order_no: order.order_no,
      total_amount: order.total_amount,
      status: order.status,
      items: orderItems,
      created_at: order.created_at,
    },
    error: null,
    message: '訂單建立成功',
  });
});

/**
 * @openapi
 * /api/orders:
 *   get:
 *     summary: 自己的訂單列表
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     orders:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           id:
 *                             type: string
 *                           order_no:
 *                             type: string
 *                           total_amount:
 *                             type: integer
 *                           status:
 *                             type: string
 *                           created_at:
 *                             type: string
 *                 error:
 *                   type: string
 *                   nullable: true
 *                 message:
 *                   type: string
 */
router.get('/', (req, res) => {
  const orders = db.prepare(
      'SELECT id, order_no, total_amount, status, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC',
  ).all(req.user.userId);

  res.json({
    data: {orders},
    error: null,
    message: '成功',
  });
});

/**
 * @openapi
 * /api/orders/{id}:
 *   get:
 *     summary: 訂單詳情
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: 成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                     order_no:
 *                       type: string
 *                     recipient_name:
 *                       type: string
 *                     recipient_email:
 *                       type: string
 *                     recipient_address:
 *                       type: string
 *                     total_amount:
 *                       type: integer
 *                     status:
 *                       type: string
 *                     created_at:
 *                       type: string
 *                     items:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           id:
 *                             type: string
 *                           product_id:
 *                             type: string
 *                           product_name:
 *                             type: string
 *                           product_price:
 *                             type: integer
 *                           quantity:
 *                             type: integer
 *                 error:
 *                   type: string
 *                   nullable: true
 *                 message:
 *                   type: string
 *       404:
 *         description: 訂單不存在
 */
router.get('/:id', (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(req.params.id, req.user.userId);

  if (!order) {
    return res.status(404).json({data: null, error: 'NOT_FOUND', message: '訂單不存在'});
  }

  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  const payment = ecpayPayment.toPaymentSummary(
      ecpayPayment.getLatestTransaction(order.id),
  );

  res.json({
    data: {...order, items, payment},
    error: null,
    message: '成功',
  });
});

/**
 * @openapi
 * /api/orders/{id}/pay:
 *   patch:
 *     summary: 模擬付款（更新訂單付款狀態）
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [action]
 *             properties:
 *               action:
 *                 type: string
 *                 enum: [success, fail]
 *     responses:
 *       200:
 *         description: 付款狀態更新成功
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                     order_no:
 *                       type: string
 *                     total_amount:
 *                       type: integer
 *                     status:
 *                       type: string
 *                     created_at:
 *                       type: string
 *                     items:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           product_name:
 *                             type: string
 *                           product_price:
 *                             type: integer
 *                           quantity:
 *                             type: integer
 *                 error:
 *                   type: string
 *                   nullable: true
 *                 message:
 *                   type: string
 *       400:
 *         description: action 無效或訂單狀態不是 pending
 *       404:
 *         description: 訂單不存在
 */
router.patch('/:id/pay', (req, res) => {
  const {action} = req.body;
  const userId = req.user.userId;

  const actionMap = {success: 'paid', fail: 'failed'};
  if (!action || !actionMap[action]) {
    return res.status(400).json({
      data: null,
      error: 'VALIDATION_ERROR',
      message: 'action 必須為 success 或 fail',
    });
  }

  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(req.params.id, userId);
  if (!order) {
    return res.status(404).json({data: null, error: 'NOT_FOUND', message: '訂單不存在'});
  }

  if (order.status !== 'pending') {
    return res.status(400).json({
      data: null,
      error: 'INVALID_STATUS',
      message: '訂單狀態不是 pending，無法付款',
    });
  }

  const newStatus = actionMap[action];
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(newStatus, order.id);

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);

  res.json({
    data: {...updated, items},
    error: null,
    message: action === 'success' ? '付款成功' : '付款失敗',
  });
});

function sendEcpayError(res, err) {
  if (err instanceof EcpayError) {
    return res.status(err.status).json({
      data: null, error: err.code, message: err.message,
    });
  }
  console.error('ECPay unexpected error:', err.message);
  return res.status(500).json({data: null, error: 'INTERNAL_ERROR', message: '伺服器內部錯誤'});
}

/**
 * @openapi
 * /api/orders/{id}/ecpay/checkout:
 *   post:
 *     summary: 建立綠界付款交易，回傳要送往綠界 AioCheckOut 的表單欄位
 *     description: 前端需以 POST form submit 將 fields 送到 action（綠界規定須由前端導轉）。每次呼叫都會產生新的 MerchantTradeNo。
 *     tags: [ECPay]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       201:
 *         description: 已建立綠界交易
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     action:
 *                       type: string
 *                       example: https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5
 *                     fields:
 *                       type: object
 *                       additionalProperties:
 *                         type: string
 *                 error:
 *                   type: string
 *                   nullable: true
 *                 message:
 *                   type: string
 *       400:
 *         description: 訂單不是 pending
 *       404:
 *         description: 訂單不存在
 */
router.post('/:id/ecpay/checkout', (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(req.params.id, req.user.userId);
  if (!order) {
    return res.status(404).json({data: null, error: 'NOT_FOUND', message: '訂單不存在'});
  }
  if (order.status !== 'pending') {
    return res.status(400).json({
      data: null,
      error: 'INVALID_STATUS',
      message: '訂單狀態不是 pending，無法付款',
    });
  }

  try {
    const items = db.prepare('SELECT product_name, quantity FROM order_items WHERE order_id = ?').all(order.id);
    // 先組好欄位（含設定檢查）再寫入交易，避免設定錯誤時留下孤兒交易
    const merchantTradeNo = ecpay.generateMerchantTradeNo();
    const checkout = ecpay.buildCheckoutFields(order, items, merchantTradeNo);
    ecpayPayment.createTransaction(uuidv4(), order.id, merchantTradeNo);
    res.status(201).json({data: checkout, error: null, message: '已建立綠界付款交易'});
  } catch (err) {
    sendEcpayError(res, err);
  }
});

/**
 * @openapi
 * /api/orders/{id}/ecpay/query:
 *   post:
 *     summary: 向綠界查詢此訂單所有待付款交易並同步訂單狀態
 *     description: 依建立順序對每筆 pending 交易呼叫綠界 QueryTradeInfo/V5，驗證 CheckMacValue、回應對象與金額後更新。同一筆交易 30 秒內不會重複查詢；綠界回 403 後全站暫停查詢 30 分鐘。TradeStatus 1 且金額相符 → paid；10200095 或金額不符 → 交易 failed、訂單維持 pending；0 → 維持 pending。payment 為最新一筆交易。
 *     tags: [ECPay]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: 查詢完成
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                     status:
 *                       type: string
 *                       enum: [pending, paid, failed]
 *                     items:
 *                       type: array
 *                       items:
 *                         type: object
 *                     payment:
 *                       type: object
 *                       properties:
 *                         merchant_trade_no:
 *                           type: string
 *                         status:
 *                           type: string
 *                           enum: [pending, paid, failed]
 *                         trade_status:
 *                           type: string
 *                           nullable: true
 *                         payment_type:
 *                           type: string
 *                           nullable: true
 *                         payment_date:
 *                           type: string
 *                           nullable: true
 *                         last_queried_at:
 *                           type: string
 *                           nullable: true
 *                     payment_result:
 *                       type: string
 *                       enum: [success, pending, failed]
 *                 error:
 *                   type: string
 *                   nullable: true
 *                 message:
 *                   type: string
 *       404:
 *         description: 訂單不存在或尚未建立綠界交易
 *       429:
 *         description: 查詢綠界過於頻繁
 *       502:
 *         description: 綠界連線失敗或回應驗證失敗
 */
router.post('/:id/ecpay/query', async (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(req.params.id, req.user.userId);
  if (!order) {
    return res.status(404).json({data: null, error: 'NOT_FOUND', message: '訂單不存在'});
  }

  if (!ecpayPayment.getLatestTransaction(order.id)) {
    return res.status(404).json({data: null, error: 'NOT_FOUND', message: '此訂單尚未建立綠界付款'});
  }

  try {
    const result = await ecpayPayment.syncOrder(order.id);
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
    const paymentResult = ecpayPayment.paymentResultKey(
        result.transaction, result.order,
    );
    res.json({
      data: {
        ...result.order,
        items,
        payment: ecpayPayment.toPaymentSummary(result.transaction),
        payment_result: paymentResult,
      },
      error: null,
      message: result.queried ? '已向綠界查詢付款狀態' : '已回傳最近一次的查詢結果',
    });
  } catch (err) {
    sendEcpayError(res, err);
  }
});

module.exports = router;
