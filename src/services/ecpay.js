// 綠界 ECPay 全方位金流（AIO）工具：CheckMacValue、建單欄位、查詢訂單。
// 規格來源：web_fetch https://developers.ecpay.com.tw/2862.md（產生訂單）、
// 2890.md（查詢訂單）、2858.md（介接注意事項），2026-12-22。
// CheckMacValue 實作取自 ECPay skill guides/13-checkmacvalue.md §Node.js。

const crypto = require('crypto');

const ENDPOINTS = {
  staging: 'https://payment-stage.ecpay.com.tw',
  production: 'https://payment.ecpay.com.tw',
};

class EcpayError extends Error {
  constructor(message, {status = 502, code = 'ECPAY_ERROR'} = {}) {
    super(message);
    this.name = 'EcpayError';
    this.status = status;
    this.code = code;
    this.isOperational = true;
  }
}

function getConfig() {
  // 只有明確設為 production 才連正式環境，其他值（含未設定）一律使用測試環境
  const env = process.env.ECPAY_ENV === 'production' ? 'production' : 'staging';
  const merchantId = process.env.ECPAY_MERCHANT_ID;
  const hashKey = process.env.ECPAY_HASH_KEY;
  const hashIv = process.env.ECPAY_HASH_IV;
  if (!merchantId || !hashKey || !hashIv) {
    throw new EcpayError('綠界金流尚未設定（ECPAY_MERCHANT_ID / ECPAY_HASH_KEY / ECPAY_HASH_IV）', {
      status: 500,
      code: 'ECPAY_NOT_CONFIGURED',
    });
  }
  return {
    merchantId,
    hashKey,
    hashIv,
    baseUrl: (process.env.BASE_URL || 'http://localhost:3001').replace(/\/+$/, ''),
    checkoutUrl: `${ENDPOINTS[env]}/Cashier/AioCheckOut/V5`,
    queryUrl: `${ENDPOINTS[env]}/Cashier/QueryTradeInfo/V5`,
  };
}

// AIO 專用 URL encode：urlencode → 轉小寫 → .NET 字元還原（不可與 AES 的 aesUrlEncode 混用）
function ecpayUrlEncode(source) {
  let encoded = encodeURIComponent(source)
      .replace(/%20/g, '+')
      .replace(/~/g, '%7e')
      .replace(/'/g, '%27');
  encoded = encoded.toLowerCase();
  const replacements = {
    '%2d': '-', '%5f': '_', '%2e': '.', '%21': '!',
    '%2a': '*', '%28': '(', '%29': ')',
  };
  for (const [from, to] of Object.entries(replacements)) {
    encoded = encoded.split(from).join(to);
  }
  return encoded;
}

function generateCheckMacValue(params, hashKey, hashIv) {
  const keys = Object.keys(params)
      .filter((k) => k !== 'CheckMacValue')
      .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const paramStr = keys.map((k) => `${k}=${params[k]}`).join('&');
  const raw = `HashKey=${hashKey}&${paramStr}&HashIV=${hashIv}`;
  return crypto.createHash('sha256').update(ecpayUrlEncode(raw), 'utf8').digest('hex').toUpperCase();
}

function verifyCheckMacValue(params, hashKey, hashIv) {
  const received = Buffer.from(String(params.CheckMacValue || '').toUpperCase());
  const calculated = Buffer.from(
      generateCheckMacValue(params, hashKey, hashIv),
  );
  if (received.length !== calculated.length) return false;
  return crypto.timingSafeEqual(received, calculated);
}

// MerchantTradeDate 必須是台灣時間（UTC+8）yyyy/MM/dd HH:mm:ss
function formatMerchantTradeDate(date = new Date()) {
  const t = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}/${pad(t.getUTCMonth() + 1)}/${pad(t.getUTCDate())} ` +
    `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}`;
}

// MerchantTradeNo：永久唯一、僅英數、最長 20 字元
function generateMerchantTradeNo() {
  const time = Date.now().toString(36).toUpperCase();
  const random = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `FL${time}${random}`.slice(0, 20);
}

function sanitizeText(value) {
  return String(value)
      .replace(/<[^>]*>/g, '')
  // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x1F\x7F]/g, '')
      .replace(/#/g, ' ')
      .trim();
}

// ItemName 超過 400 字元會被截斷並造成 CheckMacValue 不符，這裡依「字元」截到 200
function buildItemName(items, maxChars = 200) {
  const names = items.map((item) => `${sanitizeText(item.product_name)} x ${item.quantity}`);
  let result = names.join('#');
  const chars = Array.from(result);
  if (chars.length > maxChars) {
    result = chars.slice(0, maxChars).join('');
    const lastSep = result.lastIndexOf('#');
    if (lastSep > 0) result = result.slice(0, lastSep);
  }
  return result || '商品';
}

function buildCheckoutFields(order, items, merchantTradeNo, now = new Date()) {
  const config = getConfig();
  const fields = {
    MerchantID: config.merchantId,
    MerchantTradeNo: merchantTradeNo,
    MerchantTradeDate: formatMerchantTradeDate(now),
    PaymentType: 'aio',
    TotalAmount: String(order.total_amount),
    TradeDesc: '花漾生活訂單',
    ItemName: buildItemName(items),
    // ReturnURL 為必填；本機無法接收 Server Notify，付款結果改由 QueryTradeInfo 確認
    ReturnURL: `${config.baseUrl}/ecpay/notify`,
    // OrderResultURL：瀏覽器付款完成後 POST 回本站（ATM / CVS / BARCODE / 銀聯不支援）
    OrderResultURL: `${config.baseUrl}/ecpay/result`,
    // ClientBackURL：「返回商店」按鈕，不帶付款結果
    ClientBackURL: `${config.baseUrl}/orders/${order.id}`,
    ChoosePayment: 'ALL',
    EncryptType: '1',
    CustomField1: order.id,
  };
  fields.CheckMacValue = generateCheckMacValue(
      fields, config.hashKey, config.hashIv,
  );
  return {action: config.checkoutUrl, fields};
}

// 查詢訂單：TimeStamp 為 Unix 秒、3 分鐘內有效；回應為 URL-encoded 字串，必須驗證 CheckMacValue
async function queryTradeInfo(merchantTradeNo) {
  const config = getConfig();
  const params = {
    MerchantID: config.merchantId,
    MerchantTradeNo: merchantTradeNo,
    TimeStamp: String(Math.floor(Date.now() / 1000)),
  };
  params.CheckMacValue = generateCheckMacValue(
      params, config.hashKey, config.hashIv,
  );

  let res;
  try {
    res = await fetch(config.queryUrl, {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    console.error('ECPay QueryTradeInfo 連線失敗:', err.message);
    throw new EcpayError('無法連線至綠界，請稍後再試');
  }

  if (res.status === 403) {
    throw new EcpayError('查詢綠界過於頻繁，請稍後再試', {status: 429, code: 'ECPAY_RATE_LIMITED'});
  }
  if (!res.ok) {
    throw new EcpayError(`綠界查詢失敗（HTTP ${res.status}）`);
  }

  const text = await res.text();
  const result = Object.fromEntries(new URLSearchParams(text.trim()));
  const validCheckMac = result.CheckMacValue &&
    verifyCheckMacValue(result, config.hashKey, config.hashIv);
  if (!validCheckMac) {
    throw new EcpayError('綠界回應的 CheckMacValue 驗證失敗', {code: 'ECPAY_INVALID_CHECKMAC'});
  }
  if (
    result.MerchantTradeNo !== merchantTradeNo ||
    result.MerchantID !== config.merchantId
  ) {
    throw new EcpayError('綠界回應的交易與查詢不符', {code: 'ECPAY_MISMATCH'});
  }
  return result;
}

module.exports = {
  EcpayError,
  getConfig,
  ecpayUrlEncode,
  generateCheckMacValue,
  verifyCheckMacValue,
  formatMerchantTradeDate,
  generateMerchantTradeNo,
  buildItemName,
  buildCheckoutFields,
  queryTradeInfo,
};
