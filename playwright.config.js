// Playwright E2E 設定：每個測試都錄影、截圖，並以 toHaveScreenshot 做視覺回歸比對。
// 視覺基準圖只在 Linux（CI 或 npm run test:e2e:docker）產生；macOS 本機請用 npm run test:e2e（忽略比對）。
const path = require('path');
const { defineConfig, devices } = require('@playwright/test');

const PORT = Number(process.env.E2E_PORT || 3100);
const BASE_URL = `http://localhost:${PORT}`;
const isCI = !!process.env.CI;

module.exports = defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.js',
  outputDir: 'test-results',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',

  // 所有測試共用同一個 SQLite 檔，序列執行確保畫面與資料可重現
  fullyParallel: false,
  workers: 1,
  retries: isCI ? 1 : 0,
  forbidOnly: isCI,
  timeout: 60 * 1000,
  globalTimeout: 15 * 60 * 1000,

  expect: {
    timeout: 10 * 1000,
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
      animations: 'disabled',
      caret: 'hide'
    }
  },

  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'playwright-results.json' }],
    ...(isCI ? [['github']] : [])
  ],

  use: {
    baseURL: BASE_URL,
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    viewport: { width: 1280, height: 800 },
    video: 'on',
    screenshot: 'on',
    trace: 'retain-on-failure'
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }
  ],

  webServer: {
    command: 'node e2e/reset-db.js && npm run css:build && node server.js',
    url: BASE_URL,
    reuseExistingServer: !isCI,
    timeout: 120 * 1000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      PORT: String(PORT),
      BASE_URL,
      FRONTEND_URL: BASE_URL,
      DB_PATH: path.join(__dirname, 'e2e', '.tmp', 'e2e.sqlite'),
      JWT_SECRET: 'e2e-test-secret',
      ADMIN_EMAIL: 'admin@hexschool.com',
      ADMIN_PASSWORD: '12345678',
      // 綠界公開測試帳號（https://developers.ecpay.com.tw/2856.md），E2E 只攔截表單，不會真的連線
      ECPAY_MERCHANT_ID: '3002607',
      ECPAY_HASH_KEY: 'pwFHCqoQZGmho4w6',
      ECPAY_HASH_IV: 'EkRm7iFT261dpevs',
      ECPAY_ENV: 'staging'
    }
  }
});
