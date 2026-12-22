# 花卉電商 Demo（backend-project）

用 Express + SQLite 寫的花卉電商網站「花漾生活 Flower Life」，包含訪客與會員購物車、訂單與模擬付款，以及後台的商品與訂單管理。後端提供 REST API，同一個 Express 服務也用 EJS 渲染前台與後台頁面，頁面互動由 Vue 3（CDN）處理。

## 技術棧

| 類別 | 技術 |
|------|------|
| Runtime | Node.js（CommonJS） |
| Web 框架 | Express 4.16 |
| 資料庫 | SQLite（better-sqlite3，同步 API） |
| 認證 | JWT（jsonwebtoken，HS256）、bcrypt |
| 樣板 | EJS（無 express-ejs-layouts，自行兩段式渲染） |
| 前端 | Vue 3 global build（unpkg CDN）、原生 `fetch` |
| CSS | Tailwind CSS v4（`@tailwindcss/cli`） |
| API 文件 | swagger-jsdoc（從路由的 `@openapi` 註解產生 `openapi.json`） |
| 測試 | Vitest 2 + supertest |

## 快速開始

```bash
npm install
cp .env.example .env     # 至少要設定 JWT_SECRET
npm start                # 建置 CSS 並啟動 http://localhost:3001
```

第一次啟動會在專案根目錄建立 `database.sqlite`，並寫入管理員帳號（預設 `admin@hexschool.com` / `12345678`）和 8 筆商品。

開發時開兩個終端機：

```bash
npm run dev:css          # Tailwind watch
npm run dev:server       # 啟動 server（不會自動重啟）
```

## 常用指令

| 指令 | 用途 |
|------|------|
| `npm start` | 建置壓縮版 CSS 後啟動 server |
| `npm run dev:server` | 只啟動 server |
| `npm run dev:css` | Tailwind watch 模式，輸出 `public/css/output.css` |
| `npm run css:build` | 建置壓縮版 CSS |
| `npm test` | 執行全部 Vitest 測試 |
| `npm run lint` | ESLint（Google JavaScript Style） |
| `npm run lint:fix` | 自動修正可修正的 lint 問題 |
| `npx vitest run tests/cart.test.js` | 執行單一測試檔 |
| `npx vitest run -t "guest mode"` | 執行名稱符合的測試 |
| `npm run openapi` | 產生 `openapi.json` |
| `npm run test:e2e` | Playwright E2E（本機，忽略視覺比對） |
| `npm run test:e2e:docker` | 在 CI 同款 Linux 映像中跑 E2E（含視覺比對） |
| `npm run test:e2e:report` | 開啟 E2E 報告（錄影、截圖、diff） |

第一次跑 E2E 前先執行 `npx playwright install chromium`。

## 頁面

| 路徑 | 說明 |
|------|------|
| `/` | 商品列表 |
| `/products/:id` | 商品詳情 |
| `/cart` | 購物車（訪客也可用） |
| `/checkout` | 結帳（需登入） |
| `/login` | 登入 / 註冊 |
| `/orders`、`/orders/:id` | 我的訂單、訂單詳情與模擬付款 |
| `/admin/products`、`/admin/orders` | 後台（需 admin） |

## 文件索引

| 文件 | 內容 |
|------|------|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | 目錄結構、啟動流程、路由總覽、認證、資料庫 schema |
| [FEATURES.md](./FEATURES.md) | 各功能的行為、參數、業務邏輯與錯誤碼 |
| [DEVELOPMENT.md](./DEVELOPMENT.md) | 命名規則、新增 API / middleware / 資料表的步驟、環境變數、計畫歸檔流程 |
| [TESTING.md](./TESTING.md) | 測試檔案、執行順序、輔助函式、常見陷阱 |
| [CHANGELOG.md](./CHANGELOG.md) | 更新日誌 |
| [plans/](./plans/) | 開發計畫；完成後移到 `plans/archive/` |

## Claude Code 設定

專案內建 Claude Code 的設定，位於 `.claude/`：

| 路徑 | 內容 |
|------|------|
| `settings.json` | sandbox、權限（禁止 `rm -rf`、`sudo`、`git push`、`git reset --hard`）、hooks |
| `rules/` | API、資料庫、測試、Git commit、安全性規則 |
| `hooks/` | 敏感檔案保護、自動產生 `openapi.json`、compact 後規則提醒；另有 macOS 通知 |
| `agents/` | `code-reviewer`、`security-auditor`、`test-runner`、`debugger` |
| `skills/init-project-docs/` | 初始化這套文件與設定的 skill（`/init-project-docs`） |

修改 hooks 或 agents 後要重新開啟 Claude Code session 才會生效。
