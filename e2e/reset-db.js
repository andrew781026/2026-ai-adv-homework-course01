// 啟動 E2E server 前刪除專用資料庫，server 啟動時會重新建表並 seed，畫面與資料可重現。
// 由 playwright.config.js 的 webServer.command 呼叫；本機重用既有 server 時不會執行。
const fs = require('fs');
const path = require('path');

const TMP_DIR = path.join(__dirname, '.tmp');
fs.rmSync(TMP_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_DIR, { recursive: true });
