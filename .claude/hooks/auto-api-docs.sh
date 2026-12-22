#!/bin/bash
# PostToolUse (Edit|Write)：編輯 src/routes/*.js 後重新產生 openapi.json。
# 產生失敗（通常是 @openapi YAML 縮排錯誤）時 exit 2，把錯誤回饋給 Claude。

input=$(cat)
file_path=$(echo "$input" | jq -r '.tool_input.file_path // empty')

case "$file_path" in
  */src/routes/*.js) ;;
  *) exit 0 ;;
esac

cd "$CLAUDE_PROJECT_DIR" || exit 0
[ -d node_modules/swagger-jsdoc ] || exit 0

if ! output=$(node generate-openapi.js 2>&1); then
  echo "openapi.json 產生失敗，請檢查 $(basename "$file_path") 的 @openapi 註解：" >&2
  echo "$output" >&2
  exit 2
fi

exit 0
