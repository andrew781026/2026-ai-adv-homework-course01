// 權限導向：頁面權限只在前端檢查，這裡確認各種未授權情境都會被導走。
const { test, expect, register, snap } = require('./fixtures');

test.describe('權限導向', () => {
  test('未登入進結帳頁會導向登入並帶 redirect', async ({ page }, testInfo) => {
    await page.goto('/checkout');
    await page.waitForURL(/\/login\?redirect=%2Fcheckout$/);
    await expect(page.getByRole('button', { name: '登入' }).first()).toBeVisible();
    await snap(page, testInfo, 'checkout-redirect-to-login');
  });

  test('未登入進我的訂單會導向登入', async ({ page }) => {
    await page.goto('/orders');
    await page.waitForURL(/\/login\?redirect=%2Forders$/);
  });

  test('一般會員進後台會被導向登入頁', async ({ page }, testInfo) => {
    await register(page, { name: '一般會員' });
    await page.goto('/admin/products');
    await page.waitForURL(/\/login$/);
    await snap(page, testInfo, 'member-blocked-from-admin');
  });

  test('token 失效時 API 401 會清除登入並導向登入頁', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('flower_token', 'invalid-token');
      localStorage.setItem('flower_user', JSON.stringify({ name: '失效使用者', role: 'user' }));
    });
    await page.goto('/orders');
    await page.waitForURL(/\/login/);
    expect(await page.evaluate(() => localStorage.getItem('flower_token'))).toBeNull();
  });
});
