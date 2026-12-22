// E2E 共用 fixture 與輔助函式。
// - 自動把 Unsplash 商品圖換成固定的本地圖片，避免外部圖片讓視覺比對不穩定
// - snap()：把全頁截圖附加到 HTML report，供人工審核每個關鍵步驟
// - expectPage()：等畫面穩定後做視覺回歸比對（遮罩動態內容）
const path = require('path');
const base = require('@playwright/test');

const PLACEHOLDER_IMAGE = path.join(__dirname, 'fixtures', 'placeholder.png');

const ADMIN = { email: 'admin@hexschool.com', password: '12345678' };

const VUE_BUNDLE = require.resolve('vue/dist/vue.global.prod.js');

// E2E 不依賴外部網路：外部資源卡住會讓 load 事件不觸發，也會讓視覺比對不穩定
// - unpkg 的 Vue → 本地 node_modules/vue（devDependency，版本由 lockfile 固定）
// - Google Fonts → 空 CSS，使用系統字型（CI 映像的字型固定）
// - Unsplash 商品圖 → 固定的 placeholder
async function installOfflineRoutes(target) {
  await target.route('https://unpkg.com/vue@3/**', (route) =>
    route.fulfill({ path: VUE_BUNDLE, contentType: 'application/javascript' })
  );
  await target.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ body: '', contentType: 'text/css' })
  );
  await target.route('https://fonts.gstatic.com/**', (route) => route.abort());
  await target.route('https://images.unsplash.com/**', (route) =>
    route.fulfill({ path: PLACEHOLDER_IMAGE, contentType: 'image/png' })
  );
}

const test = base.test.extend({
  page: async ({ page }, use) => {
    await installOfflineRoutes(page);
    // 頁面用 Vue in-DOM template：掛載前 v-if / v-else 的元素會同時存在，所以每次導頁都等 Vue 掛載完成
    const originalGoto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await originalGoto(url, options);
      await waitForVue(page);
      return response;
    };
    await use(page);
    // 結束時移除攔截，避免尚未完成的 route handler 卡住 context 關閉
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

const { expect } = base;

let uniqueCounter = 0;
function uniqueEmail(prefix = 'e2e') {
  uniqueCounter += 1;
  return `${prefix}-${Date.now()}-${uniqueCounter}@example.com`;
}

async function waitForVue(page) {
  // 用固定間隔輪詢：預設的 requestAnimationFrame 在 headless 沒有重繪時可能不會觸發
  await page.waitForFunction(() => {
    const el = document.getElementById('app');
    return !el || !!el.__vue_app__;
  }, null, { polling: 100 });
}

// 等待網路、字型與 Vue 渲染完成
async function settle(page) {
  await waitForVue(page);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

// 每次都會變動的內容：通知 toast、訂單編號、日期、綠界交易編號
function dynamicMasks(page) {
  return [
    page.locator('#notification-toast'),
    page.locator('[data-e2e-mask]'),
    page.getByText(/ORD-\d{8}-[A-Z0-9]{5}/),
    page.getByText(/\d{4}\/\d{1,2}\/\d{1,2}/),
    page.getByText(/FL[A-Z0-9]{10,18}/)
  ];
}

async function snap(page, testInfo, name) {
  await settle(page);
  const body = await page.screenshot({ fullPage: true });
  await testInfo.attach(name, { body, contentType: 'image/png' });
}

async function expectPage(page, name, options = {}) {
  await settle(page);
  await expect(page).toHaveScreenshot(name, {
    fullPage: true,
    mask: [...dynamicMasks(page), ...(options.mask || [])]
  });
}

async function register(page, { name = 'E2E 測試會員', email = uniqueEmail(), password = 'password123', redirect } = {}) {
  await page.goto(redirect ? `/login?redirect=${encodeURIComponent(redirect)}` : '/login');
  await page.getByRole('button', { name: '註冊' }).first().click();
  await page.getByPlaceholder('請輸入姓名').fill(name);
  await page.getByPlaceholder('請輸入 Email').fill(email);
  await page.getByPlaceholder('至少 6 個字元').fill(password);
  await page.locator('form').getByRole('button', { name: '註冊' }).click();
  await page.waitForURL((url) => url.pathname !== '/login');
  await waitForVue(page);
  return { name, email, password };
}

async function login(page, { email, password }, redirect) {
  await page.goto(redirect ? `/login?redirect=${encodeURIComponent(redirect)}` : '/login');
  await page.getByPlaceholder('請輸入 Email').fill(email);
  await page.getByPlaceholder('請輸入密碼').fill(password);
  await page.locator('form').getByRole('button', { name: '登入' }).click();
  await page.waitForURL((url) => url.pathname !== '/login');
  await waitForVue(page);
}

async function loginAsAdmin(page) {
  await login(page, ADMIN, '/admin/products');
}

// 結帳頁會先顯示載入狀態，購物車資料回來後才渲染表單；等摘要出現再填，並確認值沒有被重新渲染清掉
async function fillCheckoutForm(page) {
  await expect(page.getByText(/ x \d+$/).first()).toBeVisible();
  const fields = [
    ['請輸入收件人姓名', '王小花'],
    ['請輸入 Email', 'flower@example.com'],
    ['請輸入收件地址', '台北市信義區花園路 1 號']
  ];
  for (const [placeholder, value] of fields) {
    await page.getByPlaceholder(placeholder).fill(value);
  }
  for (const [placeholder, value] of fields) {
    await expect(page.getByPlaceholder(placeholder)).toHaveValue(value);
  }
}

// 透過 UI 把第一個商品加入購物車並下單，回傳訂單詳情頁網址
async function placeOrder(page, { quantity = 1 } = {}) {
  await page.goto('/');
  await page.locator('#products').getByRole('button', { name: /加入購物車/ }).first().click();
  await expect(page.locator('#notification-toast')).toContainText('已加入購物車');
  if (quantity > 1) {
    await page.goto('/cart');
    for (let i = 1; i < quantity; i += 1) {
      await page.getByRole('button', { name: '+' }).first().click();
    }
  }
  await page.goto('/checkout');
  await fillCheckoutForm(page);
  await page.getByRole('button', { name: '確認送出訂單' }).click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}/);
  return page.url();
}

module.exports = {
  test,
  installOfflineRoutes,
  expect,
  ADMIN,
  uniqueEmail,
  settle,
  waitForVue,
  snap,
  expectPage,
  register,
  login,
  loginAsAdmin,
  placeOrder,
  fillCheckoutForm
};
