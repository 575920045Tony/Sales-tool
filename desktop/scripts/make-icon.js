'use strict';

/* 用 Chromium 渲染应用图标（篆刻白文印章「赢」字），并合成多尺寸 .ico */
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, '..', 'build');

const HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;width:512px;height:512px;background:transparent;overflow:hidden}
  /* 篆刻白文印：朱砂红印面 + 留白「赢」字 + 斑驳印边 */
  .seal{
    position:relative;width:512px;height:512px;border-radius:96px;
    background:linear-gradient(145deg,#C4362C 0%,#B12C22 48%,#8E1E16 100%);
    box-shadow:inset 0 -22px 60px rgba(70,8,4,.34), inset 0 16px 40px rgba(255,160,140,.18), 0 18px 40px rgba(120,20,14,.28);
    display:flex;align-items:center;justify-content:center;overflow:hidden;
  }
  /* 印面斑驳肌理 */
  .grain{position:absolute;inset:0;opacity:.5;mix-blend-mode:screen;
    background:
      radial-gradient(circle at 18% 24%,rgba(255,235,225,.55) 0 3px,transparent 4px),
      radial-gradient(circle at 82% 30%,rgba(255,235,225,.42) 0 5px,transparent 7px),
      radial-gradient(circle at 30% 78%,rgba(255,235,225,.38) 0 4px,transparent 6px),
      radial-gradient(circle at 74% 72%,rgba(255,235,225,.5) 0 3px,transparent 5px),
      radial-gradient(circle at 55% 12%,rgba(90,10,6,.5) 0 8px,transparent 11px),
      radial-gradient(circle at 12% 60%,rgba(90,10,6,.45) 0 7px,transparent 10px);
  }
  /* 内印框（白文边框） */
  .frame{
    position:absolute;inset:44px;border-radius:36px;
    border:11px solid rgba(255,248,242,.94);
    box-shadow:inset 0 0 0 5px rgba(177,44,34,.92), 0 0 0 0 rgba(0,0,0,0);
  }
  .frame::after{content:"";position:absolute;inset:14px;border-radius:24px;border:2px solid rgba(255,248,242,.34)}
  .glyph{
    position:relative;z-index:2;
    font-family:"STXingkai","华文行楷","STKaiti","华文楷体","KaiTi","STSong",serif;
    font-weight:700;font-size:298px;line-height:1;color:#FFF8F2;
    margin-top:-14px;letter-spacing:-10px;
    text-shadow:0 4px 10px rgba(80,10,6,.30);
  }
</style></head><body>
  <div class="seal">
    <div class="grain"></div>
    <div class="frame"></div>
    <div class="glyph">赢</div>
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
