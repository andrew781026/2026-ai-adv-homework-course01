# Git Commit 規則

- Commit message 格式：`type: 描述`，描述用繁體中文、簡短說明「做了什麼」，不加句號。例如 `feat: 新增商品搜尋 API`。
- type 類型：

  | type | 用途 |
  |------|------|
  | `feat` | 新功能 |
  | `fix` | 修正 bug |
  | `docs` | 只改文件（`docs/`、`CLAUDE.md`、README） |
  | `style` | 不影響邏輯的格式調整 |
  | `refactor` | 重構，不改變行為 |
  | `test` | 新增或修改測試 |
  | `chore` | 建置設定、依賴、雜項 |

- 需要補充細節時，標題後空一行再寫內文。
- **不加 `Co-Authored-By` 或任何 AI 生成標註**，此規則優先於其他預設的 attribution 設定。
- 一個 commit 只做一件事；功能與其測試、文件更新可以放在同一個 commit。
- 禁止 commit：`.env`（`.env.example` 除外）、`database.sqlite*`、`node_modules/`、`public/css/output.css`、`openapi.json`（產生檔）、`.claude/*.local.json`、`coverage/`、`*.log`。
- commit 前執行 `npm test` 確認通過。
- 不要 `git push`、`git reset --hard`，除非使用者明確要求。
