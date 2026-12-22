// 綠界公開測試帳號（https://developers.ecpay.com.tw/2856.md），只用於測試
process.env.ECPAY_MERCHANT_ID = '3002607';
process.env.ECPAY_HASH_KEY = 'pwFHCqoQZGmho4w6';
process.env.ECPAY_HASH_IV = 'EkRm7iFT261dpevs';
process.env.ECPAY_ENV = 'staging';
process.env.BASE_URL = 'http://localhost:3001';

const {app, request, registerUser} = require('./setup');
const db = require('../src/database');
const ecpay = require('../src/services/ecpay');
const ecpayPayment = require('../src/services/ecpayPayment');

const HASH_KEY = process.env.ECPAY_HASH_KEY;
const HASH_IV = process.env.ECPAY_HASH_IV;

function signedQueryResponse(fields) {
  const params = {MerchantID: '3002607', StoreID: '', HandlingCharge: '0', PaymentTypeChargeFee: '0', ...fields};
  params.CheckMacValue = ecpay.generateCheckMacValue(params, HASH_KEY, HASH_IV);
  return new URLSearchParams(params).toString();
}

function mockQueryResponse(body, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, {status}));
}

async function createPendingOrder(token) {
  const prodRes = await request(app).get('/api/products?limit=100');
  const product = prodRes.body.data.products.reduce(
      (a, b) => (b.stock > a.stock ? b : a),
  );
  await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${token}`)
      .send({productId: product.id, quantity: 1});
  const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({recipientName: '測試', recipientEmail: 'test@example.com', recipientAddress: '台北市'});
  return orderRes.body.data;
}

async function checkout(token, orderId) {
  return request(app)
      .post(`/api/orders/${orderId}/ecpay/checkout`)
      .set('Authorization', `Bearer ${token}`);
}

describe('ECPay CheckMacValue', () => {
  it('should match the official SHA256 test vector', () => {
    const params = {
      MerchantID: '3002607',
      MerchantTradeNo: 'Test1234567890',
      MerchantTradeDate: '2025/01/01 12:00:00',
      PaymentType: 'aio',
      TotalAmount: '100',
      TradeDesc: '測試',
      ItemName: '測試商品',
      ReturnURL: 'https://example.com/notify',
      ChoosePayment: 'ALL',
      EncryptType: '1',
    };
    expect(ecpay.generateCheckMacValue(params, HASH_KEY, HASH_IV))
        .toBe('291CBA324D31FB5A4BBBFDF2CFE5D32598524753AFD4959C3BF590C5B2F57FB2');
  });

  it('should encode space, ~ and \' like PHP urlencode', () => {
    expect(ecpay.ecpayUrlEncode('a b~c\'d(e)*!-_.')).toBe('a+b%7ec%27d(e)*!-_.');
  });

  it('should verify and reject CheckMacValue', () => {
    const params = {MerchantID: '3002607', TradeStatus: '1'};
    params.CheckMacValue =
      ecpay.generateCheckMacValue(params, HASH_KEY, HASH_IV);
    expect(ecpay.verifyCheckMacValue(params, HASH_KEY, HASH_IV)).toBe(true);
    expect(ecpay.verifyCheckMacValue({...params, TradeStatus: '0'}, HASH_KEY, HASH_IV)).toBe(false);
    expect(ecpay.verifyCheckMacValue({...params, CheckMacValue: 'abc'}, HASH_KEY, HASH_IV)).toBe(false);
  });
});

describe('ECPay helpers', () => {
  it('should format MerchantTradeDate in UTC+8', () => {
    expect(ecpay.formatMerchantTradeDate(new Date('2026-12-21T16:05:09Z'))).toBe('2026/12/22 00:05:09');
  });

  it('should generate unique alphanumeric MerchantTradeNo within 20 chars', () => {
    const a = ecpay.generateMerchantTradeNo();
    const b = ecpay.generateMerchantTradeNo();
    expect(a).toMatch(/^[A-Za-z0-9]{1,20}$/);
    expect(a).not.toBe(b);
  });

  it('should build ItemName without # inside names and within 200 chars', () => {
    const name = ecpay.buildItemName([
      {product_name: '<b>玫瑰#花束</b>', quantity: 2},
      {product_name: '百合', quantity: 1},
    ]);
    expect(name).toBe('玫瑰 花束 x 2#百合 x 1');

    const long = ecpay.buildItemName(Array.from({length: 50}, () => ({product_name: '很長的商品名稱', quantity: 1})));
    expect(Array.from(long).length).toBeLessThanOrEqual(200);
    expect(long.endsWith('#')).toBe(false);
  });
});

describe('ECPay checkout API', () => {
  let token;
  let order;

  beforeAll(async () => {
    ({token} = await registerUser());
    order = await createPendingOrder(token);
  });

  it('should return AioCheckOut form fields with a valid CheckMacValue', async () => {
    const res = await checkout(token, order.id);

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data.action).toBe('https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5');

    const {fields} = res.body.data;
    expect(fields).toMatchObject({
      MerchantID: '3002607',
      PaymentType: 'aio',
      TotalAmount: String(order.total_amount),
      ChoosePayment: 'ALL',
      EncryptType: '1',
      ReturnURL: 'http://localhost:3001/ecpay/notify',
      OrderResultURL: 'http://localhost:3001/ecpay/result',
      ClientBackURL: `http://localhost:3001/orders/${order.id}`,
      CustomField1: order.id,
    });
    expect(fields.MerchantTradeDate).toMatch(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(ecpay.verifyCheckMacValue(fields, HASH_KEY, HASH_IV)).toBe(true);

    const tx = db.prepare('SELECT * FROM ecpay_transactions WHERE merchant_trade_no = ?').get(fields.MerchantTradeNo);
    expect(tx).toMatchObject({order_id: order.id, status: 'pending'});
  });

  it('should create a new MerchantTradeNo on each checkout', async () => {
    const first = await checkout(token, order.id);
    const second = await checkout(token, order.id);
    expect(first.body.data.fields.MerchantTradeNo)
        .not.toBe(second.body.data.fields.MerchantTradeNo);
  });

  it('should return 404 for another user\'s order', async () => {
    const other = await registerUser();
    const res = await checkout(other.token, order.id);
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error', 'NOT_FOUND');
  });

  it('should return 400 when order is not pending', async () => {
    const paidOrder = await createPendingOrder(token);
    await request(app)
        .patch(`/api/orders/${paidOrder.id}/pay`)
        .set('Authorization', `Bearer ${token}`)
        .send({action: 'success'});
    const res = await checkout(token, paidOrder.id);
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error', 'INVALID_STATUS');
  });

  it('should require auth', async () => {
    const res = await request(app).post(`/api/orders/${order.id}/ecpay/checkout`);
    expect(res.status).toBe(401);
  });
});

describe('ECPay payment query', () => {
  let token;

  beforeAll(async () => {
    ({token} = await registerUser());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    ecpayPayment.resetRateLimitState();
  });

  async function setup() {
    const order = await createPendingOrder(token);
    const res = await checkout(token, order.id);
    return {order, merchantTradeNo: res.body.data.fields.MerchantTradeNo};
  }

  function query(orderId) {
    return request(app)
        .post(`/api/orders/${orderId}/ecpay/query`)
        .set('Authorization', `Bearer ${token}`);
  }

  it('should mark order paid when TradeStatus is 1 and amount matches', async () => {
    const {order, merchantTradeNo} = await setup();
    const fetchSpy = mockQueryResponse(signedQueryResponse({
      MerchantTradeNo: merchantTradeNo, TradeNo: '2412220000000001', TradeAmt: String(order.total_amount),
      PaymentDate: '2026/12/22 10:00:00', PaymentType: 'Credit_CreditCard', TradeDate: '2026/12/22 09:59:00',
      TradeStatus: '1', ItemName: 'x',
    }));

    const res = await query(order.id);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data.status).toBe('paid');
    expect(res.body.data.payment_result).toBe('success');
    expect(res.body.data.payment).toMatchObject({status: 'paid', trade_status: '1', payment_type: 'Credit_CreditCard'});

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://payment-stage.ecpay.com.tw/Cashier/QueryTradeInfo/V5');
    const sent = Object.fromEntries(new URLSearchParams(init.body));
    expect(sent.MerchantTradeNo).toBe(merchantTradeNo);
    expect(sent.TimeStamp).toMatch(/^\d{10}$/);
    expect(ecpay.verifyCheckMacValue(sent, HASH_KEY, HASH_IV)).toBe(true);
  });

  it('should keep order pending when TradeStatus is 0', async () => {
    const {order, merchantTradeNo} = await setup();
    mockQueryResponse(signedQueryResponse({MerchantTradeNo: merchantTradeNo, TradeAmt: String(order.total_amount), TradeStatus: '0'}));

    const res = await query(order.id);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('pending');
    expect(res.body.data.payment_result).toBe('pending');
  });

  it('should fail the transaction but keep order pending when TradeStatus is 10200095', async () => {
    const {order, merchantTradeNo} = await setup();
    mockQueryResponse(signedQueryResponse({MerchantTradeNo: merchantTradeNo, TradeAmt: String(order.total_amount), TradeStatus: '10200095'}));

    const res = await query(order.id);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('pending');
    expect(res.body.data.payment).toMatchObject({status: 'failed'});
    expect(res.body.data.payment_result).toBe('failed');

    const retry = await checkout(token, order.id);
    expect(retry.status).toBe(201);
  });

  it('should not mark paid when TradeAmt does not match', async () => {
    const {order, merchantTradeNo} = await setup();
    mockQueryResponse(signedQueryResponse({MerchantTradeNo: merchantTradeNo, TradeAmt: '1', TradeStatus: '1'}));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await query(order.id);

    expect(res.body.data.status).toBe('pending');
  });

  it('should reject a response with invalid CheckMacValue', async () => {
    const {order, merchantTradeNo} = await setup();
    const body = signedQueryResponse({MerchantTradeNo: merchantTradeNo, TradeAmt: String(order.total_amount), TradeStatus: '0'})
        .replace('TradeStatus=0', 'TradeStatus=1');
    mockQueryResponse(body);

    const res = await query(order.id);

    expect(res.status).toBe(502);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body).toHaveProperty('error', 'ECPAY_INVALID_CHECKMAC');
    const dbOrder = db.prepare('SELECT status FROM orders WHERE id = ?').get(order.id);
    expect(dbOrder.status).toBe('pending');
  });

  it('should return 429 when ECPay responds 403', async () => {
    const {order} = await setup();
    mockQueryResponse('Forbidden', 403);

    const res = await query(order.id);

    expect(res.status).toBe(429);
    expect(res.body).toHaveProperty('error', 'ECPAY_RATE_LIMITED');
  });

  it('should not call ECPay again within the throttle window', async () => {
    const {order, merchantTradeNo} = await setup();
    const fetchSpy = mockQueryResponse(signedQueryResponse({MerchantTradeNo: merchantTradeNo, TradeAmt: String(order.total_amount), TradeStatus: '0'}));

    await query(order.id);
    const res = await query(order.id);

    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('should stop calling ECPay for 30 minutes after a 403', async () => {
    const first = await setup();
    const second = await setup();
    const fetchSpy = mockQueryResponse('Forbidden', 403);

    await query(first.order.id);
    const res = await query(second.order.id);

    expect(res.status).toBe(429);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('should throttle retries even when the query failed', async () => {
    const {order} = await setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const first = await query(order.id);
    const second = await query(order.id);

    expect(first.status).toBe(502);
    expect(first.body.message).not.toContain('network down');
    expect(second.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('should reject a signed response for a different MerchantTradeNo', async () => {
    const {order} = await setup();
    mockQueryResponse(signedQueryResponse({MerchantTradeNo: 'OTHERTRADE01', TradeAmt: String(order.total_amount), TradeStatus: '1'}));

    const res = await query(order.id);

    expect(res.status).toBe(502);
    expect(res.body).toHaveProperty('error', 'ECPAY_MISMATCH');
  });

  it('should mark order paid when an older pending transaction was paid', async () => {
    const {order, merchantTradeNo: older} = await setup();
    const newerRes = await checkout(token, order.id);
    const newer = newerRes.body.data.fields.MerchantTradeNo;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const sentNo = new URLSearchParams(init.body).get('MerchantTradeNo');
      const status = sentNo === older ? '1' : '0';
      return new Response(signedQueryResponse({
        MerchantTradeNo: sentNo,
        TradeAmt: String(order.total_amount),
        TradeStatus: status,
      }));
    });

    const res = await query(order.id);

    expect(res.body.data.status).toBe('paid');
    expect(res.body.data.payment_result).toBe('success');
    const sentNos = fetchSpy.mock.calls.map(([, init]) => new URLSearchParams(init.body).get('MerchantTradeNo'));
    expect(sentNos).toEqual([older]);
    expect(newer).not.toBe(older);
  });

  it('should include the latest payment summary in order detail', async () => {
    const {order, merchantTradeNo} = await setup();
    const res = await request(app).get(`/api/orders/${order.id}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.payment).toMatchObject({merchant_trade_no: merchantTradeNo, status: 'pending'});
  });

  it('should require auth', async () => {
    const {order} = await setup();
    const res = await request(app).post(`/api/orders/${order.id}/ecpay/query`);
    expect(res.status).toBe(401);
  });

  it('should return 404 when no ECPay transaction exists', async () => {
    const order = await createPendingOrder(token);
    const res = await query(order.id);
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error', 'NOT_FOUND');
  });
});

describe('ECPay callbacks', () => {
  let token;

  beforeAll(async () => {
    ({token} = await registerUser());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    ecpayPayment.resetRateLimitState();
  });

  it('should query and redirect to order page on OrderResultURL', async () => {
    const order = await createPendingOrder(token);
    const co = await checkout(token, order.id);
    const merchantTradeNo = co.body.data.fields.MerchantTradeNo;
    mockQueryResponse(signedQueryResponse({MerchantTradeNo: merchantTradeNo, TradeAmt: String(order.total_amount), TradeStatus: '1'}));

    // 即使 POST 內容宣稱失敗，也以查詢結果為準
    const res = await request(app)
        .post('/ecpay/result')
        .type('form')
        .send({MerchantTradeNo: merchantTradeNo, RtnCode: '0'});

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/orders/${order.id}?payment=success`);
  });

  it('should redirect to pending when the query fails', async () => {
    const order = await createPendingOrder(token);
    const co = await checkout(token, order.id);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app)
        .post('/ecpay/result')
        .type('form')
        .send({MerchantTradeNo: co.body.data.fields.MerchantTradeNo});

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/orders/${order.id}?payment=pending`);
  });

  it('should redirect to /orders for unknown MerchantTradeNo', async () => {
    const res = await request(app).post('/ecpay/result').type('form').send({MerchantTradeNo: 'UNKNOWN123'});
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/orders');
  });

  it('should answer 1|OK on ReturnURL', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).post('/ecpay/notify').type('form').send({MerchantTradeNo: 'X', CheckMacValue: 'bad'});
    expect(res.status).toBe(200);
    expect(res.text).toBe('1|OK');
  });
});
