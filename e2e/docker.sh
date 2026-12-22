#!/bin/bash
# 在與 CI 相同的 Playwright Linux 映像中執行 E2E（含視覺比對）。
# 用法：npm run test:e2e:docker [-- <playwright 參數>]，例如 -- --update-snapshots
# node_modules 掛成匿名 volume，避免 Linux 版 better-sqlite3 覆蓋本機的 macOS 版本。
set -euo pipefail
PW_VERSION=$(node -p "require('@playwright/test/package.json').version")
docker run --rm --ipc=host \
  -v "$PWD":/work -v /work/node_modules -w /work \
  -e CI=1 \
  "mcr.microsoft.com/playwright:v${PW_VERSION}-noble" \
  /bin/bash -c "npm ci --no-audit --no-fund && npx playwright test $*"
