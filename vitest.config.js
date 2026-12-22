import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    // 只收 tests/，避免撿到 e2e/ 的 Playwright spec
    include: ['tests/**/*.test.js'],
    fileParallelism: false,
    sequence: {
      files: [
        'tests/auth.test.js',
        'tests/products.test.js',
        'tests/cart.test.js',
        'tests/orders.test.js',
        'tests/adminProducts.test.js',
        'tests/adminOrders.test.js',
        'tests/ecpay.test.js',
      ],
    },
    hookTimeout: 10000,
  },
});
