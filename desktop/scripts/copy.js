'use strict';

/* 把项目根目录的工作台页面复制到 desktop/app，供 Electron 打包 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const dest = path.join(__dirname, '..', 'app');

const FILES = ['佰祥销售工作台.html', 'index.html'];

fs.mkdirSync(dest, { recursive: true });

let copied = 0;
for (const name of FILES) {
  const from = path.join(root, name);
  const to = path.join(dest, name);
  if (!fs.existsSync(from)) {
    console.warn('[copy] 跳过（不存在）:', name);
    continue;
  }
  fs.copyFileSync(from, to);
  const kb = (fs.statSync(to).size / 1024).toFixed(0);
  console.log(`[copy] ${name} -> app/ (${kb} KB)`);
  copied++;
}

if (!copied) {
  console.error('[copy] 没有复制任何文件，请检查项目根目录');
  process.exit(1);
}
console.log('[copy] 完成');
