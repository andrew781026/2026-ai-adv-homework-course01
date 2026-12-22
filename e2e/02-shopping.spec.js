// 前台購物流程：訪客加入購物車 → 結帳時註冊 → 下單 → 模擬付款 → 我的訂單。
const { test, expect, expectPage, snap, register, waitForVue, fillCheckoutForm } = require('./fixtures');

test.describe('前台購物流程', () => {
  test('訪客購物到會員下單並完成模擬付款', async ({ page }, testInfo) => {
    await test.step('首頁商品列表', async () => {
      await page.goto('/');
      await expect(page.locator('#products h3').first()).toBeVisible();
      await expectPage(page, 'home.png');
    });

    let productName;
    await test.step('商品詳情並加入購物車', async () => {
      const firstCard = page.locator('#products h3').first();
      productName = (await firstCard.textContent()).trim();
      await firstCard.click();
      await page.waitForURL(/\/products\/[0-9a-f-]{36}$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(productName);
      await expectPage(page, 'product-detail.png');

      await page.getByRole('button', { name: '+' }).click();
      await page.getByRole('button', { name: '加入購物車' }).click();
      await expect(page.locator('#notification-toast')).toContainText('已加入購物車');
      await expect(page.locator('#cart-badge')).toHaveText('1');
    });

    await test.step('購物車調整數量', async () => {
      await page.goto('/cart');
      await expect(page.getByText(productName)).toBeVisible();
      await expect(page.locator('span', { hasText: /^\s*2\s*$/ }).first()).toBeVisible();
      await page.getByRole('button', { name: '+' }).first().click();
      await expect(page.locator('span', { hasText: /^\s*3\s*$/ }).first()).toBeVisible();
      await expectPage(page, 'cart.png');
    });

    await test.step('未登入結帳導向登入並註冊', async () => {
      await page.getByRole('button', { name: '前往結帳' }).click();
      await page.waitForURL(/\/login\?redirect=/);
      await waitForVue(page);
      await snap(page, testInfo, 'login-before-checkout');
      await register(page, { name: '花漾會員', redirect: '/checkout' });
    });

    await test.step('登入後改用會員購物車（訪客購物車不合併），結帳頁導回空的購物車', async () => {
      await page.waitForURL(/\/cart$/);
      await waitForVue(page);
      await expect(page.getByText('購物車是空的')).toBeVisible();
      await snap(page, testInfo, 'member-cart-empty-after-login');
      await page.goto('/');
      await page.locator('#products').getByRole('button', { name: '加入購物車' }).first().click();
      await expect(page.locator('#notification-toast')).toContainText('已加入購物車');
    });

    await test.step('填寫收件資料並送出訂單', async () => {
      await page.goto('/checkout');
      await expect(page.getByText(productName)).toBeVisible();
      await fillCheckoutForm(page);
      await expectPage(page, 'checkout.png');
      await page.getByRole('button', { name: '確認送出訂單' }).click();
      await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
    });

    await test.step('訂單詳情與模擬付款成功', async () => {
      await expect(page.getByText('待付款')).toBeVisible();
      await expect(page.getByRole('button', { name: '前往綠界付款' })).toBeVisible();
      await expectPage(page, 'order-detail-pending.png');

      await page.getByRole('button', { name: '模擬付款成功' }).click();
      await expect(page.getByText('付款成功！感謝您的購買。')).toBeVisible();
      await expect(page.getByText('已付款')).toBeVisible();
      await expectPage(page, 'order-detail-paid.png');
    });

    await test.step('我的訂單顯示已付款', async () => {
      await page.goto('/orders');
      await expect(page.getByText('已付款').first()).toBeVisible();
      await snap(page, testInfo, 'my-orders');
    });
  });
});
