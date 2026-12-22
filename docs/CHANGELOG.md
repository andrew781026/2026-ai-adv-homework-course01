# 更新日誌

格式參考 [Keep a Changelog](https://keepachangelog.com/zh-TW/1.1.0/)。

## [Unreleased]

### Added
- 建立 AI 輔助開發文件：`CLAUDE.md`、`docs/`（README、ARCHITECTURE、DEVELOPMENT、FEATURES、TESTING、CHANGELOG、plans/）
- `.claude/settings.json`：sandbox、權限與 hooks 設定
- `.claude/rules/`：api-design、database、testing、git-commit、security
- `.claude/hooks/`：敏感檔案保護、自動產生 openapi.json、compact 規則提醒、macOS 通知
- `.claude/agents/`：code-reviewer、security-auditor、test-runner、debugger
- `.claude/skills/init-project-docs/`：初始化文件與設定的 skill

## [1.0.0] - 初始版本

### Added
- 會員註冊、登入、個人資料（JWT）
- 商品列表與詳情（分頁）
- 購物車：訪客（`X-Session-Id`）與會員雙模式
- 從購物車建立訂單，transaction 內扣庫存
- 模擬付款（success / fail）
- 後台商品 CRUD、後台訂單列表與詳情
- EJS + Vue 3 前台與後台頁面、Tailwind v4 樣式
- OpenAPI 文件產生、Vitest 測試
