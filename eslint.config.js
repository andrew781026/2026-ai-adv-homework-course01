// ESLint 10 flat config：ESLint 建議規則 + Google JavaScript Style（eslint-config-google）。
//
// eslint-config-google 0.14.0 是為舊版 ESLint 寫的，這裡在載入時轉換：
// - ESLint 核心仍有的規則：照原樣使用
// - 排版規則（ESLint 已移交給 @stylistic）：改用同名的 @stylistic/* 規則
// - 改名的規則：func-call-spacing → @stylistic/function-call-spacing、
//   no-new-object → no-object-constructor、no-new-symbol → no-new-native-nonconstructor
// - 已移除的規則：require-jsdoc、valid-jsdoc（ESLint 9 起移除，不另外導入 JSDoc 檢查）
const js = require('@eslint/js');
const globals = require('globals');
const stylistic = require('@stylistic/eslint-plugin');
const google = require('eslint-config-google');
const {builtinRules} = require('eslint/use-at-your-own-risk');

const RENAMED = {
  'func-call-spacing': '@stylistic/function-call-spacing',
  'no-new-object': 'no-object-constructor',
  'no-new-symbol': 'no-new-native-nonconstructor',
};
const REMOVED = new Set(['require-jsdoc', 'valid-jsdoc']);

// @stylistic 的部分選項格式與舊版核心規則不同
function adaptStylisticOptions(name, setting) {
  if (name === 'quotes' && Array.isArray(setting)) {
    return setting.map((opt) =>
      opt && typeof opt === 'object' && opt.allowTemplateLiterals === true ?
        {...opt, allowTemplateLiterals: 'always'} :
        opt,
    );
  }
  return setting;
}

function convertGoogleRules(rules) {
  const converted = {};
  for (const [name, setting] of Object.entries(rules)) {
    if (REMOVED.has(name)) continue;
    if (RENAMED[name]) {
      converted[RENAMED[name]] = setting;
    } else if (
      builtinRules.has(name) && !builtinRules.get(name).meta.deprecated
    ) {
      converted[name] = setting;
    } else if (stylistic.rules[name]) {
      converted[`@stylistic/${name}`] = adaptStylisticOptions(name, setting);
    } else {
      throw new Error(`eslint-config-google 的規則 ${name} 無法對應，請更新 eslint.config.js`);
    }
  }
  return converted;
}

// 前端 public/js 不經打包，以 <script> 依序載入，彼此靠全域變數溝通
const FRONTEND_GLOBALS = {
  Vue: 'readonly',
  Auth: 'writable',
  apiFetch: 'writable',
  Notification: 'writable',
};

module.exports = [
  {
    ignores: [
      'node_modules/**',
      'public/css/**',
      'public/stylesheets/**',
      'playwright-report/**',
      'test-results/**',
      'blob-report/**',
      'coverage/**',
      'e2e/.tmp/**',
      'e2e/__screenshots__/**',
      'openapi.json',
    ],
  },

  js.configs.recommended,

  {
    plugins: {'@stylistic': stylistic},
    rules: {
      ...convertGoogleRules(google.rules),
      // 底線開頭的參數代表刻意不使用（例如 errorHandler 的 _next）
      'no-unused-vars': ['error', {args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none'}],
      // 維持 Google 的 80 字元，但不計中文訊息字串、SQL template literal、正規表達式與註解（含 @openapi YAML）
      '@stylistic/max-len': ['error', {
        code: 80,
        tabWidth: 2,
        ignoreUrls: true,
        ignoreStrings: true,
        ignoreTemplateLiterals: true,
        ignoreRegExpLiterals: true,
        ignoreComments: true,
      }],
      // express.Router() 是工廠函式，不是建構子
      'new-cap': ['error', {capIsNewExceptions: ['Router']}],
    },
  },

  // 後端、測試、設定檔：Node.js + CommonJS
  {
    files: ['**/*.js'],
    ignores: ['public/js/**'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'commonjs',
      globals: {...globals.node},
    },
  },

  // vitest.config.js 使用 ESM
  {
    files: ['vitest.config.js'],
    languageOptions: {sourceType: 'module'},
  },

  // Vitest（globals: true）
  {
    files: ['tests/**/*.js'],
    languageOptions: {globals: {...globals.vitest}},
  },

  // Playwright：page.evaluate / waitForFunction 的 callback 在瀏覽器中執行
  {
    files: ['e2e/**/*.js'],
    languageOptions: {globals: {...globals.node, ...globals.browser}},
  },

  // 前端：瀏覽器 script，不可使用 import / require
  {
    files: ['public/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'script',
      globals: {...globals.browser, ...FRONTEND_GLOBALS},
    },
    rules: {
      // auth.js / api.js / notification.js 刻意定義全域變數給其他 script 使用（以 /* exported */ 標註）
      'no-redeclare': ['error', {builtinGlobals: false}],
      'no-restricted-syntax': [
        'error',
        {selector: 'ImportDeclaration', message: 'public/js 不經打包，不可使用 import。'},
        {selector: 'CallExpression[callee.name=\'require\']', message: 'public/js 不經打包，不可使用 require。'},
      ],
    },
  },
];
