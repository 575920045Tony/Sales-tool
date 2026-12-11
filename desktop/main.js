'use strict';

const { app, BrowserWindow, protocol, shell, ipcMain, dialog, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

/* ===== 本地数据目录：固定 E 盘优先，其次真实 EXE 目录 / 记忆指针 =====
   关键：electron-builder 便携版会把 app.getPath('exe') 指向随机临时解压目录，
   绝不能把临时目录当作数据根或写入记忆指针；真实 EXE 目录从 PORTABLE_EXECUTABLE_DIR 读取。 */
const FILE_DIR = 'file';
const CUSTOMER_DIR = path.join(FILE_DIR, '客户');
const FIXED_DATA_ROOT = process.env.BX_FIXED_DATA_ROOT || 'E:\\Workbuddy E\\个人工作台\\file';
const ROOT_POINTER = path.join(app.getPath('userData'), 'data-root.txt');
function realExeInfo(){
  const envDir = process.env.PORTABLE_EXECUTABLE_DIR;
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || app.getPath('exe');
  const dir = (envDir && !isTempPath(envDir)) ? path.resolve(envDir) : path.dirname(exe);
  return {exe:path.resolve(exe), dir};
}
function isTempPath(p){
  if(!p) return false;
  let tmp = '';
  try{ tmp = path.resolve(os.tmpdir()).toLowerCase(); }catch(e){ return false; }
  const r = path.resolve(String(p)).toLowerCase();
  return r === tmp || r.startsWith(tmp + path.sep.toLowerCase());
}
function scoreRoot(p){
  if(!p || !fs.existsSync(p)) return 0;
  let s = 0;
  if(fs.existsSync(path.join(p,'产品线资料'))) s += 4;
  if(fs.existsSync(path.join(p,'客户'))) s += 3;
  if(fs.existsSync(path.join(p,'工作台','config.json'))) s += 2;
  if(fs.existsSync(path.join(p,'EE框图'))) s += 1;
  return s;
}
function readRootPointer(){
  try{
    const p = fs.readFileSync(ROOT_POINTER,'utf8').trim();
    if(!p) return '';
    const r = path.resolve(p);
    /* 旧版本曾误把便携版临时解压目录写进指针，这里直接忽略 */
    return isTempPath(r) ? '' : r;
  }catch(e){ return ''; }
}
function writeRootPointer(p){
  if(!p || isTempPath(p)) return;
  try{ fs.mkdirSync(path.dirname(ROOT_POINTER),{recursive:true}); fs.writeFileSync(ROOT_POINTER,p,'utf8'); }
  catch(e){ console.log('[main] root pointer write fail',e.message); }
  /* 真实 EXE 同级也写一份：改名/换目录后仍能找到原数据 */
  try{
    const local = path.join(realExeInfo().dir,'data-root.txt');
    fs.writeFileSync(local,p,'utf8');
  }catch(e){ /* 安装版 Program Files 只读时忽略，userData 那份仍有效 */ }
}
function copyMissingTree(src,dst){
  let list=[];try{ list=fs.readdirSync(src,{withFileTypes:true}); }catch(e){ return; }
  list.forEach(ent=>{
    const s=path.join(src,ent.name),d=path.join(dst,ent.name);
    if(ent.isDirectory()){ try{fs.mkdirSync(d,{recursive:true})}catch(e){} copyMissingTree(s,d); }
    else if(ent.isFile() && !fs.existsSync(d)){
      try{ fs.mkdirSync(path.dirname(d),{recursive:true}); fs.copyFileSync(s,d); }catch(e){}
    }
  });
}
/* 旧版本把便携版临时目录写进指针：如果临时目录里还有配置和附件，先搬到固定目录 */
function migrateStaleTempRoot(){
  let raw='';try{ raw=fs.readFileSync(ROOT_POINTER,'utf8').trim(); }catch(e){ return; }
  if(!raw)return;
  const old=path.resolve(raw);
  if(!isTempPath(old))return;
  const srcCfg=path.join(old,'工作台','config.json'),dstCfg=path.join(FIXED_DATA_ROOT,'工作台','config.json');
  try{
    if(fs.existsSync(srcCfg)){
      fs.mkdirSync(path.dirname(dstCfg),{recursive:true});
      if(!fs.existsSync(dstCfg))fs.copyFileSync(srcCfg,dstCfg);
    }
  }catch(e){ console.log('[main] stale config migrate fail',e.message); }
  copyMissingTree(path.join(old,'产品线资料'),path.join(FIXED_DATA_ROOT,'产品线资料'));
  copyMissingTree(path.join(old,'客户'),path.join(FIXED_DATA_ROOT,'客户'));
}
function resolveDataRoot(){
  const exeDir = realExeInfo().dir;
  /* 1) 真实 EXE 同级 data-dir.txt 的绝对路径最高优先（用户显式指定） */
  try{
    const cfg = path.join(exeDir,'data-dir.txt');
    if(fs.existsSync(cfg)){
      const p = fs.readFileSync(cfg,'utf8').trim();
      if(p){ const root = path.resolve(p); fs.mkdirSync(root,{recursive:true}); writeRootPointer(root); return root; }
    }
  }catch(e){ console.log('[main] data-dir.txt ignored', e.message); }

  /* 2) 旧版本误写的临时目录指针：先把其中尚未迁移的数据搬到固定目录 */
  migrateStaleTempRoot();

  /* 3) 固定 E 盘数据目录优先；再用真实 EXE 目录指针与 userData 记忆指针兜底 */
  const pointer = readRootPointer();
  let localPointer = '';
  try{
    const v = fs.readFileSync(path.join(exeDir,'data-root.txt'),'utf8').trim();
    if(v && !isTempPath(v)) localPointer = path.resolve(v);
  }catch(e){}
  const candidates = [];
  const push = p => { if(!p) return; const r = path.resolve(p); if(isTempPath(r)) return; if(!candidates.includes(r)) candidates.push(r); };
  push(FIXED_DATA_ROOT);
  if(localPointer) push(localPointer);
  if(pointer){ push(pointer); push(path.dirname(pointer)); }
  push(path.join(exeDir, FILE_DIR));
  let d = path.dirname(exeDir);
  for(let i=0;i<4 && d!==path.dirname(d);i++){ push(path.join(d, FILE_DIR)); d = path.dirname(d); }
  try{ push(path.join(app.getPath('documents'),'Workbuddy E','个人工作台','file')); }catch(e){}

  let best = path.join(exeDir, FILE_DIR), bestScore = 0;
  candidates.forEach(p=>{ const s = scoreRoot(p); if(s > bestScore){ best = p; bestScore = s; } });
  if(bestScore > 0) writeRootPointer(best);
  return best;
}
async function ensureDataRoot(){
  const root = resolveDataRoot();
  if(scoreRoot(root) > 0) return root;
  /* 3) 数据目录被整体搬走且找不到时，让用户选一次新位置，之后写入指针永久记住 */
  try{
    const res = await dialog.showOpenDialog(null,{
      title:'未找到工作台数据，请选择搬迁后的 file 文件夹（或其上级目录）',
      properties:['openDirectory']
    });
    if(!res.canceled && res.filePaths && res.filePaths[0]){
      let p = res.filePaths[0];
      if(path.basename(p).toLowerCase() !== FILE_DIR && fs.existsSync(path.join(p, FILE_DIR))) p = path.join(p, FILE_DIR);
      if(fs.existsSync(p)){ writeRootPointer(path.resolve(p)); return path.resolve(p); }
    }
  }catch(e){ console.log('[main] data root dialog fail',e.message); }
  return root;
}
let DATA_ROOT = null, CUST_ROOT = null, CFG_ROOT = null, DOC_ROOT = null;
/* 附件文件名索引：文件挪位置/改名后仍能按文件名找回 */
let docIndex = { base:new Map(), stem:new Map(), norm:new Map() };
function normDocName(s){
  return String(s||'').toLowerCase().replace(/[\s_\-—（）()【】\[\]]/g,'');
}
function indexDocFile(rel){
  if(!rel) return;
  const name = path.basename(rel), noExt = name.replace(/\.[^.]+$/,'');
  const stem = noExt.toLowerCase(), stem2 = stem.replace(/_\d{6,}$/,'');
  const baseKey = name.toLowerCase(), normKey = normDocName(name);
  if(!docIndex.base.has(baseKey)) docIndex.base.set(baseKey, rel);
  if(!docIndex.stem.has(stem)) docIndex.stem.set(stem, rel);
  if(stem2 !== stem && !docIndex.stem.has(stem2)) docIndex.stem.set(stem2, rel);
  if(!docIndex.norm.has(normKey)) docIndex.norm.set(normKey, rel);
  const normStem = normDocName(noExt), normStem2 = normDocName(stem2);
  if(!docIndex.norm.has(normStem)) docIndex.norm.set(normStem, rel);
  if(normStem2 !== normStem && !docIndex.norm.has(normStem2)) docIndex.norm.set(normStem2, rel);
}
function rebuildDocIndex(){
  docIndex = { base:new Map(), stem:new Map(), norm:new Map() };
  const walk = dir => {
    let list = [];
    try{ list = fs.readdirSync(dir,{withFileTypes:true}); }catch(e){ return; }
    list.forEach(ent=>{
      if(ent.name === '.thumbnails') return;
      const full = path.join(dir, ent.name);
      if(ent.isDirectory()) walk(full);
      else if(ent.isFile()) indexDocFile(path.relative(DOC_ROOT, full));
    });
  };
  walk(DOC_ROOT);
}
function initDataDirs(root){
  DATA_ROOT = root || resolveDataRoot();
  CUST_ROOT = path.join(DATA_ROOT, '客户');
  CFG_ROOT  = path.join(DATA_ROOT, '工作台');
  DOC_ROOT  = path.join(DATA_ROOT, '产品线资料');
  [DATA_ROOT, CUST_ROOT, path.join(CUST_ROOT,'books'), path.join(CUST_ROOT,'attachments'), CFG_ROOT, DOC_ROOT]
    .forEach(d=>{ try{ fs.mkdirSync(d,{recursive:true}); }catch(e){ console.log('[main] mkdir fail',d,e.message); } });
  rebuildDocIndex();
  console.log('[main] data root =', DATA_ROOT, 'docs indexed =', docIndex.base.size);
}

/* 原子写：先写临时文件再 rename，避免中途断电/关闭导致 JSON 损坏 */
function atomicWriteJSON(file, obj){
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
  fs.renameSync(tmp, file);
}
function readJSON(file, fallback){
  try{ return JSON.parse(fs.readFileSync(file,'utf8')); }catch(e){ return fallback; }
}
function safeId(id){ return String(id||'').replace(/[^A-Za-z0-9_\-]/g,'_'); }

/* ===== EE 框图缩略图：优先真实首页图，失败时生成通用图示 ===== */
function safeBrandName(s){ return String(s||'').replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g,''); }
function thumbDir(brand){ return path.join(DOC_ROOT,'.thumbnails',safeBrandName(brand)); }
function thumbBase(brand,name){
  const stem=String(name||'').replace(/\.[^.]+$/,'').replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g,'_').slice(0,40);
  const h=crypto.createHash('md5').update(String(name||'')).digest('hex').slice(0,8);
  return stem+'_'+h;
}
function escXml(s){ return String(s||'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[m])); }
function genericThumbSVG(name){
  const ext=(path.extname(String(name||'')).slice(1)||'FILE').toUpperCase().slice(0,8);
  const label=String(name||'').replace(/\.[^.]+$/,'').slice(0,20);
  return '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200">'+
    '<rect width="320" height="200" rx="12" fill="#F7F8FA"/>'+
    '<rect x="72" y="34" width="176" height="112" rx="8" fill="#FFFFFF" stroke="#E6E6E6" stroke-width="2"/>'+
    '<path d="M72 118l42-38 30 27 24-20 38 31" fill="none" stroke="#D9DDE3" stroke-width="3"/>'+
    '<circle cx="94" cy="70" r="8" fill="#E8F7F2"/>'+
    '<text x="160" y="98" text-anchor="middle" font-family="Arial,Microsoft YaHei" font-size="26" font-weight="700" fill="#00A585">'+escXml(ext)+'</text>'+
    '<text x="160" y="172" text-anchor="middle" font-family="Arial,Microsoft YaHei" font-size="13" fill="#7F7F7F">'+escXml(label)+'</text></svg>';
}
const PY_THUMB = [
'import sys, os, io, zipfile',
'src, dst = sys.argv[1], sys.argv[2]',
'ext = os.path.splitext(src)[1].lower()',
'try:',
'    if ext == ".pdf":',
'        import fitz',
'        doc = fitz.open(src)',
'        if doc.page_count:',
'            pix = doc[0].get_pixmap(matrix=fitz.Matrix(1.3, 1.3), alpha=False)',
'            pix.save(dst)',
'            sys.exit(0)',
'    if ext in (".pptx", ".xlsx", ".docx"):',
'        with zipfile.ZipFile(src) as z:',
'            names = [n for n in z.namelist() if n.lower() in ("docprops/thumbnail.jpeg", "docprops/thumbnail.jpg", "docprops/thumbnail.png")]',
'            if names:',
'                data = z.read(names[0])',
'                from PIL import Image',
'                im = Image.open(io.BytesIO(data)).convert("RGB")',
'                im.thumbnail((320, 200))',
'                im.save(dst, "PNG")',
'                sys.exit(0)',
'    if ext in (".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"):',
'        from PIL import Image',
'        im = Image.open(src).convert("RGB")',
'        im.thumbnail((320, 200))',
'        im.save(dst, "PNG")',
'        sys.exit(0)',
'except Exception:',
'    pass',
'sys.exit(1)'
].join('\n');
/* 找一个真正能跑 PyMuPDF 的 Python：WindowsApps 占位符会拦截 'python'，必须逐个探测
   探测失败不永久缓存：隔 30 秒允许重试，避免启动瞬间 Python 未就绪导致整段会话都出不了真实首页图 */
let _thumbPython,_thumbProbeAt=0;
function thumbPython(){
  if(_thumbPython)return _thumbPython;
  if(_thumbPython===null && Date.now()-_thumbProbeAt<30000)return null;
  _thumbProbeAt=Date.now();
  const cands=[];
  const push=p=>{if(p&&cands.indexOf(p)<0)cands.push(p)};
  /* 1) 常见真实安装路径 */
  if(process.platform==='win32'){
    const local=process.env.LOCALAPPDATA||'',home=os.homedir();
    push(path.join(home,'.workbuddy','binaries','python','versions','3.13.12','python.exe'));
    try{const vdir=path.join(home,'.workbuddy','binaries','python','versions');fs.readdirSync(vdir).sort().reverse().forEach(v=>push(path.join(vdir,v,'python.exe')))}catch(e){}
    try{const pd=path.join(local,'Programs','Python');fs.readdirSync(pd).sort().reverse().forEach(v=>push(path.join(pd,v,'python.exe')))}catch(e){}
    ['C:\\Python313\\python.exe','C:\\Python312\\python.exe','C:\\Python311\\python.exe','C:\\Python310\\python.exe'].forEach(push);
  }
  push(process.platform==='win32'?'python.exe':'python3');
  push(process.platform==='win32'?'py':'python3');
  /* 2) 逐个验证能否 import fitz（或 pymupdf） */
  const probe='import importlib,sys;sys.exit(0 if (importlib.util.find_spec("fitz") or importlib.util.find_spec("pymupdf")) else 1)';
  for(const exe of cands){
    try{
      const r=spawnSync(exe,['-c',probe],{timeout:6000,encoding:'utf8',windowsHide:true});
      if(r.status===0){_thumbPython=exe;return exe}
    }catch(e){}
  }
  _thumbPython=null;return null;
}
function ensureThumb(file,brand,name,force){
  try{
    if(!file||!fs.existsSync(file))return;
    const dir=thumbDir(brand);fs.mkdirSync(dir,{recursive:true});
    const base=thumbBase(brand,name),png=path.join(dir,base+'.png'),svg=path.join(dir,base+'.svg');
    /* 关键：只有 SVG 兜底图时也必须继续尝试生成真实 PNG 首页图；仅当真实 PNG 已存在才跳过 */
    if(!force&&fs.existsSync(png))return;
    if(/\.(png|jpe?g|gif|webp|bmp)$/i.test(name)){
      try{
        const img=nativeImage.createFromPath(file);
        if(!img.isEmpty()){fs.writeFileSync(png,img.resize({width:320,height:200,quality:'good'}).toPNG());return;}
      }catch(e){}
    }
    try{
      const py=path.join(os.tmpdir(),'bx_workbench_thumb.py');
      fs.writeFileSync(py,PY_THUMB,'utf8');
      const exe=thumbPython();
      if(exe){
        const r=spawnSync(exe,[py,file,png],{timeout:12000,encoding:'utf8',windowsHide:true});
        if(r.status===0&&fs.existsSync(png)){try{if(fs.existsSync(svg))fs.unlinkSync(svg)}catch(e){};return;}
      }
    }catch(e){}
    if(!fs.existsSync(png))try{fs.writeFileSync(svg,genericThumbSVG(name),'utf8')}catch(e){}
  }catch(e){ console.log('[main] ensureThumb fail',e.message); }
}
/* 生成封面的最终 dataUrl：先确保真实首页 PNG 已生成，优先返回 PNG；
   这样前端拿到的是同步可用的 dataUrl，不再依赖浏览器端 Image.onload 二次转换。 */
function thumbDataUrl(file,brand,name){
  try{
    if(!name)return '';
    ensureThumb(file,brand,name,true);
    const dir=thumbDir(brand),base=thumbBase(brand,name);
    const png=path.join(dir,base+'.png'),svg=path.join(dir,base+'.svg');
    if(fs.existsSync(png)){
      /* 压缩为 JPEG（宽≤880）再内联，避免把整页 PNG 塞进 localStorage 导致超限 */
      try{
        let img=nativeImage.createFromPath(png);
        if(!img.isEmpty()){
          const sz=img.getSize();
          if(sz&&sz.width>880)img=img.resize({width:880,quality:'good'});
          const jpg=img.toJPEG(84);
          if(jpg&&jpg.length)return 'data:image/jpeg;base64,'+jpg.toString('base64');
        }
      }catch(e){}
      return 'data:image/png;base64,'+fs.readFileSync(png).toString('base64');
    }
    if(fs.existsSync(svg))return 'data:image/svg+xml;base64,'+fs.readFileSync(svg).toString('base64');
  }catch(e){ console.log('[main] thumbDataUrl fail',e.message); }
  return '';
}

/* ===== 附件链接自愈：精确路径 → 文件名索引 → 主动重链 ===== */
function resolveDocFile(sub,name){
  const brand = safeBrandName(sub), base = path.basename(String(name||''));
  if(!base) return null;
  const exact = path.join(DOC_ROOT, brand, base);
  if(fs.existsSync(exact)) return exact;
  const noExt = base.replace(/\.[^.]+$/,''), stem = noExt.toLowerCase(), stem2 = stem.replace(/_\d{6,}$/,'');
  let rel = docIndex.base.get(base.toLowerCase())
         || docIndex.stem.get(stem)
         || (stem2 !== stem ? docIndex.stem.get(stem2) : null)
         || docIndex.norm.get(normDocName(base))
         || docIndex.norm.get(normDocName(noExt));
  if(!rel && stem2 !== stem) rel = docIndex.norm.get(normDocName(stem2));
  return rel ? path.join(DOC_ROOT, rel) : null;
}
function uniqueDocName(dir,name){
  const base = path.basename(String(name||'附件'));
  const dest = path.join(dir, base);
  if(!fs.existsSync(dest)) return base;
  const ext = path.extname(base), stem = ext ? base.slice(0,-ext.length) : base;
  let i = 1, final = base;
  while(fs.existsSync(path.join(dir,final))) final = stem + '_' + Date.now() + '_' + (i++) + ext;
  return final;
}
function relinkDoc(sub,name){
  const brand = safeBrandName(sub), base = path.basename(String(name||''));
  if(!base) return null;
  const dir = path.join(DOC_ROOT, brand), exact = path.join(dir, base);
  if(fs.existsSync(exact)) return { name:base, brand, changed:false };
  const found = resolveDocFile(brand, base);
  if(!found) return null;
  fs.mkdirSync(dir,{recursive:true});
  let final = base;
  if(path.resolve(found) !== path.resolve(exact)){
    final = uniqueDocName(dir, base);
    fs.copyFileSync(found, path.join(dir, final));
    ensureThumb(path.join(dir, final), brand, final);
    indexDocFile(path.join(brand, final));
  }
  return { name:final, brand, changed:true };
}

/* ===== IPC：本地文件读写（渲染进程只能访问这些高层接口） ===== */
function registerDataIPC(){
  ipcMain.on('bx:sync', (event, op, ...args) => {
    let r = null;
    try{
      switch(op){
        case 'info':
          r = { ok:true, root:DATA_ROOT, customer:CUST_ROOT, config:CFG_ROOT }; break;
        case 'metaGet':
          r = readJSON(path.join(CUST_ROOT,'meta.json'), null); break;
        case 'bookList':
          try{ r = fs.readdirSync(path.join(CUST_ROOT,'books')).filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5)); }
          catch(e){ r = []; } break;
        case 'bookGet':
          r = readJSON(path.join(CUST_ROOT,'books',safeId(args[0])+'.json'), null); break;
        case 'attGet': {
          const f = path.join(CUST_ROOT,'attachments',safeId(args[0]));
          try{ r = fs.readFileSync(f).toString('base64'); }catch(e){ r = null; }
          break;
        }
        case 'cfgGet': {
          const cfg = readJSON(path.join(CFG_ROOT,'config.json'), {});
          const v = cfg[args[0]];
          r = (v === undefined ? null : v);
          break;
        }
        case 'docList': {
          const sub = String(args[0]||'').replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g,'');
          const dir = path.join(DOC_ROOT, sub);
          try{
            r = fs.readdirSync(dir).filter(f=>fs.statSync(path.join(dir,f)).isFile())
              .map(f=>{ const st=fs.statSync(path.join(dir,f)); return {name:f,size:st.size,mtime:st.mtimeMs}; })
              .sort((a2,b2)=>a2.name.localeCompare(b2.name,'zh'));
          }catch(e){ r = []; }
          break;
        }
        case 'docThumb': {
          const brand=safeBrandName(args[0]),name=path.basename(String(args[1]||''));
          const base=thumbBase(brand,name),dir=thumbDir(brand);
          let png=path.join(dir,base+'.png'),svg=path.join(dir,base+'.svg');
          /* 始终尝试真实首页图：即使存在旧 SVG 兜底图也要重建 PNG（Python 探测失败曾导致大量假封面） */
          if(!fs.existsSync(png)){
            const found=resolveDocFile(brand,name)||path.join(DOC_ROOT,brand,name);
            if(found&&fs.existsSync(found))ensureThumb(found,brand,name,true);
          }
          if(fs.existsSync(png))r='data:image/png;base64,'+fs.readFileSync(png).toString('base64');
          else if(fs.existsSync(svg))r='data:image/svg+xml;base64,'+fs.readFileSync(svg).toString('base64');
          else r='';
          break;
        }
        case 'docRelink': {
          const linked = relinkDoc(args[0], args[1]);
          r = linked || false;
          break;
        }
        default: r = null;
      }
    }catch(e){ console.log('[main] bx:sync error',op,e.message); r = null; }
    event.returnValue = r;
  });

  ipcMain.handle('bx:async', async (_event, op, ...args) => {
    try{
      switch(op){
        case 'metaSet':
          atomicWriteJSON(path.join(CUST_ROOT,'meta.json'), args[0]||{}); return true;
        case 'bookSet':
          atomicWriteJSON(path.join(CUST_ROOT,'books',safeId(args[0])+'.json'), args[1]); return true;
        case 'bookDel': {
          const f = path.join(CUST_ROOT,'books',safeId(args[0])+'.json');
          try{ fs.unlinkSync(f); }catch(e){ if(e.code!=='ENOENT') throw e; }
          return true;
        }
        case 'attPut': {
          const f = path.join(CUST_ROOT,'attachments',safeId(args[0]));
          fs.writeFileSync(f, Buffer.from(String(args[1]||''),'base64'));
          return true;
        }
        case 'attClear':
          try{ fs.rmSync(path.join(CUST_ROOT,'attachments'),{recursive:true,force:true}); }catch(e){}
          fs.mkdirSync(path.join(CUST_ROOT,'attachments'),{recursive:true}); return true;
        case 'cfgSet': {
          const cfg = readJSON(path.join(CFG_ROOT,'config.json'), {});
          cfg[args[0]] = args[1];
          atomicWriteJSON(path.join(CFG_ROOT,'config.json'), cfg); return true;
        }
        case 'docPick': {
          const brand=safeBrandName(args[0]);
          const res=await dialog.showOpenDialog(mainWin,{
            title:'选择 EE 框图附件（不限制大小）',
            properties:['openFile'],
            filters:[{name:'所有文件',extensions:['*']}]
          });
          if(res.canceled||!res.filePaths||!res.filePaths[0])return null;
          const src=res.filePaths[0],dir=path.join(DOC_ROOT,brand);
          fs.mkdirSync(dir,{recursive:true});
          const name=uniqueDocName(dir,path.basename(src)),dest=path.join(dir,name);
          fs.copyFileSync(src,dest);
          ensureThumb(dest,brand,name);
          indexDocFile(path.join(brand,name));
          /* 上传即生成真实首页封面并内联返回，前端直接固化，避免二次异步转换失败 */
          const cover=thumbDataUrl(dest,brand,name);
          return {name,size:fs.statSync(dest).size,cover:cover};
        }
        case 'imgPick': {
          const res=await dialog.showOpenDialog(mainWin,{
            title:'选择方框显示图片（可取消）',
            properties:['openFile'],
            filters:[{name:'图片',extensions:['jpg','jpeg','png','webp','gif','bmp']}]
          });
          if(res.canceled||!res.filePaths||!res.filePaths[0])return null;
          const src=res.filePaths[0],ext=path.extname(src).toLowerCase();
          const mime={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.gif':'image/gif','.bmp':'image/bmp'}[ext]||'application/octet-stream';
          const buf=fs.readFileSync(src);
          return {name:path.basename(src),type:mime,dataUrl:'data:'+mime+';base64,'+buf.toString('base64')};
        }
        case 'docOpen': {
          const sub = String(args[0]||'').replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g,'');
          const name = path.basename(String(args[1]||''));
          let linked = relinkDoc(sub, name);
          if(!linked){
            /* 文件被移出资料目录：让用户选一次新位置，自动复制回品牌目录并修复链接 */
            const res = await dialog.showOpenDialog(mainWin,{
              title:'找不到附件「'+name+'」，请选择它现在的位置',
              properties:['openFile'],
              filters:[{name:'所有文件',extensions:['*']}]
            });
            if(res.canceled || !res.filePaths || !res.filePaths[0]) return false;
            const src = res.filePaths[0], brand = safeBrandName(sub), dir = path.join(DOC_ROOT, brand);
            fs.mkdirSync(dir,{recursive:true});
            let final = path.basename(src);
            if(fs.existsSync(path.join(dir,final))) final = uniqueDocName(dir, final);
            fs.copyFileSync(src, path.join(dir, final));
            ensureThumb(path.join(dir, final), brand, final);
            indexDocFile(path.join(brand, final));
            linked = { name:final, brand, changed:true };
          }
          const f = path.join(DOC_ROOT, safeBrandName(sub), linked.name);
          if(!f.startsWith(DOC_ROOT) || !fs.existsSync(f)) return false;
          const err = await shell.openPath(f);
          return err ? false : { ok:true, name:linked.name, brand:safeBrandName(sub) };
        }
        default: return null;
      }
    }catch(e){ console.log('[main] bx:async error',op,e.message); throw e; }
  });
}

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
    title: '工作台',
    backgroundColor: '#0f2233',
    fullscreen: false,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
      spellcheck: false,
      webviewTag: false
    }
  });

  mainWin.once('ready-to-show', () => {
    mainWin.maximize();
    mainWin.show();
  });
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

  app.whenReady().then(async () => {
    console.log('[main] app ready, registering protocol');
    const root = await ensureDataRoot();
    initDataDirs(root);
    registerDataIPC();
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
