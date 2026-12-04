'use strict';

/* 用 Chromium 渲染应用图标（与界面上「佰」logo 同风格），并合成多尺寸 .ico */
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, '..', 'build');

const HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;width:512px;height:512px;background:transparent;overflow:hidden}
  .box{
    position:relative;width:512px;height:512px;border-radius:116px;
    background:linear-gradient(135deg,#3a9ae0 0%,#2f8ed6 42%,#1a5b93 100%);
    display:flex;align-items:center;justify-content:center;
    box-shadow:inset 0 -26px 70px rgba(0,0,0,.20), inset 0 16px 40px rgba(255,255,255,.16);
  }
  .glyph{
    font:700 268px/1 "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif;
    color:#fff;margin-top:-26px;letter-spacing:-6px;
    text-shadow:0 10px 28px rgba(0,0,0,.22);
  }
  .bar{
    position:absolute;left:96px;right:96px;bottom:104px;height:16px;border-radius:8px;
    background:rgba(255,255,255,.62);
  }
  .bar2{
    position:absolute;left:96px;right:150px;bottom:72px;height:16px;border-radius:8px;
    background:rgba(255,255,255,.32);
  }
</style></head><body>
  <div class="box">
    <div class="glyph">佰</div>
    <div class="bar"></div>
    <div class="bar2"></div>
  </div>
</body></html>`;

function buildIco(list) {
  const count = list.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + 16 * count;
  for (const item of list) {
    const e = Buffer.alloc(16);
    e.writeUInt8(item.size >= 256 ? 0 : item.size, 0);
    e.writeUInt8(item.size >= 256 ? 0 : item.size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(item.buf.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += item.buf.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...list.map((i) => i.buf)]);
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  try {
    fs.mkdirSync(OUT, { recursive: true });

    const win = new BrowserWindow({
      width: 512,
      height: 512,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      useContentSize: true,
      webPreferences: { offscreen: false }
    });

    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML));
    await new Promise((r) => setTimeout(r, 600));

    const image = await win.webContents.capturePage();
    const png512 = image.toPNG();
    if (!png512 || png512.length < 1000) throw new Error('图标截图为空');
    fs.writeFileSync(path.join(OUT, 'icon-512.png'), png512);
    console.log('[icon] icon-512.png 已生成', (png512.length / 1024).toFixed(1), 'KB');

    const src = nativeImage.createFromBuffer(png512);
    const list = [];
    for (const size of [256, 128, 64, 48, 32, 16]) {
      const resized = src.resize({ width: size, height: size, quality: 'best' });
      list.push({ size, buf: resized.toPNG() });
    }
    fs.writeFileSync(path.join(OUT, 'icon.ico'), buildIco(list));
    console.log('[icon] icon.ico 已生成（6 个尺寸）');

    win.destroy();
    app.exit(0);
  } catch (err) {
    console.error('[icon] 生成失败:', err && err.message ? err.message : err);
    app.exit(1);
  }
});
