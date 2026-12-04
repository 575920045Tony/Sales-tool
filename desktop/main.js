'use strict';

const { app, BrowserWindow, protocol, shell } = require('electron');
const path = require('node:path');
const fsp = require('node:fs/promises');

/* 静态资源目录（打包后位于 resources/app/app） */
const APP_DIR = path.join(__dirname, 'app');
const SCHEME = 'app';
const HOST = 'workbench';
const ENTRY = '佰祥销售工作台.html';

/* 自定义协议：给页面一个稳定的源（origin），IndexedDB / localStorage 才能长期保存 */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  }
]);

let mainWin = null;

function serveStatic(request) {
  let rel;
  try {
    rel = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return new Response('Bad Request', { status: 400 });
  }
  if (!rel || rel === '/') rel = '/' + ENTRY;

  // 阻止 ../ 目录穿越
  const filePath = path.join(APP_DIR, path.normalize(rel));
  if (!filePath.startsWith(APP_DIR)) {
    return new Response('Forbidden', { status: 403 });
  }

  return fsp
    .readFile(filePath)
    .then((buf) => {
      const ext = path.extname(filePath).toLowerCase();
      return new Response(buf, {
        status: 200,
        headers: {
          'content-type': MIME[ext] || 'application/octet-stream',
          'cache-control': 'no-cache'
        }
      });
    })
    .catch(() => new Response('Not Found', { status: 404 }));
}

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    title: '佰祥销售工作台',
    backgroundColor: '#0f2233',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webviewTag: false
    }
  });

  mainWin.once('ready-to-show', () => mainWin.show());
  mainWin.loadURL(`${SCHEME}://${HOST}/${encodeURIComponent(ENTRY)}`);

  /* 启动诊断：加载失败 / 渲染进程崩溃 / 页面报错都打到标准输出 */
  mainWin.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.log('[main] did-fail-load', code, desc, url);
  });
  mainWin.webContents.on('render-process-gone', (_e, details) => {
    console.log('[main] render-process-gone', JSON.stringify(details));
  });
  mainWin.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) console.log('[page]', message, `${sourceId}:${line}`);
  });

  // 站外链接交给系统浏览器
  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWin.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${SCHEME}://${HOST}/`)) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  // F12 开发者工具 / Ctrl+R 刷新（菜单栏隐藏后保留快捷键）
  mainWin.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toLowerCase();
    if (input.key === 'F12' || (input.control && input.shift && key === 'i')) {
      mainWin.webContents.toggleDevTools();
      event.preventDefault();
    } else if (input.control && key === 'r') {
      mainWin.webContents.reload();
      event.preventDefault();
    }
  });

  mainWin.on('closed', () => {
    console.log('[main] window closed');
    mainWin = null;
  });
  mainWin.on('close', () => console.log('[main] window close event'));
  console.log('[main] window created, loading', `${SCHEME}://${HOST}/${encodeURIComponent(ENTRY)}`);
}

/* 只允许开一个实例，避免两套窗口同时写同一份数据 */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWin) return;
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
  });

  app.whenReady().then(() => {
    console.log('[main] app ready, registering protocol');
    protocol.handle(SCHEME, serveStatic);
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    console.log('[main] all windows closed, quitting');
    if (process.platform !== 'darwin') app.quit();
  });
}
