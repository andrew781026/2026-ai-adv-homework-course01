// 綠界付款導轉：攔截送往綠界的表單，驗證欄位與 CheckMacValue，不在 CI 連線真正的綠界。
// 查詢 API 與 OrderResultURL / ReturnURL 的行為由 tests/ecpay.test.js 覆蓋。
const { test, expect, expectPage, snap, register, placeOrder } = require('./fixtures');
const { verifyCheckMacValue } = require('../src/services/ecpay');

const ECPAY_CHECKOUT = 'https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5';
const HASH_KEY = 'pwFHCqoQZGmho4w6';
const HASH_IV = 'EkRm7iFT261dpevs';

async function interceptEcpay(page) {
  const submissions = [];
  await page.route('https://payment-stage.ecpay.com.tw/**', async (route) => {
    const request = route.request();
    const fields = Object.fromEntries(new URLSearchParams(request.postData() || ''));
    submissions.push({ url: request.url(), method: request.method(), fields });
    await route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><title>模擬綠界付款頁</title></head>
        <body style="font-family: sans-serif; padding: 40px;">
          <h1>模擬綠界付款頁（E2E）</h1>
          <p>已收到付款請求，金額 NT$ ${Number(fields.TotalAmount || 0).toLocaleString()}</p>
          <p>付款方式：${fields.ChoosePayment || ''}</p>
        </body></html>`
    });
  });
  return submissions;
}

test.describe('綠界付款導轉', () => {
  test('前往綠界付款會送出正確且已簽章的 AIO 表單', async ({ page, baseURL }, testInfo) => {
    const submissions = await interceptEcpay(page);
    await register(page, { name: '綠界測試會員' });
    const orderUrl = await placeOrder(page, { quantity: 2 });
    const orderId = orderUrl.split('/').pop();

    const totalText = await page.locator('tfoot td').last().textContent();
    const totalAmount = totalText.replace(/[^\d]/g, '');

    await snap(page, testInfo, 'order-before-ecpay');
    await page.getByRole('button', { name: '前往綠界付款' }).click();
    await page.waitForURL(ECPAY_CHECKOUT);
    await expect(page.getByRole('heading', { name: '模擬綠界付款頁（E2E）' })).toBeVisible();
    await expectPage(page, 'ecpay-mock-checkout.png');

    expect(submissions).toHaveLength(1);
    const { method, fields } = submissions[0];
    expect(method).toBe('POST');
    expect(fields).toMatchObject({
      MerchantID: '3002607',
      PaymentType: 'aio',
      TotalAmount: totalAmount,
      ChoosePayment: 'ALL',
      EncryptType: '1',
      ReturnURL: `${baseURL}/ecpay/notify`,
      OrderResultURL: `${baseURL}/ecpay/result`,
      ClientBackURL: `${baseURL}/orders/${orderId}`,
      CustomField1: orderId
    });
    expect(fields.MerchantTradeNo).toMatch(/^[A-Za-z0-9]{1,20}$/);
    expect(fields.MerchantTradeDate).toMatch(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(fields.ItemName).toMatch(/ x 2$/);
    expect(verifyCheckMacValue(fields, HASH_KEY, HASH_IV)).toBe(true);
    await testInfo.attach('ecpay-form-fields.json', {
      body: JSON.stringify({ ...fields, CheckMacValue: '(verified)' }, null, 2),
      contentType: 'application/json'
    });
  });

  test('重新付款會產生新的 MerchantTradeNo', async ({ page }) => {
    const submissions = await interceptEcpay(page);
    await register(page, { name: '重新付款會員' });
    const orderUrl = await placeOrder(page);

    await page.getByRole('button', { name: '前往綠界付款' }).click();
    await page.waitForURL(ECPAY_CHECKOUT);
    await page.goto(orderUrl);
    await page.getByRole('button', { name: '前往綠界付款' }).click();
    await page.waitForURL(ECPAY_CHECKOUT);

    expect(submissions).toHaveLength(2);
    expect(submissions[0].fields.MerchantTradeNo).not.toBe(submissions[1].fields.MerchantTradeNo);
  });

  test('訂單頁顯示最近一筆綠界交易', async ({ page }, testInfo) => {
    await interceptEcpay(page);
    await register(page, { name: '交易紀錄會員' });
    const orderUrl = await placeOrder(page);
    await page.getByRole('button', { name: '前往綠界付款' }).click();
    await page.waitForURL(ECPAY_CHECKOUT);

    await page.goto(orderUrl);
    await expect(page.getByRole('button', { name: '重新查詢付款狀態' })).toBeVisible();
    await snap(page, testInfo, 'order-after-ecpay-redirect');
  });
});
