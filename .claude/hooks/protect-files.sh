#!/bin/bash
# PreToolUse (Edit|Write)：阻止 Claude 編輯敏感或自動產生的檔案。
# exit 2 會擋下工具呼叫，stderr 內容會回傳給 Claude。

input=$(cat)
file_path=$(echo "$input" | jq -r '.tool_input.file_path // empty')
[ -z "$file_path" ] && exit 0

name=$(basename "$file_path")

case "$name" in
  .env.example)
    exit 0
    ;;
  .env|.env.*)
    echo "已阻擋：$name 含有機密設定，請由使用者手動修改。" >&2
    exit 2
    ;;
  package-lock.json|yarn.lock|pnpm-lock.yaml)
    echo "已阻擋：$name 是 lock 檔，請改用 npm install 更新。" >&2
    exit 2
    ;;
  *.sqlite|*.sqlite-wal|*.sqlite-shm|*.sqlite3|*.db)
    echo "已阻擋：$name 是資料庫檔案，請透過程式或刪除後重建。" >&2
    exit 2
    ;;
esac

case "$file_path" in
  */public/css/output.css)
    echo "已阻擋：output.css 由 Tailwind 產生，請修改 public/css/input.css。" >&2
    exit 2
    ;;
esac

exit 0
