'use strict';
/* 用 stub electron/os 加载 main.js，验证：便携版临时目录不被当成数据根，固定 E 盘路径优先 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert');

const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), 'bx-datalink2-'));
const FAKE_TMP = path.join(SANDBOX, 'WindowsTemp');
const WORK = path.join(SANDBOX, 'work');
const portableExeDir = path.join(FAKE_TMP, 'random-portable-dir');
const exeDir = path.join(WORK, 'new-version');
const fixedRoot = path.join(WORK, '个人工作台', 'file');
const userData = path.join(WORK, 'userData');
const badTempRoot = path.join(portableExeDir, 'file');

[portableExeDir, path.join(exeDir, 'file'), path.join(fixedRoot, '产品线资料', '南芯', '归档'),
 path.join(fixedRoot, '客户', 'books'), path.join(fixedRoot, '客户', 'attachments'),
 path.join(fixedRoot, '工作台'), userData].forEach(d=>fs.mkdirSync(d,{recursive:true}));
fs.writeFileSync(path.join(fixedRoot,'工作台','config.json'),'{}');
fs.writeFileSync(path.join(fixedRoot,'产品线资料','南芯','归档','SC8101规格书.pdf'),'OLD');
fs.writeFileSync(path.join(fixedRoot,'产品线资料','南芯','归档','SC2101_1760000000000.pdf'),'STAMP');
fs.writeFileSync(path.join(fixedRoot,'产品线资料','南芯','归档','SC3101 规格书.pdf'),'NORM');
/* 旧版本错误指针：指向便携版临时解压目录 */
fs.writeFileSync(path.join(userData,'data-root.txt'), badTempRoot);
/* 真实 EXE 同级的 data-root.txt 也应指向固定数据目录 */
fs.writeFileSync(path.join(exeDir,'data-root.txt'), fixedRoot);

process.env.BX_FIXED_DATA_ROOT = fixedRoot;
process.env.PORTABLE_EXECUTABLE_DIR = exeDir;
process.env.PORTABLE_EXECUTABLE_FILE = path.join(portableExeDir,'佰祥销售工作台.exe');

const electron = {
  app: {
    getPath: k => k === 'exe' ? path.join(portableExeDir,'佰祥销售工作台.exe') : k === 'userData' ? userData : path.join(WORK,'Documents'),
    requestSingleInstanceLock: () => false,
    quit: () => {}, on: () => {}, whenReady: () => Promise.resolve()
  },
  BrowserWindow: class { static getAllWindows(){return []} once(){} on(){} loadURL(){} maximize(){} show(){} focus(){} restore(){} webContents={on(){},setWindowOpenHandler(){},toggleDevTools(){},reload(){}} },
  protocol: { registerSchemesAsPrivileged(){}, handle(){} },
  shell: { openPath: async () => '' },
  dialog: { showOpenDialog: async () => ({canceled:true}), showOpenDialogSync: () => undefined },
  nativeImage: { createFromPath: () => ({isEmpty:()=>true, resize(){return {toPNG:()=>Buffer.alloc(0)}}}) },
  ipcMain: { on(){}, handle(){} }
};
const stubOs = Object.assign({}, os, {tmpdir: () => FAKE_TMP});
const realRequire = require;
function stubRequire(name){
  if(name === 'electron') return electron;
  if(name === 'os' || name === 'node:os') return stubOs;
  return realRequire(name);
}
let src = fs.readFileSync(path.join(__dirname,'desktop','main.js'),'utf8').replace(/^'use strict';\s*/,'');
const factory = new Function('require','module','exports','__dirname',
  src + '\nreturn { resolveDataRoot, scoreRoot, initDataDirs, resolveDocFile, relinkDoc, rebuildDocIndex, isTempPath, realExeInfo, getRoots:()=>({DATA_ROOT,CUST_ROOT,CFG_ROOT,DOC_ROOT}) };');
const api = factory(stubRequire, {exports:{}}, {}, path.join(__dirname,'desktop'));

assert.ok(api.isTempPath(badTempRoot), '临时解压目录应被识别为不可信路径');
const found = api.resolveDataRoot();
assert.strictEqual(found, fixedRoot, '应优先固定数据目录，而不是临时目录指针');
assert.strictEqual(fs.readFileSync(path.join(userData,'data-root.txt'),'utf8'), fixedRoot, '错误指针应被修正为固定数据目录');

api.initDataDirs(found);
let r = api.relinkDoc('南芯','SC8101规格书.pdf');
assert.ok(r && r.changed && fs.existsSync(path.join(fixedRoot,'产品线资料','南芯','SC8101规格书.pdf')), '嵌套目录附件应复制回品牌目录');
r = api.relinkDoc('南芯','SC2101.pdf');
assert.ok(r && r.name === 'SC2101.pdf' && fs.existsSync(path.join(fixedRoot,'产品线资料','南芯','SC2101.pdf')), '带时间戳后缀的附件应按主名找回');
r = api.relinkDoc('南芯','SC3101规格书.pdf');
assert.ok(r && r.name === 'SC3101规格书.pdf' && fs.existsSync(path.join(fixedRoot,'产品线资料','南芯','SC3101规格书.pdf')), '空格差异的附件应归一化找回');
r = api.relinkDoc('南芯','SC8101规格书.pdf');
assert.ok(r && r.changed === false, '已归位的附件不应重复复制');

console.log('DATALINK_OK', JSON.stringify({root:found, pointerFixed:true,
  docs:fs.readdirSync(path.join(fixedRoot,'产品线资料','南芯')).sort()}));
