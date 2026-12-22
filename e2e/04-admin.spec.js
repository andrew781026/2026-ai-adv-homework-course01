// 後台管理：商品新增 / 編輯 / 刪除、訂單狀態篩選與詳情。
const { test, expect, expectPage, snap, settle, installOfflineRoutes, loginAsAdmin, register, placeOrder } = require('./fixtures');

function field(page, label) {
  return page.locator(`label:has-text("${label}") + input, label:has-text("${label}") + textarea`);
}

test.describe('後台管理', () => {
  test('商品新增、編輯與刪除', async ({ page }, testInfo) => {
    const name = `E2E 測試花束 ${Date.now()}`;

    await test.step('商品列表', async () => {
      await loginAsAdmin(page);
      await page.waitForURL('/admin/products');
      await expect(page.getByRole('heading', { name: '商品管理' })).toBeVisible();
      await expect(page.locator('tbody tr').first()).toBeVisible();
      await expectPage(page, 'admin-products.png');
    });

    await test.step('新增商品', async () => {
      await page.getByRole('button', { name: '+ 新增商品' }).click();
      await field(page, '商品名稱').fill(name);
      await field(page, '商品描述').fill('E2E 自動化測試建立的商品');
      await field(page, '價格').fill('1234');
      await field(page, '庫存').fill('5');
      await snap(page, testInfo, 'admin-product-form');
      await page.getByRole('button', { name: '儲存' }).click();
      await expect(page.locator('#notification-toast')).toContainText('商品已新增');
      await expect(page.locator('tr', { hasText: name })).toContainText('1,234');
    });

    await test.step('編輯商品', async () => {
      await page.locator('tr', { hasText: name }).getByRole('button', { name: '編輯' }).click();
      await field(page, '價格').fill('999');
      await page.getByRole('button', { name: '儲存' }).click();
      await expect(page.locator('#notification-toast')).toContainText('商品已更新');
      await expect(page.locator('tr', { hasText: name })).toContainText('999');
    });

    await test.step('刪除商品', async () => {
      await page.locator('tr', { hasText: name }).getByRole('button', { name: '刪除' }).click();
      await page.getByRole('button', { name: '確認刪除' }).click();
      await expect(page.locator('#notification-toast')).toContainText('商品已刪除');
      await expect(page.locator('tr', { hasText: name })).toHaveCount(0);
    });
  });

  test('訂單列表篩選與詳情', async ({ page, browser, baseURL }, testInfo) => {
    await test.step('準備一筆待付款訂單', async () => {
      const context = await browser.newContext({ baseURL, locale: 'zh-TW', timezoneId: 'Asia/Taipei' });
      const shopper = await context.newPage();
      await installOfflineRoutes(shopper);
      await register(shopper, { name: '後台訂單會員' });
      await placeOrder(shopper);
      await shopper.unrouteAll({ behavior: 'ignoreErrors' });
      await context.close();
    });

    await test.step('訂單列表', async () => {
      await loginAsAdmin(page);
      await page.goto('/admin/orders');
      await expect(page.getByRole('heading', { name: '訂單管理' })).toBeVisible();
      await expect(page.locator('tbody tr', { hasText: '王小花' }).first()).toBeVisible();
      await snap(page, testInfo, 'admin-orders');
    });

    await test.step('依狀態篩選', async () => {
      await page.locator('select').selectOption('pending');
      await expect(page.locator('tbody tr').first()).toContainText('待付款');
      const statuses = await page.locator('tbody tr td:nth-child(4)').allTextContents();
      for (const s of statuses) expect(s.trim()).toBe('待付款');
      // 訂單數量會隨測試與重試增加，只比對不受資料量影響的標題與篩選列
      await settle(page);
      await expect(page.getByRole('heading', { name: '訂單管理' }).locator('..')).toHaveScreenshot('admin-orders-toolbar.png');
    });

    await test.step('訂單詳情', async () => {
      await page.locator('tbody tr').first().click();
      await expect(page.getByText('商品名稱').last()).toBeVisible();
      await snap(page, testInfo, 'admin-order-detail');
    });
  });
});
