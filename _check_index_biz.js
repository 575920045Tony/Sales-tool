
"use strict";
/* ==================== 0. 常量与工具 ==================== */
const STORE_KEY = "org_people_tool_v1";
/* 套账：一个客户一套独立账，索引保存账本清单与当前账；各账数据独立 key */
const BOOKS_KEY = "org_people_tool_books_v1";
const BOOK_DATA_PREFIX = "org_people_tool_book_";
/* ===== 存储后端自适应 =====
   桌面版（Electron）由 preload 注入 window.bxfs：套账/附件/索引落到 EXE 同级的
   file\客户 真实文件，无浏览器配额上限，且软件整体搬迁后数据跟随。
   浏览器版没有 bxfs，继续用 IndexedDB/localStorage 兜底。 */
const HAS_FS = !!(window.bxfs && window.bxfs.ok);
function blobToB64(blob){ return new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>{ const s=String(r.result||""); res(s.indexOf(",")>=0?s.slice(s.indexOf(",")+1):s); }; r.onerror=()=>rej(r.error||new Error("读取附件失败")); r.readAsDataURL(blob); }); }
function b64ToBlob(b64,mime){ try{ const bin=atob(String(b64||"")), arr=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i); return new Blob([arr],{type:mime||"application/octet-stream"}); }catch(e){ return new Blob([]); } }
const NS = "http://www.w3.org/2000/svg";
const DEFAULT_TAB_ORDER = ["people","org","project","quote","sample","followup","todo"];
const TAB_LABELS = {people:"人员档案",org:"组织架构",project:"项目信息",quote:"报价明细",sample:"送样明细",followup:"跟进进度",todo:"其它待办"};
const BRANDS = ["矽力杰","南芯","国民技术","华润微","英集芯","韦尔","聚鼎"];
const DEPTS = ["采购部","研发部","销售部","生产部","品质部","财务部","其它"];
const POSITIONS_BY_DEPT = {
  "采购部":["采购总监","采购经理","开发采购","后端采购","采购"],
  "研发部":["研发总监","研发经理","硬件工程师","软件工程师","测试工程师"]
};
/* 旧版本数据迁移：市场销售部 -> 销售部 */
const LEGACY_DEPT_MAP = {"市场销售部":"销售部"};
const migrateDept = v => LEGACY_DEPT_MAP[v] || v;
const NODE_W = 180, NODE_H = 84, GAP_X = 220, LEVEL_H = 140, PAD = 60;
const PERSON_FIELDS = [
  ["name","姓名","text"],["keynote","重要性","star"],["status","状态","select:在职,已离职"],["gender","性别","select:男,女"],["dept","部门","combo:"],["position","职位","text"],["hometown","籍贯","text"],
  ["resume","履历","textarea"],["phone","电话","text"],["email","邮箱","text"],
  ["address","现住址","text"],["birthday","生日","date"],["hobbies","兴趣爱好","textarea"],
  ["spouse","配偶","text"],["kids","小孩情况","textarea"],["parents","父母情况","textarea"],
  ["other","其它备注","textarea"]
];
/* 关键属性：1-5 星（空心五角星图标） */
function starText(n){ const v=Math.max(0,Math.min(5,Number(n)||0)); return "★".repeat(v)+"☆".repeat(5-v); }
function starPickerHTML(key,val){
  const v=Math.max(0,Math.min(5,Number(val)||0));
  return '<div class="star-picker" data-star-picker="'+esc(key)+'"><input type="hidden" data-pkey="'+esc(key)+'" value="'+v+'">'+
    [1,2,3,4,5].map(i=>'<button type="button" class="star-btn'+(i<=v?" on":"")+'" data-star="'+i+'" title="'+i+'星">'+(i<=v?"★":"☆")+"</button>").join("")+
    '<button type="button" class="star-clear" title="清除星级">清除</button></div>';
}
function bindStarPicker(root){
  root.querySelectorAll("[data-star-picker]").forEach(pick=>{
    const hidden=pick.querySelector("input[data-pkey]");
    const paint=()=>{ const v=Number(hidden.value)||0; pick.querySelectorAll(".star-btn").forEach(b=>{ const on=Number(b.dataset.star)<=v; b.classList.toggle("on",on); b.textContent=on?"★":"☆"; }); };
    pick.addEventListener("click",e=>{
      const b=e.target.closest(".star-btn");
      if(b){ hidden.value=(Number(hidden.value)===Number(b.dataset.star))?"0":b.dataset.star; paint(); return; }
      if(e.target.closest(".star-clear")){ hidden.value="0"; paint(); }
    });
    paint();
  });
}
function deptOptions(){
  const set=new Set(DEPTS);
  Object.values(state.org.nodes).forEach(n=>{ if(n.name && n.id!==state.org.rootId) set.add(n.name); });
  Object.values(state.people).forEach(p=>{ if(p.dept) set.add(p.dept); });
  Object.values(state.projects).forEach(pr=>{ (pr.members||[]).forEach(m=>{ if(m.dept) set.add(m.dept); }); });
  return Array.from(set).filter(Boolean);
}
const ROLES = [["manager","项目经理"],["purchasing","采购"],["hardware","硬件工程师"],["software","软件工程师"]];
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const trunc = (s,n) => { s=String(s||""); return s.length>n ? s.slice(0,n)+"…" : s; };
const dateStr = () => { const d=new Date(); return d.getFullYear()+String(d.getMonth()+1).padStart(2,"0")+String(d.getDate()).padStart(2,"0"); };
/* 全局日期输入：直接键入 8 位数字自动格式化为 YYYY-MM-DD，年份固定 4 位 */
function isRealDate(v){
  const m=String(v||"").trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); if(!m) return false;
  const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]);
  if(y<1||mo<1||mo>12||d<1) return false;
  const leap=(y%4===0&&y%100!==0)||y%400===0;
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return d<=days[mo-1];
}
let lastInvalidDateAt=0;
/* 校验真实日期：不存在的日期清空输入并提示，返回 false */
function validateDateField(el){
  const v=String(el.value||"").trim(); if(!v) return true;
  if(isRealDate(v)){ el.classList.remove("invalid-date"); el.removeAttribute("title"); return true; }
  el.value=""; el.classList.remove("invalid-date"); el.removeAttribute("title");
  if(Date.now()-lastInvalidDateAt>600){ toast("日期无效："+v+" 不存在，请重新输入",true); lastInvalidDateAt=Date.now(); }
  return false;
}
function formatDateField(el){
  const raw=String(el.value||""),caret=el.selectionStart==null?raw.length:el.selectionStart;
  const before=Math.min(8,raw.slice(0,caret).replace(/\D/g,"").length);
  const digits=raw.replace(/\D/g,"").slice(0,8);
  if(!digits){ el.value=""; return; }
  let out=digits.slice(0,4);
  if(digits.length>4) out+="-"+digits.slice(4,6);
  if(digits.length>6) out+="-"+digits.slice(6,8);
  el.value=out;
  if(digits.length===8&&!isRealDate(out)){ validateDateField(el); return; }
  if(el.setSelectionRange&&document.activeElement===el){
    let pos=0,n=0; while(pos<out.length&&n<before){ if(/\d/.test(out[pos])) n++; pos++; }
    el.setSelectionRange(pos,pos);
  }
}
document.addEventListener("input",e=>{
  const el=e.target; if(el&&el.matches&&el.matches("[data-date-input]")) formatDateField(el);
});
document.addEventListener("change",e=>{
  const el=e.target; if(el&&el.matches&&el.matches("[data-date-input]")) validateDateField(el);
});
const fmtDate = iso => { if(!iso) return "未知"; const d=new Date(iso); return isNaN(d)? "未知" : d.getFullYear()+"-"+(d.getMonth()+1)+"-"+d.getDate(); };
function toast(msg, err, dur){ const t=document.createElement("div"); t.className="toast"+(err?" err":""); t.textContent=msg; $("#toastBox").appendChild(t); setTimeout(()=>t.remove(), dur||2600); }
/* 全局错误兜底：任何未捕获异常都以 toast 呈现，避免"点了没反应"无从排查 */
window.addEventListener("error",ev=>{ try{ toast("脚本错误："+(ev.message||ev.error),true,8000); }catch(_){ console.error(ev.error||ev.message); } });
window.addEventListener("unhandledrejection",ev=>{ try{ toast("异步错误："+((ev.reason&&ev.reason.message)||ev.reason),true,8000); }catch(_){ console.error(ev.reason); } });
function downloadBlob(blob, filename){ const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1500); }

/* ==================== 0.5 IndexedDB 附件存储 ==================== */
const IDB_NAME="org_people_tool_files", IDB_STORE="files";
let idbPromise=null;
function idbOpen(){
  if(!window.indexedDB) return Promise.reject(new Error("当前浏览器不支持 IndexedDB"));
  if(idbPromise) return idbPromise;
  idbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open(IDB_NAME,1);
    req.onupgradeneeded=()=>{ const db=req.result; if(!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE,{keyPath:"id"}); };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||new Error("无法打开附件数据库"));
  });
  return idbPromise;
}
function idbPut(rec){
  if(HAS_FS) return blobToB64(rec.blob).then(b64=>window.bxfs.attPut(rec.id,b64));
  return idbOpen().then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction(IDB_STORE,"readwrite"); tx.objectStore(IDB_STORE).put(rec);
    tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error||new Error("写入附件失败"));
  }));
}
function idbGet(id){
  if(HAS_FS) return Promise.resolve().then(()=>{ const b64=window.bxfs.attGet(id); return b64?b64ToBlob(b64):null; });
  return idbOpen().then(db=>new Promise((resolve,reject)=>{
    const req=db.transaction(IDB_STORE,"readonly").objectStore(IDB_STORE).get(id);
    req.onsuccess=()=>resolve(req.result?req.result.blob:null); req.onerror=()=>reject(req.error||new Error("读取附件失败"));
  }));
}
function idbClear(){
  if(HAS_FS) return Promise.resolve(window.bxfs.attClear());
  return idbOpen().then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction(IDB_STORE,"readwrite"); tx.objectStore(IDB_STORE).clear();
    tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error||new Error("清空附件失败"));
  }));
}
/* ==================== 0.6 IndexedDB 套账存储（取代 localStorage 5MB 限制） ==================== */
const IDB_BOOK_DB="org_people_tool_books", IDB_BOOK_STORE="books";
let bookDBPromise=null;
function bookDB(){
  if(HAS_FS) return Promise.resolve(null);
  if(!window.indexedDB) return Promise.reject(new Error("当前浏览器不支持 IndexedDB"));
  if(bookDBPromise) return bookDBPromise;
  bookDBPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open(IDB_BOOK_DB,1);
    req.onupgradeneeded=()=>{ const db=req.result; if(!db.objectStoreNames.contains(IDB_BOOK_STORE)) db.createObjectStore(IDB_BOOK_STORE); };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||new Error("无法打开套账数据库"));
  });
  return bookDBPromise;
}
function bookPut(id,obj){
  if(HAS_FS) return Promise.resolve(window.bxfs.bookSet(id,obj));
  return bookDB().then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction(IDB_BOOK_STORE,"readwrite"); tx.objectStore(IDB_BOOK_STORE).put(obj,id);
    tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error||new Error("写入套账失败")); tx.onabort=()=>reject(tx.error||new Error("写入套账被中断"));
  }));
}
function bookGet(id){
  if(HAS_FS) return Promise.resolve(window.bxfs.bookGet(id));
  return bookDB().then(db=>new Promise((resolve,reject)=>{
    const req=db.transaction(IDB_BOOK_STORE,"readonly").objectStore(IDB_BOOK_STORE).get(id);
    req.onsuccess=()=>resolve(req.result||null); req.onerror=()=>reject(req.error||new Error("读取套账失败"));
  }));
}
function bookDel(id){
  if(HAS_FS) return Promise.resolve(window.bxfs.bookDel(id));
  return bookDB().then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction(IDB_BOOK_STORE,"readwrite"); tx.objectStore(IDB_BOOK_STORE).delete(id);
    tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error||new Error("删除套账失败"));
  }));
}
function bookAllKeys(){
  if(HAS_FS) return Promise.resolve(window.bxfs.bookList());
  return bookDB().then(db=>new Promise((resolve,reject)=>{
    const req=db.transaction(IDB_BOOK_STORE,"readonly").objectStore(IDB_BOOK_STORE).getAllKeys();
    req.onsuccess=()=>resolve(req.result||[]); req.onerror=()=>reject(req.error||new Error("读取套账列表失败"));
  }));
}
function blobToDataURL(blob){

  return new Promise((resolve,reject)=>{ const r=new FileReader(); r.onload=()=>resolve(r.result); r.onerror=()=>reject(r.error||new Error("读取文件失败")); r.readAsDataURL(blob); });
}
function dataURLToBlob(data){
  const parts=String(data||"").split(","); if(parts.length<2) return new Blob([]);
  const mime=(parts[0].match(/:(.*?);/)||[])[1]||"application/octet-stream";
  const bin=atob(parts[1]), arr=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
  return new Blob([arr],{type:mime});
}
function eachAttachment(root,fn){
  Object.values(root.projects||{}).forEach(pr=>(pr.products||[]).forEach(pd=>(pd.materials||[]).forEach(m=>{ if(m.attachment) fn(m,"attachment"); })));
  (root.quotes||[]).forEach(q=>{ if(q.attachment) fn(q,"attachment"); });
  (root.samples||[]).forEach(s=>{ if(s.attachment) fn(s,"attachment"); });
}
function findAttachmentById(id){
  let found=null; eachAttachment(state,(o,k)=>{ if(o[k]&&o[k].id===id) found=o[k]; }); return found;
}
function makePendingFile(f){ return {kind:"new",file:f,name:f.name||"附件",size:f.size,mime:f.type||"application/octet-stream",url:URL.createObjectURL(f)}; }
function releasePendingFile(p){ if(p&&p.kind==="new"&&p.url) URL.revokeObjectURL(p.url); }
function pendingAttHTML(p,clearId,emptyText){
  if(!p) return '<div class="muted" style="font-size:12px;margin-top:6px">'+esc(emptyText||"暂无附件（附件大小不限，建议定期导出 JSON 备份）")+"</div>";
  let href="#",attrs="";
  if(p.kind==="new"&&p.url){ href=p.url; attrs=' download="'+esc(p.name)+'"'; }
  else if(p.data){ href=p.data; attrs=' download="'+esc(p.name)+'"'; }
  else if(p.id){ attrs=' data-att-download="'+esc(p.id)+'"'; }
  else return '<div class="muted" style="font-size:12px;margin-top:6px">附件信息不完整</div>';
  return '<div style="font-size:12px;margin-top:6px">已选附件：<a class="attach-link" href="'+esc(href)+'"'+attrs+">"+esc(p.name||"附件")+'</a> <button type="button" class="btn btn-sm" id="'+esc(clearId)+'">移除</button></div>';
}
function attLinkHTML(a){
  if(!a) return "—";
  const label=esc(trunc(a.name||"附件",18));
  if(a.id) return '<a class="attach-link" href="#" data-att-download="'+esc(a.id)+'" title="'+esc(a.name||"")+'">📎 '+label+"</a>";
  if(a.data) return '<a class="attach-link" href="'+esc(a.data)+'" download="'+esc(a.name||"附件")+'">📎 '+label+"</a>";
  return "—";
}
async function saveAttachmentFromBlob(blob,name,mime){
  const id=(booksMeta&&booksMeta.currentId?booksMeta.currentId+"_":"")+newId("f"), type=mime||blob.type||"application/octet-stream";
  await idbPut({id,name:name||"附件",mime:type,size:blob.size,blob});
  return {id,name:name||"附件",mime:type,size:blob.size};
}
async function attachmentFromPending(p){
  if(!p) return null;
  if(p.kind!=="new") return p;
  try{
    const ref=await saveAttachmentFromBlob(p.file,p.name,p.mime); releasePendingFile(p); return ref;
  }catch(e){
    const data=await blobToDataURL(p.file); releasePendingFile(p);
    toast("本地附件数据库不可用，已退回浏览器存储",true);
    return {name:p.name,data:data};
  }
}
async function migrateLegacyAttachments(){
  const jobs=[];
  eachAttachment(state,(o,k)=>{
    const a=o[k];
    if(a && a.data && !a.id) jobs.push((async()=>{
      try{ o[k]=await saveAttachmentFromBlob(dataURLToBlob(a.data),a.name); }catch(e){ }
    })());
  });
  if(!jobs.length) return;
  await Promise.all(jobs); save(); render(); toast("已迁移 "+jobs.length+" 个旧附件到本地数据库");
}
async function downloadAttachmentById(id){
  const att=findAttachmentById(id); if(!att) return;
  try{
    const blob=att.id?await idbGet(id):dataURLToBlob(att.data);
    if(!blob){ toast("附件数据未找到",true); return; }
    downloadBlob(blob,att.name||"附件");
  }catch(e){ toast("附件打开失败："+(e.message||e),true); }
}
document.addEventListener("click",e=>{
  const ga=e.target.closest("[data-global-att]");
  if(ga){ e.preventDefault(); try{ if(window.parent&&window.parent!==window) window.parent.postMessage({__bx:"model-attach-open",key:ga.dataset.globalAtt},"*"); else toast("请在工作台 EXE 中打开全局型号附件",true); }catch(err){} return; }
  const el=e.target.closest("[data-att-download]"); if(!el) return;
  e.preventDefault(); downloadAttachmentById(el.dataset.attDownload);
});

/* ==================== 1. 状态与存储 ==================== */
function demoState(){
  const people={};
  const mk=(id,name,gender,hometown,phone,birthday,dept,position)=>{ people[id]={id,name,gender,dept,position,hometown,resume:"",phone,email:"",address:"",birthday,hobbies:"",spouse:"",kids:"",parents:"",other:""}; };
  mk("p_1","张伟","男","广东深圳","13800000001","1985-04-12","销售部","销售主管");
  mk("p_2","李娜","女","湖南长沙","13800000002","1990-08-23","研发部","软件工程师");
  mk("p_3","王强","男","四川成都","13800000003","1988-11-05","研发部","硬件工程师");
  mk("p_4","陈静","女","江苏南京","13800000004","1992-02-17","采购部","采购专员");
  mk("p_5","赵敏","女","湖北武汉","13800000005","1987-06-30","研发部","项目经理");
  people.p_1.resume="示例数据：2010 年至今从事电源管理芯片销售管理";
  return {
    meta:{version:2,updatedAt:new Date().toISOString(),idCounter:100,lastBackupAt:null,demo:true,tabOrder:DEFAULT_TAB_ORDER.slice()},
    org:{rootId:"o_1",nodes:{
      o_1:{id:"o_1",name:"示例科技有限公司",parentId:null,children:["o_2","o_3","o_4"],note:"示例数据：请按实际情况修改或清空",personId:"p_1"},
      o_2:{id:"o_2",name:"研发部",parentId:"o_1",children:["o_5","o_6"],note:"",personId:"p_2"},
      o_3:{id:"o_3",name:"销售部",parentId:"o_1",children:[],note:"",personId:"p_1"},
      o_4:{id:"o_4",name:"采购部",parentId:"o_1",children:[],note:"",personId:"p_4"},
      o_5:{id:"o_5",name:"软件组",parentId:"o_2",children:[],note:"",personId:"p_2"},
      o_6:{id:"o_6",name:"硬件组",parentId:"o_2",children:[],note:"",personId:"p_3"}
    }},
    people,
    projects:{
      pr_1:{id:"pr_1",name:"示例项目：智能充电器",note:"示例数据",status:"进行中",progress:65,planDate:"2026-11-01",dueDate:"2026-12-20",members:[{personId:"p_1",dept:"销售部"},{personId:"p_2",dept:"研发部"}],products:[
        {id:"pd_1",name:"65W 氮化镓充电器",note:"",roles:{software:["p_2"],hardware:["p_3"],manager:["p_1"],purchasing:["p_4"]},materials:[{brand:"矽力杰",model:"SYxxxx",usage:"1",note:"示例型号，需查 datasheet 确认",attachment:null}]},
        {id:"pd_2",name:"20W 小家电适配器",note:"",roles:{software:[],hardware:["p_3"],manager:["p_1"],purchasing:[]},materials:[]}
      ]},
      pr_2:{id:"pr_2",name:"示例项目：小家电控制板",note:"",status:"未开始",progress:0,planDate:"",dueDate:"2026-12-31",members:[],products:[
        {id:"pd_3",name:"MCU 控制板",note:"",roles:{software:["p_5"],hardware:[],manager:["p_1"],purchasing:["p_4"]},materials:[{brand:"国民技术",model:"N32xxxx",usage:"1",note:"示例型号，需查 datasheet 确认",attachment:null}]}
      ]}
    },
    quotes:[
      {id:"q_1",date:"2026-11-20",customer:"示例客户：华南电子",projectId:"pr_1",productId:"pd_1",brand:"矽力杰",model:"SYxxxx",usage:"1",contact:"采购李经理",monthlyQty:"3000",price:"1.85",amount:"5550",attachment:null,status:"已报价",note:"示例报价，价格为示意"}
    ],
    samples:[
      {id:"s_1",date:"2026-11-22",customer:"示例客户：华南电子",projectId:"pr_1",productId:"pd_1",material:"矽力杰 / SYxxxx",brand:"矽力杰",model:"SYxxxx",usage:"1",qty:"20",personId:"p_2",status:"测试中",note:"示例送样记录",attachment:null}
    ],
    followups:[
      {id:"f_1",title:"示例：客户样品测试跟进",projectIds:["pr_1"],personId:"p_2",status:"进行中",progress:60,planDate:"2026-12-05",dueDate:"2026-12-15",note:"等待客户反馈测试结果"},
      {id:"f_2",title:"示例：供应商报价确认",projectIds:["pr_2"],personId:"p_4",status:"评估中",progress:10,planDate:"",dueDate:"2026-12-20",note:""}
    ],
    todos:[
      {id:"t_1",title:"示例：整理第四季度报价单",personId:"p_1",priority:"高",dueDate:"2026-12-03",status:"进行中",done:false,note:""},
      {id:"t_2",title:"示例：更新人员档案联系方式",personId:"",priority:"低",dueDate:"",status:"已完成",done:true,note:"已完成"}
    ]
  };
}
function validState(d){
  if(!d || typeof d!=="object" || Array.isArray(d)) return false;
  /* 兼容只含部分模块的备份：缺字段由 normalize 补齐，不再一刀切拒绝导入 */
  if(!d.meta && !d.org && !d.people && !d.projects) return false;
  if(d.meta && typeof d.meta!=="object") return false;
  if(d.org && (!d.org.nodes || typeof d.org.nodes!=="object")) return false;
  if(d.people && typeof d.people!=="object") return false;
  if(d.projects && typeof d.projects!=="object") return false;
  return true;
}
function normalize(d){
  d.meta.version=2; d.meta.idCounter=d.meta.idCounter||100;
  if(!d.meta.updatedAt) d.meta.updatedAt=new Date().toISOString();
  const savedOrder=(d.meta.tabOrder||[]).filter(k=>TAB_LABELS[k]);
  DEFAULT_TAB_ORDER.forEach(k=>{
    if(savedOrder.indexOf(k)>=0) return;
    if(k==="quote"||k==="sample"){
      const at=savedOrder.indexOf(k==="quote"?"project":"quote");
      savedOrder.splice(at>=0?at+1:savedOrder.length,0,k);
    } else savedOrder.push(k);
  });
  d.meta.tabOrder=savedOrder;
  Object.values(d.org.nodes).forEach(n=>{ n.children=n.children||[]; n.note=n.note||""; n.personId=n.personId||null; n.personName=n.personName||""; n.collapsed=!!n.collapsed; if(typeof n.x!=="number"||typeof n.y!=="number"){ delete n.x; delete n.y; } if(n.name) n.name=migrateDept(n.name); });
  Object.values(d.people).forEach(p=>{ PERSON_FIELDS.forEach(f=>{ if(p[f[0]]==null) p[f[0]]=""; }); p.keynote=Math.max(0,Math.min(5,Number(p.keynote)||0)); if(!p.status) p.status="在职"; if(p.dept) p.dept=migrateDept(p.dept); });
  Object.values(d.projects).forEach(pr=>{
    pr.products=pr.products||[]; pr.note=pr.note||"";
    pr.status=pr.status||"未开始"; pr.progress=Math.max(0,Math.min(100,Number(pr.progress)||0));
    pr.planDate=pr.planDate||""; pr.dueDate=pr.dueDate||"";
    pr.members=Array.isArray(pr.members)?pr.members.map(m=>typeof m==="string"?{personId:m,dept:"未分类"}:{personId:m.personId||"",dept:m.dept||"未分类"}).filter(m=>d.people[m.personId]):[];
    pr.members.forEach(m=>{ if(m.dept) m.dept=migrateDept(m.dept); });
    pr.products.forEach(pd=>{ pd.roles=pd.roles||{}; pd.owner=pd.owner&&d.people[pd.owner]?pd.owner:""; ROLES.forEach(r=>{ const v=pd.roles[r[0]]; pd.roles[r[0]]=Array.isArray(v)?v.filter(id=>d.people[id]):(v&&d.people[v]?[v]:[]); }); pd.materials=Array.isArray(pd.materials)?pd.materials:[]; pd.materials.forEach(m=>{ m.brand=m.brand||""; m.model=m.model||""; m.application=m.application||""; m.usage=m.usage==null?"":String(m.usage); m.note=m.note||""; m.attachment=m.attachment||null; m.follows=Array.isArray(m.follows)?m.follows:[]; }); });
  });
  d.quotes=Array.isArray(d.quotes)?d.quotes:[];
  d.samples=Array.isArray(d.samples)?d.samples:[];
  const SAMPLE_STATUS_MAP={"待送样":"已申请","已寄出":"已送样","客户测试中":"测试中","测试通过":"测试OK","测试未通过":"测试NG"};
  d.quotes.forEach(q=>{
    q.date=q.date||""; q.customer=q.customer||""; q.projectId=q.projectId&&d.projects[q.projectId]?q.projectId:"";
    q.productId=q.productId||""; q.brand=q.brand||""; q.model=q.model||""; q.usage=q.usage||"";
    q.monthlyQty=q.monthlyQty||q.qty||""; delete q.qty;
    q.contact=q.contact||""; q.contactId=q.contactId&&d.people[q.contactId]?q.contactId:"";
    if(!q.contactId&&q.contact){ const _cm=Object.values(d.people).find(p=>p.name===q.contact); if(_cm) q.contactId=_cm.id; }
    q.attachment=q.attachment||null;
    q.price=q.price||""; q.amount=q.amount||""; q.status=q.status||"待报价"; q.note=q.note||"";
    q.follows=Array.isArray(q.follows)?q.follows:[];
  });
  d.samples.forEach(s=>{
    s.date=s.date||""; s.customer=s.customer||""; s.projectId=s.projectId&&d.projects[s.projectId]?s.projectId:"";
    s.productId=s.productId||""; s.brand=s.brand||""; s.model=s.model||"";
    s.material=s.material||[s.brand,s.model].filter(Boolean).join(" / ")||"";
    s.usage=s.usage||""; s.qty=s.qty||""; s.personId=s.personId||"";
    s.status=SAMPLE_STATUS_MAP[s.status]||s.status||"已申请"; s.note=s.note||""; s.attachment=s.attachment||null;
    s.follows=Array.isArray(s.follows)?s.follows:[];
  });
  d.meta.quoteCols=d.meta.quoteCols||[]; d.meta.sampleCols=d.meta.sampleCols||[]; d.meta.followupCols=d.meta.followupCols||[];
  d.meta.peopleCols=d.meta.peopleCols||[]; d.meta.todoCols=d.meta.todoCols||[];
  d.followups=Array.isArray(d.followups)?d.followups:[];
  d.todos=Array.isArray(d.todos)?d.todos:[];
  d.followups.forEach(f=>{
    f.title=f.title||""; f.personId=f.personId||""; f.status=f.status||"未开始";
    f.progress=Math.max(0,Math.min(100,Number(f.progress)||0));
    f.planDate=f.planDate||""; f.dueDate=f.dueDate||""; f.note=f.note||"";
    f.projectIds=Array.isArray(f.projectIds)?f.projectIds.filter(id=>d.projects[id]):(f.projectId?[f.projectId].filter(id=>d.projects[id]):[]);
    delete f.projectId;
  });
  d.todos.forEach(t=>{ t.title=t.title||""; t.personId=t.personId||""; t.priority=t.priority||"中"; t.dueDate=t.dueDate||""; t.note=t.note||""; t.status=t.status||(t.done?"已完成":"未完成"); t.done=t.status==="已完成"; });
  return d;
}
function emptyState(){ return {meta:{version:2,updatedAt:new Date().toISOString(),idCounter:100,lastBackupAt:null,tabOrder:DEFAULT_TAB_ORDER.slice()},org:{rootId:"",nodes:{}},people:{},projects:{},quotes:[],samples:[],followups:[],todos:[]}; }
/* ===== 套账管理：每个客户一套独立账 ===== */
let state, booksMeta=null;
function newBookId(){ return "bk_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,7); }
function bookDataKey(id){ return BOOK_DATA_PREFIX+id; }
function bookName(id){ const b=booksMeta&&booksMeta.list.find(x=>x.id===id); return b?b.name:""; }
/* 直读旧 IndexedDB（不受 HAS_FS 影响），仅用于升级时把历史数据迁到本地文件 */
function rawIDBAll(store){
  return idbOpen().then(db=>new Promise((resolve,reject)=>{
    try{ const req=db.transaction(store,"readonly").objectStore(store).getAll();
      req.onsuccess=()=>resolve(req.result||[]); req.onerror=()=>reject(req.error||new Error("读取旧数据失败"));
    }catch(e){ reject(e); }
  }));
}
async function migrateLegacyToFS(){
  if(!HAS_FS) return 0;
  let moved=0;
  try{
    /* 1) 套账数据：旧 IndexedDB books → 文件 */
    let legacyBooks=[]; try{ legacyBooks=await rawIDBAll(IDB_BOOK_STORE); }catch(e){}
    for(const rec of legacyBooks){
      try{ const id=(rec&&rec.id)||""; const obj=(rec&&rec.value!==undefined)?rec.value:rec;
        if(id && !(await bookGet(id)) && obj && validState(obj)){ await bookPut(id,normalize(obj)); moved++; }
      }catch(e){}
    }
    /* 2) 附件：旧 IndexedDB files → 文件 */
    let legacyAtts=[]; try{ legacyAtts=await rawIDBAll(IDB_STORE); }catch(e){}
    for(const rec of legacyAtts){
      try{ if(rec&&rec.id&&rec.blob&&!(window.bxfs.attGet(rec.id))){ await idbPut(rec); moved++; } }catch(e){}
    }
    /* 3) 套账索引：旧 localStorage → 文件 meta（仅文件尚无 meta 时） */
    if(!window.bxfs.metaGet()){
      try{ const raw=localStorage.getItem(BOOKS_KEY); if(raw){ const m=JSON.parse(raw);
        if(m&&Array.isArray(m.list)&&m.list.length&&m.currentId){ await window.bxfs.metaSet(m); moved++; } } }catch(e){}
    }
  }catch(e){ console.warn("旧数据迁移失败",e); }
  return moved;
}
function loadBooksMeta(){
  if(HAS_FS){ try{ const m=window.bxfs.metaGet(); if(m&&Array.isArray(m.list)&&m.list.length&&m.currentId) return m; }catch(e){} return null; }
  try{ const raw=localStorage.getItem(BOOKS_KEY); if(raw){ const m=JSON.parse(raw); if(m&&Array.isArray(m.list)&&m.list.length&&m.currentId) return m; } }catch(e){}
  return null;
}
function saveBooksMeta(){
  if(HAS_FS){ try{ window.bxfs.metaSet(booksMeta); }catch(e){ toast("套账索引保存失败",true); } return; }
  try{ localStorage.setItem(BOOKS_KEY,JSON.stringify(booksMeta)); }catch(e){ toast("套账索引保存失败",true); }
}

/* ===== 内存缓存 + IndexedDB 落盘 ===== */
const booksCache=new Map();      /* bookId -> state 对象，运行期唯一真相源 */
const dirtyBooks=new Set();
let persistTimer=null;
function schedulePersist(id){
  dirtyBooks.add(id);
  clearTimeout(persistTimer);
  persistTimer=setTimeout(flushPersist,250);
}
async function flushPersist(){
  const ids=[...dirtyBooks]; dirtyBooks.clear();
  for(const id of ids){
    const d=booksCache.get(id);
    if(!d){ try{ await bookDel(id); }catch(e){} continue; }
    try{ await bookPut(id,d); }
    catch(e){ toast("套账保存失败："+(e.message||e),true); }
  }
}
/* 一次性把 localStorage 里的旧套账迁到 IndexedDB，迁成功后删旧副本释放空间 */
async function migrateBooksFromLS(){
  let moved=0;
  for(const b of booksMeta.list){
    const key=bookDataKey(b.id);
    let raw=null; try{ raw=localStorage.getItem(key); }catch(e){}
    if(raw==null) continue;
    try{
      const d=JSON.parse(raw);
      if(!validState(d)) continue;
      const exist=await bookGet(b.id);
      if(!exist) await bookPut(b.id,normalize(d));
      localStorage.removeItem(key);
      moved++;
    }catch(e){ console.warn("套账迁移失败",b.id,e); }
  }
  return moved;
}
async function initBooks(){
  /* 桌面版首次启动：本地文件为空时，把旧 IndexedDB/localStorage 数据迁过来。
     迁移只补空位，不覆盖已有文件；浏览器版无操作。 */
  if(HAS_FS){ try{ const n=await migrateLegacyToFS(); if(n) console.log("已迁移旧数据条数",n); }catch(e){ console.warn("迁移跳过",e); } }
  booksMeta=loadBooksMeta();
  try{ await bookDB(); }catch(e){ toast("IndexedDB 不可用，套账可能无法保存",true); }

  if(!booksMeta){
    /* 迁移：旧版单账数据搬到默认套账 */
    let d=null;
    try{ const raw=localStorage.getItem(STORE_KEY); if(raw){ const p=JSON.parse(raw); if(validState(p)) d=normalize(p); } }catch(e){}
    if(!d) d=demoState();
    const id=newBookId();
    booksMeta={list:[{id,name:"默认套账",createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}],currentId:id};
    booksCache.set(id,d);
    try{ await bookPut(id,d); localStorage.removeItem(STORE_KEY); }catch(e){ console.warn("初始套账写入失败",e); }
    saveBooksMeta();
  }else{
    await migrateBooksFromLS();
    /* 预载全部套账到内存，后续读写全部走内存 */
    for(const b of booksMeta.list){
      try{
        const d=await bookGet(b.id);
        if(d&&validState(d)) booksCache.set(b.id,normalize(d));
        else booksCache.set(b.id,emptyState());
      }catch(e){ booksCache.set(b.id,emptyState()); }
    }
  }
  if(!booksMeta.list.some(b=>b.id===booksMeta.currentId)) booksMeta.currentId=booksMeta.list[0].id;
}
function load(){
  const id=booksMeta&&booksMeta.currentId;
  const d=id?booksCache.get(id):null;
  return d||demoState();
}
function save(){
  /* 防御：初始化未完成或异常回退时，state / booksMeta 可能缺失，避免「Cannot read properties of undefined」 */
  try{
    if(typeof state==="undefined" || !state) state=emptyState();
    if(!state.meta) state.meta={version:2,updatedAt:new Date().toISOString(),idCounter:100};
    if(typeof booksMeta==="undefined" || !booksMeta || !booksMeta.list || !booksMeta.list.length){
      const id=newBookId();
      booksMeta={list:[{id:id,name:"默认套账",createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}],currentId:id};
      saveBooksMeta();
    }
    state.meta.updatedAt=new Date().toISOString();
    const id=booksMeta.currentId;
    booksCache.set(id,state);
    const b=booksMeta.list.find(x=>x.id===id); if(b) b.updatedAt=state.meta.updatedAt;
    saveBooksMeta();
    schedulePersist(id);
    updateBackupHint();
    pushDueSync();
  }catch(err){
    console.error("save failed",err);
    try{ toast("保存失败："+(err&&err.message||err),true); }catch(_){}
  }
}
/* ===== 全套账「截止日期」→ 工作台「日程安排」同步桥 =====
   客户管理工具常被工作台以 iframe 嵌入（同源），两者共用 localStorage；
   postMessage 负责即时通知，localStorage 负责父页面后启动 / 新窗口打开时的补账。
   汇总所有套账中带「截止日期」的项目 / 跟进 / 待办，工作台按套账着色显示，事项为单一数据源。 */
const DUE_SYNC_KEY="bx_due_sync_v1";
const DUE_KIND_LABEL={project:"项目",followup:"跟进",todo:"待办"};
let _dueSyncSig="";
function collectDueItems(){
  const out=[];
  const books=(typeof booksMeta!=="undefined"&&booksMeta&&Array.isArray(booksMeta.list))?booksMeta.list:[];
  books.forEach(b=>{
    const d=booksCache.get(b.id);
    if(!d) return;
    const bid=b.id,bname=b.name;
    /* 项目信息：截止日期 */
    Object.values(d.projects||{}).forEach(p=>{
      if(p&&p.dueDate) out.push({ref:"due_"+bid+"_project_"+p.id,bookId:bid,bookName:bname,kind:"project",
        title:String(p.name||"未命名项目"),date:String(p.dueDate),done:p.status==="已完成"});
    });
    /* 跟进进度：截止日期 */
    (d.followups||[]).forEach(f=>{
      if(f&&f.dueDate) out.push({ref:"due_"+bid+"_followup_"+f.id,bookId:bid,bookName:bname,kind:"followup",
        title:String(f.title||"未命名跟进"),date:String(f.dueDate),done:f.status==="已完成"||!!f.done});
    });
    /* 其它待办：截止日期 */
    (d.todos||[]).forEach(t=>{
      if(t&&t.dueDate) out.push({ref:"due_"+bid+"_todo_"+t.id,bookId:bid,bookName:bname,kind:"todo",
        title:String(t.title||"未命名待办"),date:String(t.dueDate),done:!!t.done||t.status==="已完成"});
    });
  });
  return {books:books.map(b=>({id:b.id,name:b.name})),items:out};
}
function pushDueSync(){
  try{
    if(typeof booksMeta==="undefined"||!booksMeta) return;
    const payload=collectDueItems();
    const sig=JSON.stringify(payload);
    if(sig===_dueSyncSig) return;      /* 内容未变则不写不发，避免频繁触发 */
    _dueSyncSig=sig;
    const wrap={books:payload.books,items:payload.items,ts:Date.now()};
    try{ localStorage.setItem(DUE_SYNC_KEY,JSON.stringify(wrap)); }catch(e){}
    try{ if(window.parent&&window.parent!==window) window.parent.postMessage({__bx:"due-sync",books:payload.books,items:payload.items},"*"); }catch(e){}
  }catch(e){}
}
/* ===== 全局型号资料桥：项目管理型号 → 产品线规格书；规格书附件 → 项目管理 ===== */
const MODEL_LINK_KEY="bx_model_link_v1", MODEL_PENDING_KEY="bx_model_pending_v1", MODEL_RENAMED_KEY="bx_model_renamed_v1", MODEL_REFS_KEY="bx_model_refs_v1";
const MODEL_BRAND_ALIAS={silergy:["silergy","矽力杰"],nationz:["nationz","nation","国民技术","国民"],crmicro:["crmicro","crm","华润微"],injoinic:["injoinic","英集芯"],southchip:["southchip","南芯"],other:["韦尔","willsemi","聚鼎","其它"]};
let modelLink={v:1,items:{}},_modelSyncSig="",_modelRefsSig="";
function normModel(s){ return String(s||"").trim().toUpperCase().replace(/\s+/g,""); }
function brandKeyOf(t){ const s=String(t||"").toLowerCase(); for(const k in MODEL_BRAND_ALIAS){ if(MODEL_BRAND_ALIAS[k].some(a=>s.indexOf(a)>=0)) return k; } return "other"; }
function readModelLink(){
  try{ const o=JSON.parse(localStorage.getItem(MODEL_LINK_KEY)||"null"); if(o&&o.items&&typeof o.items==="object") modelLink=o; }catch(e){}
  if(!modelLink.items||typeof modelLink.items!=="object") modelLink.items={};
}
/* 点击型号：回到父工作台对应品牌的产品线规格书 */
function modelJumpLink(brand,model,text){
  const m=String(model||"").trim(); if(!m||m==="—") return "—";
  return '<a href="#" class="model-jump" data-model-jump="1" data-brand-key="'+esc(brandKeyOf(brand))+'" data-brand="'+esc(brand||"")+'" data-model="'+esc(m)+'" title="点击跳转到产品线规格书">'+esc(text||m)+"</a>";
}
document.addEventListener("click",e=>{
  const a=e.target.closest("[data-model-jump]"); if(!a) return;
  e.preventDefault(); e.stopPropagation();
  const payload={__bx:"goto-spec",brandKey:a.dataset.brandKey||brandKeyOf(a.dataset.brand),brand:a.dataset.brand||"",model:a.dataset.model||""};
  if(window.parent&&window.parent!==window) window.parent.postMessage(payload,"*");
  else toast("请在销售工作台中打开，才能跳转到产品线规格书",true);
},true);
function collectStateModels(d,out,seen){
  if(!d||typeof d!=="object") return;
  const add=(brand,model,spec,pkg,source)=>{
    const m=String(model||"").trim(); if(!normModel(m)) return;
    const bk=brandKeyOf(brand),key=bk+"|"+normModel(m); if(seen.has(key)) return; seen.add(key);
    out.push({brandKey:bk,brandName:String(brand||"").trim()||"其它产线",model:m,spec:String(spec||"").trim(),pkg:String(pkg||"").trim(),source:source});
  };
  Object.values(d.projects||{}).forEach(pr=>(pr.products||[]).forEach(pd=>(pd.materials||[]).forEach(m=>{
    add(m.brand,m.model,m.application||m.note||"","", "material");
  })));
  (d.quotes||[]).forEach(q=>add(q.brand,q.model,q.note||"","","quote"));
  (d.samples||[]).forEach(s=>add(s.brand,s.model||s.material,s.note||"","","sample"));
}
function modelPayload(){
  const out=[],seen=new Set();collectStateModels(state,out,seen);
  booksCache.forEach(d=>collectStateModels(d,out,seen));return out;
}
function pushModelSync(){
  try{
    const items=modelPayload(),sig=JSON.stringify(items);
    if(sig===_modelSyncSig) return;
    _modelSyncSig=sig;
    localStorage.setItem(MODEL_PENDING_KEY,JSON.stringify({items:items,ts:Date.now()}));
    if(window.parent&&window.parent!==window) window.parent.postMessage({__bx:"model-sync",items:items},"*");
  }catch(e){}
}
async function pushAllBooksModelSync(){
  try{
    const books=(booksMeta&&Array.isArray(booksMeta.list))?booksMeta.list:[];
    const out=[],seen=new Set();collectStateModels(state,out,seen);
    for(const b of books){
      if(!b||!b.id) continue;
      const d=booksCache.get(b.id)||await bookGet(b.id);
      collectStateModels(d,out,seen);
    }
    const sig=JSON.stringify(out);if(sig===_modelSyncSig) return;
    _modelSyncSig=sig;
    localStorage.setItem(MODEL_PENDING_KEY,JSON.stringify({items:out,ts:Date.now()}));
    if(window.parent&&window.parent!==window) window.parent.postMessage({__bx:"model-sync",items:out},"*");
  }catch(e){}
}
/* 型号关联明细：统计全部套账里物料 / 报价 / 送样中引用该型号的记录 */
function sampleModelOf(s){
  const m=String((s&&s.model)||"").trim();if(m)return m;
  const mat=String((s&&s.material)||"").trim();
  return mat.indexOf("/")>=0?mat.split("/").pop().trim():mat;
}
function collectBookRefs(){
  const out=[];
  const books=(typeof booksMeta!=="undefined"&&booksMeta&&Array.isArray(booksMeta.list))?booksMeta.list:[];
  books.forEach(b=>{
    const d=booksCache.get(b.id);if(!d)return;
    const bid=b.id,bname=b.name;
    Object.values(d.projects||{}).forEach(pr=>{
      (pr.products||[]).forEach(pd=>{
        (pd.materials||[]).forEach(m=>{
          const mo=String(m.model||"").trim();if(!normModel(mo))return;
          out.push({brand:String(m.brand||""),model:mo,type:"物料",owner:String(pr.name||"")+(pd.name?" · "+pd.name:""),
            date:String(pr.dueDate||""),note:String(m.application||m.note||""),extra:m.usage?"用量 "+m.usage:"",bookId:bid,bookName:bname,
            projectId:pr.id,productId:pd.id,bizKind:"project",bizId:pd.id});
        });
      });
    });
    (d.quotes||[]).forEach(q=>{
      const mo=String(q.model||"").trim();if(!normModel(mo))return;
      out.push({brand:String(q.brand||""),model:mo,type:"报价",owner:String(q.customer||""),date:String(q.date||""),
        note:String(q.note||""),extra:q.amount?"金额 "+q.amount:"",bookId:bid,bookName:bname,
        projectId:String(q.projectId||""),productId:String(q.productId||""),bizKind:"quote",bizId:q.id});
    });
    (d.samples||[]).forEach(s=>{
      const mo=sampleModelOf(s);if(!normModel(mo))return;
      let prodId=String(s.productId||"");
      const pr=d.projects&&d.projects[s.projectId];
      if(!prodId&&pr)(pr.products||[]).forEach(pd=>(pd.materials||[]).forEach(m=>{if(String(m.model||"").trim()===mo)prodId=pd.id}));
      out.push({brand:String(s.brand||""),model:mo,type:"送样",owner:String(s.customer||""),date:String(s.date||""),
        note:String(s.note||""),extra:s.qty?"数量 "+s.qty:"",bookId:bid,bookName:bname,
        projectId:String(s.projectId||""),productId:prodId,bizKind:"sample",bizId:s.id});
    });
  });
  return out;
}
/* 产品数统计：遍历全部套账的所有项目产品，供父页面工作台「客户项目汇总 / 在推产品」关联 */
function collectProductStats(){
  const byBook=[],books=(typeof booksMeta!=="undefined"&&booksMeta&&Array.isArray(booksMeta.list))?booksMeta.list:[];
  let total=0;
  books.forEach(b=>{
    const d=booksCache.get(b.id);if(!d)return;
    let n=0;const products=[];
    Object.values(d.projects||{}).forEach(pr=>{
      (pr.products||[]).forEach(pd=>{
        n++;
        const mats=(pd.materials||[]);
        const brands=Array.from(new Set(mats.map(m=>String(m.brand||"").trim()).filter(Boolean)));
        const models=Array.from(new Set(mats.map(m=>String(m.model||"").trim()).filter(Boolean)));
        products.push({
          bookId:String(b.id||""),
          projectId:String(pr.id||""),
          productId:String(pd.id||""),
          name:String(pd.name||""),
          project:String(pr.name||""),
          status:String(pr.status||""),
          owner:String(pd.owner&&d.people&&d.people[pd.owner]?d.people[pd.owner].name:(pd.owner||"")),
          brand:brands.join(" / "),
          model:models.slice(0,3).join(" / ")+(models.length>3?" …":""),
          note:String(pd.note||"")
        });
      });
    });
    total+=n;byBook.push({bookName:String(b.name||""),count:n,products:products});
  });
  return {total:total,byBook:byBook};
}
function pushModelRefs(){
  try{
    if(typeof booksMeta==="undefined"||!booksMeta)return;
    const items=collectBookRefs(),prodStats=collectProductStats(),sig=JSON.stringify({items:items,prodStats:prodStats});
    if(sig===_modelRefsSig)return;
    _modelRefsSig=sig;
    localStorage.setItem(MODEL_REFS_KEY,JSON.stringify({items:items,prodStats:prodStats,ts:Date.now()}));
    if(window.parent&&window.parent!==window)window.parent.postMessage({__bx:"model-refs",items:items,prodStats:prodStats},"*");
  }catch(e){}
}
function globalModelAtt(brand,model){
  const key=brandKeyOf(brand)+"|"+normModel(model),it=modelLink.items[key];
  return it&&it.attachment&&it.attachment.url?Object.assign({key:key},it.attachment):null;
}
function fileIconHTML(name){
  const e=String(name||"").split(".").pop().toLowerCase();
  return ({pdf:"📕",ppt:"📊",pptx:"📊",doc:"📘",docx:"📘",xls:"📗",xlsx:"📗",csv:"📗",png:"🖼️",jpg:"🖼️",jpeg:"🖼️",gif:"🖼️",webp:"🖼️",bmp:"🖼️",zip:"📦",rar:"📦","7z":"📦",txt:"📄"})[e]||"📎";
}
function attCellHTML(a,brand,model){
  if(a) return fileIconHTML(a.name)+" "+attLinkHTML(a);
  const g=globalModelAtt(brand,model);
  return g?'<a class="attach-link" href="#" data-global-att="'+esc(g.key)+'" title="'+esc(g.name||"")+'">'+fileIconHTML(g.name)+' '+esc(trunc(g.name||"附件",18))+"</a>":"—";
}
function applyModelRename(d){
  if(!d||!normModel(d.oldModel)||!String(d.newModel||"").trim()) return;
  const oldN=normModel(d.oldModel),newM=String(d.newModel).trim();
  const fix=d2=>{
    if(!d2||typeof d2!=="object") return false;
    let changed=false;
    const match=v=>normModel(v)===oldN;
    Object.values(d2.projects||{}).forEach(pr=>(pr.products||[]).forEach(pd=>(pd.materials||[]).forEach(m=>{
      if(match(m.model)){m.model=newM;changed=true}
      if(match(m.material)){m.material=newM;changed=true}
    })));
    (d2.quotes||[]).forEach(q=>{if(match(q.model)){q.model=newM;changed=true}});
    (d2.samples||[]).forEach(s=>{
      if(match(s.model)){s.model=newM;changed=true}
      if(match(s.material)){s.material=newM;changed=true}
    });
    return changed;
  };
  let touched=fix(state);
  booksCache.forEach((d2,id)=>{if(fix(d2)){touched=true;dirtyBooks.add(id);schedulePersist(id)}});
  if(touched){
    save();_modelSyncSig="";pushModelSync();
    if(currentTab==="project"||currentTab==="quote"||currentTab==="sample") render();
  }
}
readModelLink();
/* 从规格书关联明细跳来：切套账 → 切项目/报价/送样标签 → 高亮项目/产品或业务行 */
function gotoProjectFromParent(d){
  const bid=String(d.bookId||"");
  const apply=()=>{
    clearFocusHighlights();
    if(d.projectId) focusProjectId=d.projectId;
    if(d.productId) focusProductId=d.productId;
    if((d.bizKind==="quote"||d.bizKind==="sample")&&d.bizId) focusBiz={kind:d.bizKind,id:d.bizId};
    switchTab(focusBiz?focusBiz.kind:"project");
    setTimeout(()=>{
      let el=null;
      if(d.productId) el=document.getElementById("product-"+d.productId);
      else if(focusBiz) el=document.querySelector('tr[data-biz-row="'+focusBiz.id+'"]');
      else if(d.projectId) el=document.querySelector(".project-card.flash");
      if(el&&el.scrollIntoView) el.scrollIntoView({block:"center",behavior:"smooth"});
    },90);
  };
  if(bid&&typeof booksMeta!=="undefined"&&booksMeta&&bid!==booksMeta.currentId&&booksMeta.list.some(b=>b.id===bid)){
    switchBook(bid,{silent:true});setTimeout(apply,90);
  }else apply();
}
window.addEventListener("message",e=>{
  const d=e.data;if(!d) return;
  if(d.__bx==="model-link-changed"){readModelLink();if(currentTab==="project") render()}
  if(d.__bx==="model-renamed")applyModelRename(d);
  if(d.__bx==="goto-project")gotoProjectFromParent(d);
});
window.addEventListener("storage",e=>{
  if(e.key===MODEL_RENAMED_KEY&&e.newValue){try{applyModelRename(JSON.parse(e.newValue))}catch(err){}}
});
function newId(p){ state.meta.idCounter=(state.meta.idCounter||0)+1; return p+"_"+state.meta.idCounter; }
/* 切换套账：先保存当前账，再载入目标账 */
function switchBook(id,opts={}){
  if(!booksMeta||id===booksMeta.currentId) return;
  if(!booksMeta.list.some(b=>b.id===id)){ toast("套账不存在",true); return; }
  save();
  booksMeta.currentId=id; saveBooksMeta();
  state=load();
  layoutData=null; hoverDropId=null; activeEdge=null;
  closeDrawer(); closeModal(); closeNodePopover(); hidePicker();
  renderBookSelect();
  render();
  if(currentTab==="org") setTimeout(fitGraph,0);
  if(!opts.silent) toast("已切换到「"+bookName(id)+"」");
}
function createBook(){
  openFormModal({title:"新建套账",fields:[["name","客户 / 套账名称","text","例如：华南电子"]],onSubmit:v=>{
    const name=String(v.name||"").trim(); if(!name){ toast("请输入套账名称",true); return false; }
    if(booksMeta.list.some(b=>b.name===name)){ toast("已存在同名套账",true); return false; }
    save();
    const id=newBookId(), now=new Date().toISOString();
    booksMeta.list.push({id,name,createdAt:now,updatedAt:now});
    booksMeta.currentId=id; saveBooksMeta();
    const fresh=emptyState();
    booksCache.set(id,fresh);
    bookPut(id,fresh).catch(e=>toast("套账创建失败："+(e.message||e),true));
    state=load();
    layoutData=null; closeDrawer(); closeModal(); renderBookSelect(); render();
    if(currentTab==="org") setTimeout(fitGraph,0);
    toast("已新建套账「"+name+"」");
  },submitText:"新建"});
}
function renameBook(){
  const id=booksMeta.currentId;
  openFormModal({title:"重命名套账",fields:[["name","客户 / 套账名称","text"]],values:{name:bookName(id)},onSubmit:v=>{
    const name=String(v.name||"").trim(); if(!name){ toast("请输入套账名称",true); return false; }
    if(booksMeta.list.some(b=>b.name===name&&b.id!==id)){ toast("已存在同名套账",true); return false; }
    const b=booksMeta.list.find(x=>x.id===id); if(b){ b.name=name; b.updatedAt=new Date().toISOString(); }
    saveBooksMeta(); renderBookSelect(); pushDueSync(); toast("已重命名为「"+name+"」");
  },submitText:"保存"});
}
function deleteBook(){
  const id=booksMeta.currentId, name=bookName(id);
  if(booksMeta.list.length<=1){ toast("至少保留一个套账",true); return; }
  openChoice("删除套账","将删除套账「"+name+"」及其全部数据，不可撤销。确定继续？建议先打包备份。",[
    {label:"取消"},
    {label:"确认删除",cls:"btn-danger",onClick:async()=>{
      booksMeta.list=booksMeta.list.filter(b=>b.id!==id);
      booksCache.delete(id);
      try{ await bookDel(id); }catch(e){}
      booksMeta.currentId=booksMeta.list[0].id; saveBooksMeta();
      state=load(); layoutData=null; closeDrawer(); closeModal(); renderBookSelect(); render();
      if(currentTab==="org") setTimeout(fitGraph,0);
      toast("已删除套账「"+name+"」");
    }}
  ]);
}
function renderBookSelect(){
  const sel=$("#bookSelect"); if(!sel) return;
  sel.innerHTML=booksMeta.list.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.name)+"</option>").join("");
  sel.value=booksMeta.currentId;
  const btn=$("#bookSelectBtn"); if(btn){
    const cur=booksMeta.list.find(x=>x.id===booksMeta.currentId);
    btn.textContent=cur?cur.name:"选择套账";
    btn.title="点击选择 / 按住套账名拖动排序";
  }
  renderBookPanel();
}
function renderBookPanel(){
  const box=$("#bookPanelList"); if(!box||!booksMeta) return;
  box.innerHTML=booksMeta.list.map(b=>'<div class="book-item'+(b.id===booksMeta.currentId?' on':'')+'" draggable="true" data-book-id="'+esc(b.id)+'" title="拖动排序 · 点击切换"><span class="book-grip">⠿</span><span class="book-item-name">'+esc(b.name)+'</span>'+(b.id===booksMeta.currentId?'<span class="book-cur">当前</span>':'')+'</div>').join("");
}
function toggleBookPanel(force){
  const p=$("#bookPanel"); if(!p) return;
  const show=(typeof force==="boolean")?force:!p.classList.contains("show");
  p.classList.toggle("show",show);
  if(show) renderBookPanel();
}
let dragBookId=null;
function bindBookPanel(){
  const btn=$("#bookSelectBtn"),box=$("#bookPanelList"),label=document.querySelector(".book-switch .book-label");
  btn?.addEventListener("click",e=>{e.stopPropagation();toggleBookPanel();});
  label?.addEventListener("click",e=>{e.stopPropagation();toggleBookPanel();});
  document.addEventListener("click",e=>{if(!e.target.closest("#bookSwitch"))toggleBookPanel(false);});
  box?.addEventListener("click",e=>{const it=e.target.closest(".book-item");if(!it)return;toggleBookPanel(false);switchBook(it.dataset.bookId);});
  box?.addEventListener("dragstart",e=>{const it=e.target.closest(".book-item");if(!it)return;dragBookId=it.dataset.bookId;it.classList.add("dragging");e.dataTransfer.effectAllowed="move";try{e.dataTransfer.setData("text/plain",dragBookId);}catch(_){}});
  box?.addEventListener("dragover",e=>{
    e.preventDefault();
    const it=e.target.closest(".book-item");if(!it||!dragBookId||it.dataset.bookId===dragBookId)return;
    const r=it.getBoundingClientRect(),after=e.clientY>r.top+r.height/2;
    const dragged=box.querySelector(".book-item.dragging");if(!dragged)return;
    box.querySelectorAll(".book-item").forEach(x=>x.classList.remove("dragover"));
    it.classList.add("dragover");
    box.insertBefore(dragged,after?it.nextSibling:it);
  });
  box?.addEventListener("drop",e=>{
    e.preventDefault();if(!dragBookId)return;
    const order=Array.from(box.querySelectorAll(".book-item")).map(x=>x.dataset.bookId);
    const map={};booksMeta.list.forEach(b=>map[b.id]=b);
    const sorted=order.map(id=>map[id]).filter(Boolean);
    if(sorted.length===booksMeta.list.length){booksMeta.list=sorted;saveBooksMeta();renderBookSelect();toast("套账顺序已保存");}
    dragBookId=null;
  });
  box?.addEventListener("dragend",()=>{box.querySelectorAll(".book-item").forEach(x=>x.classList.remove("dragging","dragover"));dragBookId=null;});
}
if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",bindBookPanel); else bindBookPanel();
$("#bookSelect")?.addEventListener("change",e=>switchBook(e.target.value));
/* 套账增删改按钮用内联 onclick 绑定（见顶部按钮），此处不再重复绑定 */
/* 负责人字段统一读为数组（兼容旧的单字符串数据） */
function roleIds(pd,role){
  const v=pd&&pd.roles?pd.roles[role]:null;
  if(Array.isArray(v)) return v.filter(id=>state.people[id]);
  return v&&state.people[v]?[v]:[];
}
function pdOwner(pd){ return pd&&pd.owner&&state.people[pd.owner]?pd.owner:""; }
function personName(id){ return state.people[id] ? state.people[id].name : ""; }
/* 组织节点负责人显示名：优先档案关联，其次自由输入的姓名文本 */
function orgPersonName(n){
  if(!n) return "";
  if(n.personId && state.people[n.personId]) return state.people[n.personId].name;
  return n.personName||"";
}
/* 统一处理负责人输入：若文本与档案姓名完全一致则关联 personId，否则存为自由文本 personName */
function applyOrgPerson(node, personId, textName){
  const name=String(textName||"").trim();
  const match=Object.values(state.people).find(p=>p.name===name);
  if(match){ node.personId=match.id; node.personName=""; }
  else if(name){ node.personId=null; node.personName=name; }
  else { node.personId=null; node.personName=""; }
}
function personChip(id,anchor){
  const tip=anchor&&anchor.indexOf("biz~")===0?"点击选择人员":"点击选择负责人（可多选）";
  const empty='<span class="chip-empty"'+(anchor?' data-picker-anchor="'+esc(anchor)+'" title="'+tip+'"':'')+'>未分配</span>';
  if(Array.isArray(id)){
    const ids=id.filter(x=>state.people[x]);
    return ids.length?ids.map(x=>'<button class="chip" data-person-id="'+esc(x)+'">'+esc(state.people[x].name)+'</button>').join(""):empty;
  }
  return id && state.people[id] ? '<button class="chip" data-person-id="'+esc(id)+'">'+esc(state.people[id].name)+'</button>' : empty;
}
function updateBackupHint(){
  const el=$("#backupHint"); if(!el) return;
  const t=state&&state.meta&&state.meta.lastBackupAt;
  if(!t){ el.textContent="⚠ 尚未备份数据"; el.className="backup-hint warn"; }
  else { const days=Math.floor((Date.now()-new Date(t).getTime())/86400000); el.textContent=days>=7?"⚠ 已 "+days+" 天未备份":"✓ 已备份 "+fmtDate(t); el.className="backup-hint"+(days>=7?" warn":""); }
}
let currentTab="org", focusProjectId=null, focusProductId=null, focusBiz=null;
/* 全局跳转高亮：统一清除项目卡片 / 产品 / 业务行 / 索引行的选定方框，任意鼠标点击均可取消 */
function clearFocusHighlights(){
  focusProjectId=null; focusProductId=null; focusBiz=null;
  document.querySelectorAll(".project-card.flash,.product.flash,tr.flash[data-biz-row],.alpha-flash").forEach(el=>el.classList.remove("flash","alpha-flash"));
}
function render(){
  pushDueSync();   /* 切套账 / 恢复数据后 state 被替换，也需刷新同步快照 */
  pushModelSync(); /* 型号同步：项目 / 报价 / 送样中的型号 → 对应品牌规格书 */
  pushModelRefs(); /* 关联明细：全部套账中引用各型号的记录 → 规格书关联列 */
  updateBackupHint();
  if(currentTab==="org") renderOrg();
  else if(currentTab==="project") renderProjects();
  else if(currentTab==="quote") renderQuotes();
  else if(currentTab==="sample") renderSamples();
  else if(currentTab==="people") renderPeople();
  else if(currentTab==="followup") renderFollowup();
  else if(currentTab==="todo") renderTodo();
}
function switchTab(tab){
  currentTab=tab;
  /* hash 路由：让工作台 iframe / 深链接能直接定位到具体标签 */
  if(tabFromHash()!==tab){ try{ history.replaceState(null,"","#"+tab); }catch(e){} }
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));
  document.querySelectorAll(".view").forEach(v=>v.classList.remove("active"));
  const view=$("#view-"+tab); if(view) view.classList.add("active");
  render();
  if(tab==="org") setTimeout(fitGraph,0);
  closeNodePopover();
}
/* hash 路由工具：把 #project 之类解析成合法 tab，非法值返回 null（不跳转） */
function tabFromHash(){
  const h=String(location.hash||"").replace(/^#\/?/,"").trim().toLowerCase();
  return DEFAULT_TAB_ORDER.indexOf(h)>=0?h:null;
}
/* 标签顺序固定：不可拖动，始终按默认顺序 */
function applyTabOrder(){
  const nav=$("#tabs");
  nav.querySelectorAll(".tab").forEach(b=>b.remove());
  DEFAULT_TAB_ORDER.forEach(k=>{
    const b=document.createElement("button");
    b.className="tab"+(k===currentTab?" active":""); b.dataset.tab=k;
    b.textContent=TAB_LABELS[k];
    nav.appendChild(b);
  });
  state.meta.tabOrder=DEFAULT_TAB_ORDER.slice();
}
$("#tabs").addEventListener("click",e=>{ const b=e.target.closest(".tab"); if(b) switchTab(b.dataset.tab); });

/* ==================== 2. 通用弹窗 ==================== */
let modalSubmit=null;
function openFormModal({title,fields,values={},onSubmit,submitText="保存",extraButtons=[]}){
  clearPersonLists();
  $("#modalTitle").textContent=title;
  $("#modalBody").innerHTML='<div class="form-grid">'+fields.map(f=>{
    const key=f[0],label=f[1],type=f[2],full=type==="textarea"?" full":"";
    const val=values[key]==null?"":values[key];
    let ctrl;
    if(type.startsWith("select:")){
      const opts=type.slice(7).split(",");
      if(f[3]===true||opts.indexOf(val)<0) opts.unshift("");
      ctrl='<select data-key="'+key+'">'+opts.map(o=>'<option value="'+esc(o)+'"'+(o===val?" selected":"")+'>'+(o===""?"（无）":esc(o))+'</option>').join("")+"</select>";
    } else if(type==="textarea") ctrl='<textarea data-key="'+key+'" placeholder="'+esc(f[3]||"")+'">'+esc(val)+"</textarea>";
    else if(type==="file") ctrl='<input type="file" data-key="'+key+'" data-no-value="1">';
    else ctrl='<input type="text"'+(type==="date"?' data-date-input="1" inputmode="numeric" maxlength="10"':'')+' data-key="'+key+'" value="'+esc(val)+'" placeholder="'+(type==="date"?"":esc(f[3]||""))+'">';
    return '<div class="form-field'+full+'"><label>'+esc(label)+'</label>'+ctrl+"</div>";
  }).join("")+"</div>";
  $("#modalFoot").innerHTML=extraButtons.map((b,i)=>'<button class="btn" data-extra="'+i+'">'+esc(b.label)+"</button>").join("")+'<button class="btn" data-modal="cancel">取消</button><button class="btn btn-primary" data-modal="ok">'+esc(submitText)+"</button>";
  $("#modalWrap").classList.add("show");
  modalSubmit=onSubmit;
  $("#modalBody").querySelector("input,select,textarea")?.focus();
}
function openChoice(title,msg,buttons){
  $("#modalTitle").textContent=title;
  $("#modalBody").innerHTML='<div class="modal-msg">'+esc(msg)+"</div>";
  $("#modalFoot").innerHTML=buttons.map((b,i)=>'<button class="btn '+(b.cls||"")+'" data-extra="'+i+'">'+esc(b.label)+"</button>").join("");
  modalSubmit=null;
  $("#modalWrap").classList.add("show");
}
function closeModal(){ $("#modalWrap").classList.remove("show"); $("#modalWrap .modal").classList.remove("wide"); clearPersonLists(); modalSubmit=null; }
$("#modalFoot").addEventListener("click",e=>{
  const b=e.target.closest("button"); if(!b) return;
  if(b.dataset.modal==="cancel"){ closeModal(); return; }
  if(b.dataset.modal==="ok"){
    let badDate=null;
    $("#modalBody").querySelectorAll("[data-date-input]").forEach(el=>{ if(!validateDateField(el)&&!badDate) badDate=el; });
    if(badDate){ badDate.focus(); return; }
    const values={}; $("#modalBody").querySelectorAll("[data-key]").forEach(el=>{ if(!el.dataset.noValue) values[el.dataset.key]=el.value; });
    let r;
    try{ r=modalSubmit ? modalSubmit(values) : undefined; }catch(err){ toast("保存失败："+(err.message||err),true); return; }
    if(r===false) return;
    if(r && typeof r.then==="function"){
      b.disabled=true;
      r.then(ok=>{ if(ok!==false) closeModal(); }).catch(err=>{ toast("保存失败："+(err.message||err),true); }).finally(()=>{ b.disabled=false; });
      return;
    }
    closeModal(); return;
  }
  if(b.dataset.extra!=null){
    const btn=$("#modalFoot").querySelectorAll("[data-extra]")[Number(b.dataset.extra)];
    if(btn && btn._fn){
      try{
        const r=btn._fn();
        /* 异步确认（导入/恢复/删除套账）：等它跑完再关窗，异常给出可见提示 */
        if(r && typeof r.then==="function"){
          b.disabled=true;
          r.then(()=>{ closeModal(); }).catch(err=>{ toast("操作失败："+((err&&err.message)||err),true); }).finally(()=>{ b.disabled=false; });
          return;
        }
      }catch(err){ toast("操作失败："+((err&&err.message)||err),true); return; }
    }
  }
  closeModal();
});
// 给 extraButtons 绑定回调（渲染后立即绑定）
const _origOpenForm=openFormModal;
openFormModal=function(opts){ _origOpenForm(opts); bindExtra(opts.extraButtons||[]); };
const _origChoice=openChoice;
openChoice=function(title,msg,buttons){ _origChoice(title,msg,buttons); bindExtra(buttons); };
function bindExtra(buttons){ const els=$("#modalFoot").querySelectorAll("[data-extra]"); els.forEach((el,i)=>{ if(buttons[i]&&buttons[i].onClick) el._fn=buttons[i].onClick; }); }
/* 仅当鼠标在遮罩上按下并在遮罩上松开才关闭；拖选文字时松开落到遮罩不会误关 */
let modalMaskDown=false;
$("#modalWrap").addEventListener("mousedown",e=>{ modalMaskDown=(e.target===$("#modalWrap")); });
$("#modalWrap").addEventListener("click",e=>{ if(e.target===$("#modalWrap")&&modalMaskDown){ modalMaskDown=false; closeModal(); return; } modalMaskDown=false; });

/* ==================== 3. 人员档案 + 抽屉 ==================== */
let zhCollator=null,peopleActiveAlpha="";
function zhSortCollator(){
  if(!zhCollator){
    try{ zhCollator=new Intl.Collator("zh-CN"); }
    catch(e){ zhCollator={compare:(a,b)=>String(a||"").localeCompare(String(b||""))}; }
  }
  return zhCollator;
}
const ZH_INITIAL_BOUNDS=[["A","阿"],["B","八"],["C","擦"],["D","搭"],["E","鹅"],["F","发"],["G","嘎"],["H","哈"],["J","击"],["K","喀"],["L","拉"],["M","妈"],["N","拿"],["O","哦"],["P","啪"],["Q","期"],["R","然"],["S","撒"],["T","塌"],["W","挖"],["X","昔"],["Y","压"],["Z","匝"]];
const ZH_SURNAME_INITIALS={"曾":"Z","查":"Z","仇":"Q","单":"S","解":"X","区":"O","朴":"P","覃":"Q","冼":"X","相":"X","宿":"S","缪":"M"};
function pinyinInitial(name){
  const s=String(name||"").trim(); if(!s) return "#";
  const ch=s.charAt(0);
  if(/[A-Za-z]/.test(ch)) return ch.toUpperCase();
  if(ZH_SURNAME_INITIALS[ch]) return ZH_SURNAME_INITIALS[ch];
  if(/[\u4e00-\u9fa5]/.test(ch)){
    const c=zhSortCollator(); let ret="#";
    for(const [letter,bound] of ZH_INITIAL_BOUNDS){ if(c.compare(ch,bound)>=0) ret=letter; else break; }
    return ret;
  }
  return "#";
}
function comparePeopleName(a,b){
  const ia=pinyinInitial(a.name),ib=pinyinInitial(b.name);
  if(ia!=="#"||ib!=="#"){
    if(ia==="#") return 1;
    if(ib==="#") return -1;
    if(ia!==ib) return ia<ib?-1:1;
  }
  return zhSortCollator().compare(String(a.name||""),String(b.name||""));
}
function renderAlphaIndex(list){
  const wrap=$("#peopleAlphaIndex"); if(!wrap) return;
  const counts={}; list.forEach(p=>{ const a=pinyinInitial(p.name); counts[a]=(counts[a]||0)+1; });
  const letters="ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").concat(["#"]);
  wrap.innerHTML=letters.map(l=>'<button type="button" data-alpha="'+l+'"'+(counts[l]?"":" disabled")+(peopleActiveAlpha===l?' class="active"':"")+' title="'+(counts[l]?counts[l]+" 人":"暂无")+'">'+l+"</button>").join("");
}
function renderPeople(){
  const kw=$("#peopleSearch").value.trim().toLowerCase();
  const all=Object.values(state.people);
  let list=all.filter(p=>!kw || [p.name,p.phone,p.email,p.hometown,p.dept,p.position].some(v=>String(v||"").toLowerCase().includes(kw)));
  const ui=bizUi.people,PEOPLE_FILTER_KEYS=["dept","position","keynote"];
  if(ui.sort&&PEOPLE_FILTER_KEYS.indexOf(ui.sort.replace("-",""))<0) ui.sort="";
  Object.keys(ui.filter).forEach(k=>{
    if(PEOPLE_FILTER_KEYS.indexOf(k)<0) return;
    const set=ui.filter[k]; if(!set||!set.size) return;
    const c=BIZ_COLS.people.find(x=>x.k===k); if(c) list=list.filter(p=>set.has(String(c.v(p))));
  });
  const leftFirst=p=>p.status==="已离职"?1:0;
  const baseCmp=(a,b)=>{
    if(ui.sort){
      const desc=ui.sort.charAt(0)==="-",k=ui.sort.replace("-",""),c=BIZ_COLS.people.find(x=>x.k===k);
      if(c) return String(c.v(a)).localeCompare(String(c.v(b)),undefined,{numeric:true})*(desc?-1:1);
    }
    return comparePeopleName(a,b);
  };
  list.sort((a,b)=>leftFirst(a)-leftFirst(b)||baseCmp(a,b));
  renderAlphaIndex(list);
  const hasFilter=PEOPLE_FILTER_KEYS.some(k=>ui.filter[k]&&ui.filter[k].size)||!!ui.sort;
  $("#peopleCount").textContent="共 "+all.length+" 人"+((kw||hasFilter)?"（筛出 "+list.length+" 人）":"");
  if(!list.length){ $("#peopleTableWrap").innerHTML='<div class="empty">'+(all.length?"没有匹配的人员":"还没有人员档案，点击右上角「新增人员」开始")+"</div>"; return; }
  const order=bizOrder("people"),by={}; BIZ_COLS.people.forEach(c=>{ by[c.k]=c; });
  const cell=(c,p)=>{
    const v=c.v(p);
    if(c.k==="name") return '<button class="link-name'+(p.gender==="女"?" female":"")+'" data-person-id="'+esc(p.id)+'">'+esc(v)+"</button>";
    if(c.k==="keynote") return Number(v)>0?'<span class="stars">'+starText(v)+"</span>":'<span class="muted">—</span>';
    if(c.k==="address") return esc(trunc(v,18));
    if(c.k==="dept"||c.k==="position") return esc(v||"—");
    if(c.k==="projects"){ const ps=personProductInfo(p.id); return ps.length?ps.map(pd=>'<button class="link-project" data-goto-product="'+esc(pd.projectId)+'|'+esc(pd.productId)+'" title="'+esc(pd.projectName+" · "+pd.name+" · "+pd.roles.join("/"))+'">'+esc(pd.name)+"</button>").join("、"):"—"; }
    if(c.k==="biz"){ const b=personBizInfo(p.id),n=b.quotes.length+b.samples.length+b.followups.length+b.todos.length;
      if(!n) return '<span class="muted">—</span>';
      const seg=[];
      if(b.quotes.length) seg.push("报价 "+b.quotes.length);
      if(b.samples.length) seg.push("送样 "+b.samples.length);
      if(b.followups.length) seg.push("跟进 "+b.followups.length);
      if(b.todos.length) seg.push("待办 "+b.todos.length);
      return '<button class="link-project" data-goto-person-biz="'+esc(p.id)+'" title="点击查看详情">'+esc(seg.join(" · "))+"</button>";
    }
    return esc(v);
  };
  const heads=order.map(k=>{
    const c=by[k],canFilter=PEOPLE_FILTER_KEYS.indexOf(k)>=0;
    const filtered=ui.filter[k]&&ui.filter[k].size,mark=ui.sort.replace("-","")===k?(ui.sort.charAt(0)==="-"?" ↓":" ↑"):"";
    return '<th class="col-filter-th'+(filtered?" filtered":"")+'" data-kind="people" data-col="'+k+'" title="'+(canFilter?"单击筛选 · ":"")+'按住表头左右拖动查看">'+esc(c.label)+(canFilter?'<button class="col-filter" title="筛选">▾</button><span class="sort-mark">'+mark+"</span>":"")+"</th>";
  }).join("")+'<th style="width:78px">操作</th>';
  const colCount=order.length+1;
  const activeList=list.filter(p=>p.status!=="已离职"),leftList=list.filter(p=>p.status==="已离职");
  const groupRow=(label,arr)=>arr.length?'<tr class="people-group-row"><td colspan="'+colCount+'">'+label+'（'+arr.length+' 人）</td></tr>':"";
  const peopleRows=arr=>arr.map(p=>'<tr data-alpha="'+esc(pinyinInitial(p.name))+'"'+(p.status==="已离职"?' class="people-left-row"':"")+'>'+order.map(k=>"<td>"+cell(by[k],p)+"</td>").join("")+
    '<td><button class="btn-icon" data-edit-person="'+esc(p.id)+'" title="编辑">✎</button><button class="btn-icon" data-del-person="'+esc(p.id)+'" title="删除">🗑</button></td></tr>').join("");
  $("#peopleTableWrap").innerHTML='<table><thead><tr>'+heads+"</tr></thead><tbody>"+groupRow("在职人员",activeList)+peopleRows(activeList)+groupRow("已离职人员",leftList)+peopleRows(leftList)+"</tbody></table>";
}
$("#peopleSearch").addEventListener("input",renderPeople);
$("#peopleAlphaIndex").addEventListener("click",e=>{
  const b=e.target.closest("[data-alpha]"); if(!b||b.disabled) return;
  peopleActiveAlpha=b.dataset.alpha;
  $("#peopleAlphaIndex").querySelectorAll("[data-alpha]").forEach(x=>x.classList.toggle("active",x.dataset.alpha===peopleActiveAlpha));
  const row=Array.from($("#peopleTableWrap").querySelectorAll("tr[data-alpha]")).find(x=>x.dataset.alpha===peopleActiveAlpha);
  if(row){
    row.scrollIntoView({block:"center",behavior:"smooth"});
    row.classList.add("alpha-flash");
    setTimeout(()=>row.classList.remove("alpha-flash"),1600);
  }
});
$("#addPersonBtn").addEventListener("click",()=>openDrawer(null,true));
$("#peopleTableWrap").addEventListener("click",e=>{
  const go=e.target.closest("[data-goto-project]"); if(go){ focusProjectId=go.dataset.gotoProject; switchTab("project"); return; }
  const gp=e.target.closest("[data-goto-product]"); if(gp){ const [pid,pdid]=gp.dataset.gotoProduct.split("|"); focusProductId=pdid; switchTab("project"); return; }
  const pb=e.target.closest("[data-goto-person-biz]"); if(pb){ openDrawer(pb.dataset.gotoPersonBiz,false); return; }
  const ed=e.target.closest("[data-edit-person]"); if(ed){ openDrawer(ed.dataset.editPerson,true); return; }
  const dl=e.target.closest("[data-del-person]"); if(dl){ deletePerson(dl.dataset.delPerson); return; }
});
$("#peopleTableWrap").addEventListener("dblclick",e=>{
  const link=e.target.closest("[data-person-id]");
  if(link){ e.preventDefault(); openDrawer(link.dataset.personId,true); return; }
  const tr=e.target.closest("tr");
  if(tr&&tr.querySelector("[data-edit-person]")) openDrawer(tr.querySelector("[data-edit-person]").dataset.editPerson,true);
});
function findPersonRefs(pid){
  const refs=[];
  Object.values(state.org.nodes).forEach(n=>{ if(n.personId===pid) refs.push("组织架构："+n.name); });
  Object.values(state.projects).forEach(pr=>{
    pr.products.forEach(pd=>{
      if(pdOwner(pd)===pid) refs.push(pr.name+" / "+pd.name+" / 负责人");
      ROLES.forEach(r=>{ if(roleIds(pd,r[0]).indexOf(pid)>=0) refs.push(pr.name+" / "+pd.name+" / "+r[1]); });
    });
  });
  state.followups.forEach(f=>{ if(f.personId===pid) refs.push("跟进："+f.title); });
  state.todos.forEach(t=>{ if(t.personId===pid) refs.push("待办："+t.title); });
  (state.quotes||[]).forEach(q=>{ if(q.contactId===pid) refs.push("报价对接："+(q.brand||"")+(q.model||"")); });
  (state.samples||[]).forEach(s=>{ if(s.personId===pid) refs.push("送样："+(s.material||"")); });
  return refs;
}
function deletePerson(id){
  const p=state.people[id]; if(!p) return;
  const refs=findPersonRefs(id);
  openChoice("删除人员",'确定删除「'+p.name+"」？"+(refs.length?"\n\n该人员被 "+refs.length+" 处引用：\n"+refs.slice(0,8).join("\n")+(refs.length>8?"\n…":"")+"\n\n删除后这些位置将变为「未分配」。":""),[
    {label:"取消"},
    {label:"确认删除",cls:"btn-danger",onClick:()=>{
      Object.values(state.org.nodes).forEach(n=>{ if(n.personId===id) n.personId=null; });
      Object.values(state.projects).forEach(pr=>{
        pr.members=(pr.members||[]).filter(m=>m.personId!==id);
        pr.products.forEach(pd=>{ if(pd.owner===id) pd.owner=""; ROLES.forEach(r=>{ const v=pd.roles[r[0]]; pd.roles[r[0]]=Array.isArray(v)?v.filter(x=>x!==id):(v===id?"":v); }); });
      });
      state.followups.forEach(f=>{ if(f.personId===id) f.personId=""; });
      state.todos.forEach(t=>{ if(t.personId===id) t.personId=""; });
      (state.quotes||[]).forEach(q=>{ if(q.contactId===id){ q.contactId=""; q.contact=""; } });
      (state.samples||[]).forEach(s=>{ if(s.personId===id) s.personId=""; });
      delete state.people[id]; save(); render(); if($("#drawer").classList.contains("show")) closeDrawer(); toast("已删除人员");
    }}
  ]);
}
let drawerState={id:null,edit:false,biz:null};
function openDrawer(id,edit){ drawerState={id:id,edit:!!edit,biz:null}; $("#drawer").classList.add("show"); $("#overlay").classList.add("show"); renderDrawer(); }
function openBizDrawer(biz,id){ drawerState={id:id,edit:false,biz:biz}; pendingQuoteFile=null; pendingSampleFile=null; $("#drawer").classList.add("show"); $("#overlay").classList.add("show"); renderDrawer(); }
function closeDrawer(){ closeCombo(); $("#drawer").classList.remove("show"); $("#overlay").classList.remove("show"); drawerState={id:null,edit:false,biz:null}; }
$("#drawerClose").addEventListener("click",closeDrawer);
$("#drawerBody").addEventListener("click",e=>{
  const go=e.target.closest("[data-goto-project]");
  if(go){ closeDrawer(); focusProjectId=go.dataset.gotoProject; switchTab("project"); return; }
  const gp=e.target.closest("[data-goto-product]");
  if(gp){ closeDrawer(); const [pid,pdid]=gp.dataset.gotoProduct.split("|"); focusProductId=pdid; switchTab("project"); return; }
  const biz=e.target.closest("[data-goto-biz]");
  if(biz){ closeDrawer(); const parts=biz.dataset.gotoBiz.split("|"); focusBiz={kind:parts[0],id:parts[1]}; switchTab(parts[0]); return; }
  const fv=e.target.closest(".field-view");
  if(fv&&drawerState.id&&!drawerState.edit&&!e.target.closest("a,button")){ drawerState.edit=true; renderDrawer(); }
});
$("#overlay").addEventListener("click",()=>{ closeDrawer(); hidePicker(); closeCtx(); $("#exportMenu").classList.remove("show"); });
function personProjectInfo(pid){
  const map={};
  Object.values(state.projects).forEach(pr=>{
    const roles=[];
    pr.products.forEach(pd=>{
      if(pdOwner(pd)===pid) roles.push(pd.name+" · 负责人");
      ROLES.forEach(r=>{ if(roleIds(pd,r[0]).indexOf(pid)>=0) roles.push(pd.name+" · "+r[1]); });
    });
    if(roles.length) map[pr.id]={id:pr.id,name:pr.name,status:pr.status,progress:pr.progress,depts:[],roles:roles};
  });
  return Object.values(map);
}
/* 人员关联产品：按产品维度汇总（含所属项目信息），用于档案抽屉展示与跳转 */
function personProductInfo(pid){
  const list=[];
  Object.values(state.projects).forEach(pr=>{
    (pr.products||[]).forEach(pd=>{
      const roles=[];
      if(pdOwner(pd)===pid) roles.push("负责人");
      ROLES.forEach(r=>{ if(roleIds(pd,r[0]).indexOf(pid)>=0) roles.push(r[1]); });
      if(roles.length) list.push({projectId:pr.id,productId:pd.id,name:pd.name,projectName:pr.name,status:pr.status,progress:pr.progress,roles:roles});
    });
  });
  return list;
}
function relatedProjects(pid){
  const out=[];
  Object.values(state.projects).forEach(pr=>pr.products.forEach(pd=>{
    if(pdOwner(pd)===pid) out.push(pr.name+" / "+pd.name+" · 负责人");
    ROLES.forEach(r=>{ if(roleIds(pd,r[0]).indexOf(pid)>=0) out.push(pr.name+" / "+pd.name+" · "+r[1]); });
  }));
  Object.values(state.org.nodes).forEach(n=>{ if(n.personId===pid) out.push("组织架构 · "+n.name); });
  return out;
}
/* 人员关联的业务信息：报价（对接人）/ 送样 / 跟进 / 其它待办 */
function personBizInfo(pid){
  const quotes=(state.quotes||[]).filter(q=>q.contactId&&q.contactId===pid);
  const samples=(state.samples||[]).filter(s=>s.personId===pid);
  const followups=(state.followups||[]).filter(f=>f.personId===pid);
  const todos=(state.todos||[]).filter(t=>t.personId===pid);
  return {quotes:quotes,samples:samples,followups:followups,todos:todos};
}
function personMatchKey(p){
  const phone=String(p&&p.phone||"").replace(/\D/g,"");
  if(phone) return "phone:"+phone;
  const name=String(p&&p.name||"").trim();
  return name?"name:"+name:"id:"+(p&&p.id||"");
}
function purgePersonFromProjectData(d,pid){
  let removed=0;
  Object.values(d.projects||{}).forEach(pr=>{
    if(Array.isArray(pr.members)){
      const before=pr.members.length;
      pr.members=pr.members.filter(m=>m.personId!==pid);
      removed+=before-pr.members.length;
    }
    (pr.products||[]).forEach(pd=>{
      if(pd.owner===pid){ pd.owner=""; removed++; }
      ROLES.forEach(r=>{
        const v=pd.roles&&pd.roles[r[0]];
        if(Array.isArray(v)){
          const before=v.length;
          pd.roles[r[0]]=v.filter(id=>id!==pid);
          removed+=before-pd.roles[r[0]].length;
        } else if(v===pid){ pd.roles[r[0]]=""; removed++; }
      });
    });
  });
  return removed;
}
/* 人员状态设为已离职：清除各套账项目中的负责人/角色/旧项目成员，业务记录保持不变 */
function applyDepartureGlobally(pid){
  const person=state.people[pid]; if(!person) return 0;
  const key=personMatchKey(person),now=new Date().toISOString();
  person.status="已离职";
  let removed=purgePersonFromProjectData(state,pid);
  (booksMeta&&booksMeta.list||[]).forEach(b=>{
    if(b.id===booksMeta.currentId) return;
    const d=booksCache.get(b.id);
    if(!d) return;
    let changed=false;
    Object.values(d.people||{}).forEach(p=>{
      if(p.id!==pid&&personMatchKey(p)!==key) return;
      if(p.status!=="已离职") p.status="已离职";
      removed+=purgePersonFromProjectData(d,p.id);
      changed=true;
    });
    if(changed){
      d.meta=d.meta||{}; d.meta.updatedAt=now; b.updatedAt=now;
      schedulePersist(b.id);
    }
  });
  return removed;
}
let comboOpenEl=null;
function closeCombo(){ if(comboOpenEl){ comboOpenEl.classList.remove("show"); comboOpenEl=null; } }
function refreshCombo(listEl){
  if(!listEl||!listEl._comboRender) return;
  const toggle=listEl.parentElement&&listEl.parentElement.querySelector(".combo-toggle");
  if(toggle) toggle.style.visibility=(listEl._comboOptions()||[]).filter(Boolean).length?"visible":"hidden";
  listEl._comboRender();
}
function initCombo(input,listEl,getOptions){
  if(!input||!listEl) return;
  listEl._comboOptions=getOptions;
  const render=()=>{
    const opts=(getOptions()||[]).filter(Boolean),cur=String(input.value||"").trim();
    listEl.innerHTML=opts.map(o=>'<button type="button" data-combo-val="'+esc(o)+'"'+(o===cur?' class="active"':"")+">"+esc(o)+"</button>").join("")||'<div class="muted" style="padding:6px 8px">无可选项</div>';
  };
  listEl._comboRender=render;
  const show=()=>{ if(!(getOptions()||[]).filter(Boolean).length){ closeCombo(); return; } render(); closeCombo(); listEl.classList.add("show"); comboOpenEl=listEl; };
  input.addEventListener("focus",show);
  input.addEventListener("click",show);
  const toggle=input.parentElement&&input.parentElement.querySelector(".combo-toggle");
  if(toggle){
    toggle.addEventListener("mousedown",e=>e.preventDefault());
    toggle.addEventListener("click",e=>{ e.preventDefault(); e.stopPropagation(); if(listEl.classList.contains("show")) closeCombo(); else show(); });
  }
  listEl.addEventListener("mousedown",e=>{
    const b=e.target.closest("[data-combo-val]"); if(!b) return;
    e.preventDefault(); input.value=b.dataset.comboVal; closeCombo();
    input.dispatchEvent(new Event("input",{bubbles:true}));
    input.dispatchEvent(new Event("change",{bubbles:true}));
  });
  input.addEventListener("keydown",e=>{
    if(e.key==="Escape") closeCombo();
    else if(e.key==="Enter"&&listEl.classList.contains("show")){
      e.preventDefault(); const first=listEl.querySelector("[data-combo-val]");
      if(first){ input.value=first.dataset.comboVal; closeCombo(); input.dispatchEvent(new Event("input",{bubbles:true})); input.dispatchEvent(new Event("change",{bubbles:true})); }
    }
  });
}
document.addEventListener("mousedown",e=>{ if(!e.target.closest(".combo-wrap")) closeCombo(); });
function renderDrawer(){
  if(drawerState.biz){ renderBizDrawer(); return; }
  const id=drawerState.id, edit=drawerState.edit;
  const p=id?state.people[id]:null;
  $("#drawerTitle").textContent=edit?(p?"编辑人员":"新增人员"):(p?p.name:"人员详情");
  if(!p && !edit){ $("#drawerBody").innerHTML='<div class="empty">人员不存在或已被删除</div>'; $("#drawerFoot").innerHTML=""; return; }
  if(edit){
    $("#drawerBody").innerHTML='<div class="form-grid">'+PERSON_FIELDS.map(f=>{
      const key=f[0],label=f[1],type=f[2],full=(type==="textarea"?" full":"");
      let val=p?p[f[0]]:"";
      if(key==="status"&&!val) val="在职";
      let ctrl;
      if(key==="position") ctrl='<div class="combo-wrap"><input type="text" data-pkey="position" value="'+esc(val)+'" autocomplete="off"><button type="button" class="combo-toggle" tabindex="-1" title="展开备选">▾</button><div class="combo-list" id="positionList"></div></div>';
      else if(type.startsWith("select:")) ctrl='<select data-pkey="'+key+'">'+type.slice(7).split(",").map(o=>'<option'+(o===val?" selected":"")+">"+esc(o)+"</option>").join("")+"</select>";
      else if(type.startsWith("combo:")) ctrl='<div class="combo-wrap"><input type="text" data-pkey="'+key+'" value="'+esc(val)+'" autocomplete="off"><button type="button" class="combo-toggle" tabindex="-1" title="展开备选">▾</button><div class="combo-list" id="deptList"></div></div>';
      else if(type==="textarea") ctrl='<textarea data-pkey="'+key+'">'+esc(val)+"</textarea>";
      else if(type==="star") ctrl=starPickerHTML(key,val);
      else ctrl='<input type="text"'+(type==="date"?' data-date-input="1" inputmode="numeric" maxlength="10"':'')+' data-pkey="'+key+'" value="'+esc(val)+'">';
      return '<div class="form-field'+full+'"><label>'+esc(label)+"</label>"+ctrl+"</div>";
    }).join("")+"</div>";
    const deptInput=$('#drawerBody [data-pkey="dept"]'),posInput=$('#drawerBody [data-pkey="position"]'),deptList=$('#drawerBody #deptList'),posList=$('#drawerBody #positionList');
    let lastPosDept=p?p.dept:"";
    const refreshPositions=()=>{
      const dept=String(deptInput.value||"").trim(),opts=POSITIONS_BY_DEPT[dept]||[];
      if(lastPosDept&&lastPosDept!==dept){
        const old=POSITIONS_BY_DEPT[lastPosDept]||[];
        if(old.indexOf(posInput.value)>=0&&opts.indexOf(posInput.value)<0) posInput.value="";
      }
      lastPosDept=dept;
      if(posList.classList.contains("show")) refreshCombo(posList);
    };
    initCombo(deptInput,deptList,deptOptions);
    initCombo(posInput,posList,()=>POSITIONS_BY_DEPT[String(deptInput.value||"").trim()]||[]);
    if(deptInput&&posInput){ deptInput.addEventListener("input",refreshPositions); refreshPositions(); }
    bindStarPicker($("#drawerBody"));
    $("#drawerFoot").innerHTML='<button class="btn" id="drawerCancel">取消</button><button class="btn btn-primary" id="drawerSave">保存</button>';
    $("#drawerCancel").onclick=()=>{ if(p){ drawerState.edit=false; renderDrawer(); } else closeDrawer(); };
    $("#drawerSave").onclick=()=>{
      let badDate=null;
      $("#drawerBody").querySelectorAll("[data-date-input]").forEach(el=>{ if(!validateDateField(el)&&!badDate) badDate=el; });
      if(badDate){ badDate.focus(); return; }
      const values={}; $("#drawerBody").querySelectorAll("[data-pkey]").forEach(el=>values[el.dataset.pkey]=el.value);
      if(!values.name.trim()){ toast("姓名不能为空",true); return; }
      const isNew=!p;
      if(p){ Object.assign(p,values); } else { const np=Object.assign({id:newId("p")},values); state.people[np.id]=np; drawerState.id=np.id; }
      let removed=0;
      if(values.status==="已离职") removed=applyDepartureGlobally(drawerState.id);
      save(); render();
      if(isNew){ closeDrawer(); } else { drawerState.edit=false; renderDrawer(); }
      toast(removed?"已保存，已移除 "+removed+" 项项目关联":"已保存");
    };
  } else {
    $("#drawerBody").innerHTML=PERSON_FIELDS.map(f=>{
      const type=f[2],val=p[f[0]];
      const shown=type==="star"?(Number(val)>0?'<span class="stars">'+starText(val)+"</span>":"—"):esc(val||"—");
      return '<div class="field-view"><div class="k">'+esc(f[1])+'</div><div class="v">'+shown+"</div></div>";
    }).join("")+
      (()=>{
        const prods=personProductInfo(id),orgs=relatedProjects(id).filter(r=>r.indexOf("组织架构")===0).map(r=>r.replace("组织架构 · ",""));
        const biz=personBizInfo(id);
        let html='<div class="related"><b>关联信息</b>';
        html+='<div class="rel-sec"><div class="rel-sec-title">关联产品（'+prods.length+'）</div>';
        html+=prods.length?prods.map(pd=>'<button class="rel-project" data-goto-product="'+esc(pd.projectId)+'|'+esc(pd.productId)+'" title="点击查看产品">'+
          '<span class="rel-pname">'+esc(pd.name)+"</span>"+
          '<span class="rel-pj">'+esc(pd.projectName)+"</span>"+
          '<span class="status '+prStatusCls(pd.status)+'">'+esc(pd.status)+"</span>"+
          '<span class="rel-progress"><i style="width:'+Math.max(0,Math.min(100,Number(pd.progress)||0))+'%"></i></span>'+
          '<span class="muted">'+(Number(pd.progress)||0)+'%</span>'+
          '<div class="rel-detail">'+(pd.roles.length?"产品角色："+pd.roles.map(esc).join("、"):"")+"</div></button>").join(""):"<div>暂无关联产品</div>";
        html+="</div>";
        const sec=(title,kind,items,render)=>{ if(!items.length) return ""; return '<div class="rel-sec"><div class="rel-sec-title">'+title+'（'+items.length+'）</div>'+items.map(x=>'<button class="rel-item" data-goto-biz="'+kind+"|"+esc(x.id)+'" title="点击查看'+title.slice(2)+'">'+render(x)+"</button>").join("")+"</div>"; };
        html+=sec("关联报价","quote",biz.quotes,x=>'<span class="rel-tag">报价</span>'+esc(x.date||"—")+" · "+esc(x.brand||"—")+" / "+esc(x.model||"—")+'<span class="rel-meta">金额 '+esc(x.amount||"—")+"</span>"+'<span class="status '+bizStatusCls(x.status)+'">'+esc(x.status||"—")+"</span>");
        html+=sec("关联送样","sample",biz.samples,x=>'<span class="rel-tag">送样</span>'+esc(x.date||"—")+" · "+esc(x.material||"—")+(x.qty?'<span class="rel-meta">数量 '+esc(x.qty)+"</span>":"")+'<span class="status '+bizStatusCls(x.status)+'">'+esc(x.status||"—")+"</span>");
        html+=sec("关联跟进","followup",biz.followups,x=>'<span class="rel-tag">跟进</span>'+esc(x.title||"—")+'<span class="rel-meta">'+esc(x.planDate||"")+(x.planDate&&x.dueDate?" → ":"")+esc(x.dueDate||"")+"</span>"+'<span class="status '+statusCls(x.status)+'">'+esc(x.status||"—")+"</span>");
        html+=sec("关联其它待办","todo",biz.todos,x=>'<span class="rel-tag">待办</span>'+esc(x.title||"—")+"<span class=\"rel-meta\">"+(x.dueDate?"截止 "+esc(x.dueDate):"")+"</span>"+'<span class="status '+statusCls(x.status)+'">'+esc(x.status||"—")+"</span>");
        if(orgs.length) html+='<div class="rel-org"><b>关联组织节点（'+orgs.length+'）</b>'+orgs.map(r=>"<div>· "+esc(r)+"</div>").join("")+"</div>";
        return html+"</div>";
      })();
    $("#drawerFoot").innerHTML='<button class="btn" id="drawerEdit">编辑资料</button>';
    $("#drawerEdit").onclick=()=>{ drawerState.edit=true; renderDrawer(); };
  }
}

/* ==================== 4. 组织架构图 ==================== */
let graph={tx:0,ty:0,k:1}, layoutData=null, hoverDropId=null, activeEdge=null, alignGuides=null;
function computeLayout(rootOverride){
  const nodes=state.org.nodes;
  const rootId=rootOverride&&nodes[rootOverride]?rootOverride:state.org.rootId;
  const root=nodes[rootId];
  const pos={}; let cursor=0,maxDepth=0;
  function walk(id,depth){
    maxDepth=Math.max(maxDepth,depth);
    const n=nodes[id]; const kids=(n&&!n.collapsed?(n.children||[]):[]).filter(c=>nodes[c]);
    let x;
    if(!kids.length){ x=cursor*GAP_X; cursor++; }
    else { const xs=kids.map(c=>walk(c,depth+1)); x=(xs[0]+xs[xs.length-1])/2; }
    pos[id]={x:x,y:depth*LEVEL_H,depth:depth};
    return x;
  }
  if(root) walk(root.id,0);
  // 手动拖动过的节点使用保存的绝对坐标
  Object.values(nodes).forEach(n=>{
    const p=pos[n.id];
    if(p&&typeof n.x==="number"&&typeof n.y==="number"){ p.x=n.x; p.y=n.y; p.manual=true; }
  });
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  Object.values(pos).forEach(p=>{
    minX=Math.min(minX,p.x-NODE_W/2); maxX=Math.max(maxX,p.x+NODE_W/2);
    minY=Math.min(minY,p.y); maxY=Math.max(maxY,p.y+NODE_H);
  });
  if(!isFinite(minX)){ minX=-NODE_W/2; maxX=NODE_W/2; minY=0; maxY=NODE_H; }
  const x0=minX-PAD,y0=minY-PAD;
  return {pos,ids:Object.keys(pos),x0:x0,y0:y0,w:Math.max(maxX-minX+PAD*2,400),h:Math.max(maxY-minY+PAD*2,240)};
}
/* 直角连线：自动挑选不穿过其它方框的折点，减少多余折角 */
function edgePath(a,b,nodes,g,ids,pid,cid){
  const px=a.x,py=a.y+NODE_H,cx=b.x,cy=b.y;
  if(Math.abs(px-cx)<8) return "M "+px+" "+py+" L "+cx+" "+cy;
  const top=Math.min(py,cy),bot=Math.max(py,cy);
  const lx=Math.min(px,cx),rx=Math.max(px,cx);
  const candidates=[(py+cy)/2,py+30,cy-30,top+(bot-top)*0.35,top+(bot-top)*0.65];
  let chosen=null;
  candidates.forEach(y=>{
    if(chosen!==null||y<=top+6||y>=bot-6) return;
    let clear=true;
    Object.values(nodes).forEach(n=>{
      const q=g.pos[n.id];
      if(!q||ids.indexOf(n.id)<0||n.id===pid||n.id===cid) return;
      const nx=q.x-NODE_W/2,ny=q.y;
      if(rx>nx-10&&lx<nx+NODE_W+10&&y>ny-10&&y<ny+NODE_H+10) clear=false;
    });
    if(clear) chosen=y;
  });
  const my=chosen===null?(py+cy)/2:chosen;
  return "M "+px+" "+py+" L "+px+" "+my+" L "+cx+" "+my+" L "+cx+" "+cy;
}
function buildGraphContent(exportMode){
  const g=layoutData, nodes=state.org.nodes, ids=g.ids||Object.keys(nodes);
  let out="";
  Object.values(nodes).forEach(n=>{
    if(ids.indexOf(n.id)<0) return;
    (n.children||[]).forEach(cid=>{
      const a=g.pos[n.id],b=g.pos[cid];
      if(!a||!b||ids.indexOf(cid)<0) return;
      const py=a.y+NODE_H,cy=b.y;
      const d=edgePath(a,b,nodes,g,ids,n.id,cid);
      const act=activeEdge===cid;
      out+='<path class="edge'+(act?" active":"")+'" d="'+d+'" fill="none" stroke="'+(act?"#191919":"#E6E6E6")+'" stroke-width="'+(act?"2.6":"2")+'"/>';
      if(!exportMode){
        out+='<path class="edge-hit" data-edge-id="'+esc(cid)+'" d="'+d+'" fill="none" stroke="transparent" stroke-width="14"/>';
        if(act){
          out+='<circle class="edge-end" data-edge-hold="'+esc(cid)+'" cx="'+a.x+'" cy="'+py+'" r="6" fill="#fff" stroke="#191919" stroke-width="2"/>';
          out+='<circle class="edge-end" data-edge-hold="'+esc(cid)+'" cx="'+b.x+'" cy="'+cy+'" r="6" fill="#191919" stroke="#fff" stroke-width="2"/>';
        }
      }
    });
  });
  if(!exportMode&&alignGuides){
    (alignGuides.vs||[]).forEach(v=>{
      out+='<line class="align-guide no-export" x1="'+v.x+'" y1="'+v.y1+'" x2="'+v.x+'" y2="'+v.y2+'" stroke="#E5484D" stroke-width="1.2" stroke-dasharray="6 4" pointer-events="none"/>';
    });
    (alignGuides.hs||[]).forEach(h=>{
      out+='<line class="align-guide no-export" x1="'+h.x1+'" y1="'+h.y+'" x2="'+h.x2+'" y2="'+h.y+'" stroke="#E5484D" stroke-width="1.2" stroke-dasharray="6 4" pointer-events="none"/>';
    });
  }
  Object.values(nodes).forEach(n=>{
    const p=g.pos[n.id]; if(!p||ids.indexOf(n.id)<0) return;
    const x=p.x-NODE_W/2,y=p.y;
    const note=n.note?trunc(n.note,15):"";
    out+='<g data-node-id="'+esc(n.id)+'" class="node'+(p.manual?" manual":"")+(hoverDropId===n.id?" drop-target":"")+'">';
    out+='<rect class="node-bg" x="'+x+'" y="'+y+'" width="'+NODE_W+'" height="'+NODE_H+'" rx="10" fill="#ffffff" stroke="'+(p.manual?"#818cf8":"#D9D9D9")+'" stroke-width="1.5"'+(p.manual?' stroke-dasharray="5 3"':"")+'/>';
    out+='<path d="M '+(x+10)+' '+(y+30)+' H '+(x+NODE_W-10)+'" stroke="#E6E6E6" stroke-width="1"/>';
    out+='<text x="'+(p.x)+'" y="'+(y+20)+'" text-anchor="middle" font-size="14" font-weight="700" fill="#333333" font-family="Microsoft YaHei,PingFang SC,Arial,sans-serif">'+esc(trunc(n.name,13))+"</text>";
    if(note) out+='<text x="'+(p.x)+'" y="'+(y+46)+'" text-anchor="middle" font-size="11" fill="#7F7F7F" font-family="Microsoft YaHei,PingFang SC,Arial,sans-serif">'+esc(note)+"</text>";
    const pn=orgPersonName(n);
    if(pn){
      const linked=n.personId&&state.people[n.personId];
      out+='<text x="'+(p.x)+'" y="'+(y+65)+'" text-anchor="middle" font-size="11" fill="'+(linked?"#191919":"#7c3aed")+'"'+(linked?' data-person-id="'+esc(n.personId)+'"':"")+' font-family="Microsoft YaHei,PingFang SC,Arial,sans-serif" title="负责人：'+esc(pn)+'">负责人：'+esc(trunc(pn,9))+"</text>";
    }
    else out+='<text x="'+(p.x)+'" y="'+(y+65)+'" text-anchor="middle" font-size="11" fill="#7F7F7F" font-family="Microsoft YaHei,PingFang SC,Arial,sans-serif">未设负责人</text>';
    out+="<title>"+esc(n.name+(n.note?"\n备注："+n.note:""))+"</title>";
    if(!exportMode){
      const visibleKids=(n.children||[]).filter(c=>nodes[c]);
      if(visibleKids.length){
        const fy=y+NODE_H-9, folded=!!n.collapsed, fc=p.manual?"#818cf8":"#D9D9D9";
        out+='<g class="fold-ctrl">';
        out+='<circle class="fold-btn" data-tool-act="fold" cx="'+p.x+'" cy="'+fy+'" r="9" fill="#fff" stroke="'+fc+'" stroke-width="1.5"/>';
        out+='<text data-tool-act="fold" x="'+p.x+'" y="'+(fy+4)+'" text-anchor="middle" font-size="12" font-weight="700" fill="'+fc+'" font-family="Arial">'+(folded?"+":"−")+"</text>";
        out+="</g>";
      }
      out+='<g class="node-tools no-export">';
      const bx=x+NODE_W-13;
      [["add","＋","#00C29A"],["edit","✎","#333333"],["del","×","#E5484D"]].forEach((t,i)=>{
        const cx=bx-(2-i)*21;
        out+='<circle data-tool-act="'+t[0]+'" cx="'+cx+'" cy="'+(y+13)+'" r="9" fill="'+t[2]+'" stroke="#fff" stroke-width="1.5"/>';
        out+='<text data-tool-act="'+t[0]+'" x="'+cx+'" y="'+(y+17)+'" text-anchor="middle" font-size="11" fill="#fff" font-family="Arial">'+t[1]+"</text>";
      });
      out+="</g>";
    }
    out+="</g>";
  });
  return out;
}
function applyTransform(){ const g=$("#orgViewport"); if(g) g.setAttribute("transform","translate("+graph.tx+","+graph.ty+") scale("+graph.k+")"); updateMiniMap(); }
function orgLevelStats(){
  const nodes=state.org.nodes,root=currentScopeRoot(),stats=[];
  if(!nodes[root]) return stats;
  const walk=(id,depth)=>{
    const n=nodes[id]; if(!n) return;
    if(!stats[depth]) stats[depth]={depth:depth,total:0,visible:0,foldable:0,folded:0};
    const s=stats[depth]; s.total++;
    if(layoutData&&layoutData.pos[id]) s.visible++;
    const hasKids=(n.children||[]).some(c=>nodes[c]);
    if(hasKids){ s.foldable++; if(n.collapsed) s.folded++; }
    (n.children||[]).forEach(c=>walk(c,depth+1));
  };
  walk(root,0);
  return stats.filter(Boolean);
}
let osHideTimer=null;
function showOrgStatusbar(){
  const bar=$("#orgStatusbar"),handle=$("#osHandle"); if(!bar) return;
  clearTimeout(osHideTimer);
  bar.classList.add("show"); if(handle) handle.classList.add("hide");
}
function hideOrgStatusbar(){
  const bar=$("#orgStatusbar"),handle=$("#osHandle"); if(!bar) return;
  bar.classList.remove("show"); if(handle) handle.classList.remove("hide");
}
function scheduleOrgStatusbarHide(){ clearTimeout(osHideTimer); osHideTimer=setTimeout(hideOrgStatusbar,700); }
function updateOrgStatus(){
  const levels=$("#osLevels"); if(!levels||!layoutData) return;
  const stats=orgLevelStats();
  levels.innerHTML=stats.map(s=>{
    const stateMark=s.folded?"▸":(s.foldable?"▾":"·");
    const stateText=s.folded?"有收起，点击展开":(s.foldable?"已展开，点击收起":"该层无下级");
    const cls=s.foldable?"":" disabled";
    const pct=s.total?Math.round(s.visible/s.total*100):100;
    return '<button class="os-row'+cls+'" data-os-level="'+s.depth+'"'+(s.foldable?"":" disabled")+' title="第 '+(s.depth+1)+' 层：显示 '+s.visible+' / '+s.total+' 个节点，'+stateText+'">'+
      '<span class="os-level" style="margin-left:'+(s.depth*2)+'px">L'+(s.depth+1)+'</span>'+
      '<span class="os-state">'+stateMark+"</span>"+
      '<span class="os-mini"><i style="width:'+pct+'%"></i></span>'+
      '<span class="os-count">'+s.visible+"/"+s.total+'</span></button>';
  }).join("");
}
function toggleOrgLevel(depth){
  const nodes=state.org.nodes,ids=[],upIds=[];
  const walk=(id,d)=>{
    const n=nodes[id]; if(!n) return;
    if(d<=depth&&(n.children||[]).some(c=>nodes[c])){ upIds.push(id); if(d===depth) ids.push(id); }
    if(d<depth) (n.children||[]).forEach(c=>walk(c,d+1));
  };
  const root=currentScopeRoot(); if(nodes[root]) walk(root,0);
  if(!ids.length){ toast("该层没有可展开的节点",true); return; }
  const anyFolded=upIds.some(id=>nodes[id].collapsed);
  if(anyFolded){
    upIds.forEach(id=>{ nodes[id].collapsed=false; });
    autoArrangeAll();
  }else{
    ids.forEach(id=>{ nodes[id].collapsed=true; });
  }
  save(); render();
  toast(anyFolded?"已展开第 "+(depth+1)+" 层及以上层级":"已收起第 "+(depth+1)+" 层");
}
function setAllOrgLevels(fold){
  const nodes=state.org.nodes;
  Object.values(nodes).forEach(n=>{ if((n.children||[]).some(c=>nodes[c])) n.collapsed=fold; });
  if(!fold) autoArrangeAll();
  save(); render(); toast(fold?"已收起全部下级":"已展开全部层级");
}
function updateMiniMap(){
  const box=$("#miniMap"),svg=$("#miniSvg"),content=$("#miniContent"),view=$("#miniView");
  if(!box||!svg||!content||!view||!layoutData) return;
  const wrap=$("#canvasWrap"),g=layoutData;
  const W=wrap.clientWidth||window.innerWidth-44,H=wrap.clientHeight||window.innerHeight-112;
  if(g.w*graph.k<=W+2&&g.h*graph.k<=H+2){ box.style.display="none"; return; }
  box.style.display="block";
  svg.setAttribute("viewBox",g.x0+" "+g.y0+" "+g.w+" "+g.h);
  let out="";
  g.ids.forEach(id=>{
    const p=g.pos[id]; if(!p) return;
    const folded=!!(state.org.nodes[id]&&state.org.nodes[id].collapsed);
    out+='<rect x="'+(p.x-NODE_W/2)+'" y="'+p.y+'" width="'+NODE_W+'" height="'+NODE_H+'" rx="8" fill="'+(folded?"#c7d2fe":"#D9D9D9")+'" stroke="#D9D9D9" stroke-width="'+(g.w/240)+'"/>';
  });
  content.innerHTML=out;
  view.setAttribute("x",-graph.tx/graph.k); view.setAttribute("y",-graph.ty/graph.k);
  view.setAttribute("width",W/graph.k); view.setAttribute("height",H/graph.k);
  view.setAttribute("stroke-width",Math.max(g.w,g.h)/180);
}
function miniMapClick(e){
  const svg=$("#miniSvg"); if(!svg||!layoutData) return;
  const r=svg.getBoundingClientRect(),g=layoutData;
  if(!r.width||!r.height) return;
  const gx=g.x0+(e.clientX-r.left)/r.width*g.w, gy=g.y0+(e.clientY-r.top)/r.height*g.h;
  const wrap=$("#canvasWrap"),W=wrap.clientWidth||window.innerWidth-44,H=wrap.clientHeight||window.innerHeight-112;
  graph.tx=W/2-gx*graph.k; graph.ty=H/2-gy*graph.k; applyTransform();
}
function drawGraph(){
  const vp=$("#orgViewport"); if(!vp) return;
  vp.innerHTML=buildGraphContent(false);
  const el=$("#orgHint");
  if(el){
    const total=Object.keys(state.org.nodes).length;
    const manual=Object.values(state.org.nodes).filter(n=>typeof n.x==="number"&&typeof n.y==="number").length;
    el.textContent=total+" 个节点"+(manual?" · "+manual+" 个已手动摆放":"");
  }
  updateOrgStatus(); updateMiniMap();
}
function currentScopeRoot(){
  const s=$("#orgScope");
  return s&&s.value&&state.org.nodes[s.value]?s.value:state.org.rootId;
}
function populateOrgScope(){
  const sel=$("#orgScope"); if(!sel) return;
  const cur=sel.value;
  const opts=['<option value="">全公司（整体架构）</option>'];
  const allowed=new Set();
  const walk=(id,depth)=>{
    const n=state.org.nodes[id]; if(!n) return;
    allowed.add(id);
    opts.push('<option value="'+esc(id)+'">'+'　'.repeat(depth)+esc(n.name)+"</option>");
    if(depth>=2) return; /* 仅到第二级：根=0，一级=1，二级=2 */
    (n.children||[]).forEach(c=>walk(c,depth+1));
  };
  if(state.org.nodes[state.org.rootId]) walk(state.org.rootId,0);
  sel.innerHTML=opts.join("");
  sel.value=(cur&&state.org.nodes[cur]&&!allowed.has(cur))?"":cur;
}
function renderOrg(){
  populateOrgScope();
  layoutData=computeLayout(currentScopeRoot());
  const wrap=$("#canvasWrap");
  if(!$("#orgSvg")){
    wrap.innerHTML='<div class="os-handle hide" id="osHandle" title="悬停展开层级导航">层级导航</div>'+
      '<div class="org-statusbar show" id="orgStatusbar"><div class="os-title">层级导航</div><div class="os-all"><button data-level-act="expand" title="展开全部层级">▾全展</button><button data-level-act="collapse" title="收起全部下级">▸全收</button></div><div id="osLevels"></div></div>'+
      '<div class="mini-map" id="miniMap" style="display:none"><div class="mm-title">全局缩略图 · 点击定位</div><svg id="miniSvg" preserveAspectRatio="none"><g id="miniContent"></g><rect id="miniView" fill="rgba(25,25,25,.06)" stroke="#191919" stroke-width="2"/></svg></div>'+
      '<div class="org-hint" id="orgHint"></div><div class="canvas-tools"><button id="zoomIn" title="放大">＋</button><button id="zoomOut" title="缩小">－</button><button id="zoomFit" title="适应窗口">⤢</button></div>'+
      '<svg id="orgSvg"><g id="orgViewport"></g></svg>';
    $("#zoomIn").onclick=()=>zoomAt(1.2); $("#zoomOut").onclick=()=>zoomAt(1/1.2); $("#zoomFit").onclick=fitGraph;
    $("#miniSvg").addEventListener("click",miniMapClick);
    $("#orgStatusbar").addEventListener("click",e=>{
      showOrgStatusbar();
      const act=e.target.closest("[data-level-act]");
      if(act){ setAllOrgLevels(act.dataset.levelAct==="collapse"); return; }
      const row=e.target.closest("[data-os-level]");
      if(row&&!row.disabled) toggleOrgLevel(parseInt(row.dataset.osLevel,10));
    });
    const osBar=$("#orgStatusbar"),osHandle=$("#osHandle");
    osBar.addEventListener("mouseenter",showOrgStatusbar);
    osBar.addEventListener("mouseleave",scheduleOrgStatusbarHide);
    if(osHandle){
      osHandle.addEventListener("mouseenter",showOrgStatusbar);
      osHandle.addEventListener("click",showOrgStatusbar);
    }
    wrap.addEventListener("mousemove",e=>{
      const r=wrap.getBoundingClientRect();
      if(e.clientX-r.left<=12&&e.clientY-r.top<=150) showOrgStatusbar();
    });
    setTimeout(()=>{ if(!osBar.matches(":hover")) hideOrgStatusbar(); },2500);
  }
  drawGraph();
  const noRoot=!state.org.nodes[state.org.rootId];
  $("#addRootBtn").textContent=noRoot?"＋ 新建根节点":"＋ 新建根节点（当前已有根）";
  fitGraph();
  setupPanZoom();
}
function autoArrangeAll(){
  Object.values(state.org.nodes).forEach(n=>{ delete n.x; delete n.y; });
}
function ensureParentExpanded(parentId){
  const p=state.org.nodes[parentId];
  if(p&&p.collapsed){ p.collapsed=false; autoArrangeAll(); }
}
function toggleFold(id){
  const n=state.org.nodes[id]; if(!n) return;
  if(!(n.children||[]).some(c=>state.org.nodes[c])) return;
  if(n.collapsed){
    n.collapsed=false; autoArrangeAll();
    toast("已展开下级，并重新自动排列");
  } else {
    n.collapsed=true;
    toast("已收起 "+n.children.length+" 个下级分支");
  }
  save(); render();
}
function resetAllLayout(){
  const moved=Object.values(state.org.nodes).filter(n=>typeof n.x==="number").length;
  if(!moved){ toast("当前没有手动摆放的节点"); return; }
  openChoice("恢复自动排列","将清除 "+moved+" 个节点的手动位置，按默认树形重新排列。确定继续？",[
    {label:"取消"},{label:"确认恢复",cls:"btn-primary",onClick:()=>{
      Object.values(state.org.nodes).forEach(n=>{ delete n.x; delete n.y; });
      save(); render(); toast("已恢复自动排列");
    }}
  ]);
}
$("#resetLayoutBtn").addEventListener("click",resetAllLayout);
$("#orgScope").addEventListener("change",()=>{
  hoverDropId=null; activeEdge=null; layoutData=computeLayout(currentScopeRoot()); drawGraph(); fitGraph(); closeNodePopover();
});
function fitGraph(){
  if(!layoutData) return;
  const wrap=$("#canvasWrap"),g=layoutData;
  const W=wrap.clientWidth||Math.max(window.innerWidth-44,320);
  const H=wrap.clientHeight||Math.max(window.innerHeight-112,260);
  const k=Math.min((W-50)/g.w,(H-50)/g.h,1.15);
  graph.k=Math.max(k,0.15);
  graph.tx=(W-g.w*graph.k)/2-g.x0*graph.k;
  graph.ty=(H-g.h*graph.k)/2-g.y0*graph.k;
  applyTransform();
}
function zoomAt(f,clientX,clientY){
  const wrap=$("#canvasWrap"),r=wrap.getBoundingClientRect();
  const mx=clientX==null?r.width/2:clientX-r.left,my=clientY==null?r.height/2:clientY-r.top;
  const old=graph.k,k=Math.min(4,Math.max(0.1,old*f));
  graph.tx=mx-(mx-graph.tx)*(k/old); graph.ty=my-(my-graph.ty)*(k/old); graph.k=k; applyTransform();
}
function nodeAtPoint(clientX,clientY,excludeId){
  const ex=new Set(Array.isArray(excludeId)?excludeId:[excludeId]);
  const els=document.elementsFromPoint(clientX,clientY)||[];
  for(const el of els){
    const g=el.closest&&el.closest("[data-node-id]");
    if(g&&!ex.has(g.dataset.nodeId)) return g.dataset.nodeId;
  }
  return null;
}
function reparentNode(childId,newParentId,keepPos){
  if(!childId||!newParentId||childId===newParentId) return false;
  const n=state.org.nodes[childId];
  if(!n||!state.org.nodes[newParentId]) return false;
  if(childId===state.org.rootId){ toast("根节点不能挂到其它节点下",true); return false; }
  if(descendants(childId).indexOf(newParentId)>=0){ toast("不能挂到自己的下级节点",true); return false; }
  const old=n.parentId;
  if(old&&state.org.nodes[old]) state.org.nodes[old].children=state.org.nodes[old].children.filter(c=>c!==childId);
  n.parentId=newParentId;
  state.org.nodes[newParentId].children.push(childId);
  if(!keepPos){ delete n.x; delete n.y; }
  hoverDropId=null; activeEdge=null;
  layoutData=computeLayout(currentScopeRoot()); save(); render(); toast("已调整层级");
  return true;
}
/* 连线改层级：被移动方框连同其全部下级保持相对位置整体移动 */
function reparentWithSubtree(childId,newParentId){
  const n=state.org.nodes[childId];
  if(!n||!state.org.nodes[newParentId]||childId===newParentId) return false;
  if(childId===state.org.rootId){ toast("根节点不能挂到其它节点下",true); return false; }
  if(descendants(childId).indexOf(newParentId)>=0){ toast("不能挂到自己的下级节点",true); return false; }
  const sub=[childId].concat(descendants(childId)).filter(id=>state.org.nodes[id]);
  const oldPos={};
  sub.forEach(id=>{ const p=layoutData&&layoutData.pos[id]; if(p) oldPos[id]={x:p.x,y:p.y}; });
  const old=n.parentId;
  if(old&&state.org.nodes[old]) state.org.nodes[old].children=state.org.nodes[old].children.filter(c=>c!==childId);
  n.parentId=newParentId;
  state.org.nodes[newParentId].children.push(childId);
  sub.forEach(id=>{ delete state.org.nodes[id].x; delete state.org.nodes[id].y; });
  layoutData=computeLayout(currentScopeRoot());
  const tgt=layoutData.pos[childId],base=oldPos[childId];
  const dx=tgt&&base?tgt.x-base.x:0,dy=tgt&&base?tgt.y-base.y:0;
  sub.forEach(id=>{
    const p=oldPos[id]; if(!p) return;
    state.org.nodes[id].x=Math.round(p.x+dx); state.org.nodes[id].y=Math.round(p.y+dy);
  });
  hoverDropId=null; activeEdge=null;
  layoutData=computeLayout(currentScopeRoot()); save(); render(); toast("已调整层级，下级同步移动");
  return true;
}
function toGraphPoint(clientX,clientY){
  const r=$("#canvasWrap").getBoundingClientRect();
  return {x:(clientX-r.left-graph.tx)/graph.k,y:(clientY-r.top-graph.ty)/graph.k};
}
function clearEdgeDragLine(){ const el=$("#edgeDragLine"); if(el) el.remove(); }
function showEdgeDragLine(childId,clientX,clientY){
  clearEdgeDragLine();
  const p=layoutData&&layoutData.pos[childId]; if(!p) return;
  const q=toGraphPoint(clientX,clientY);
  const line=document.createElementNS(NS,"path");
  line.setAttribute("id","edgeDragLine"); line.setAttribute("class","edge-drag");
  line.setAttribute("d","M "+p.x+" "+(p.y+NODE_H)+" L "+q.x+" "+q.y);
  line.setAttribute("fill","none"); line.setAttribute("stroke","#191919");
  line.setAttribute("stroke-width","2"); line.setAttribute("stroke-dasharray","6 4");
  const vp=$("#orgViewport"); if(vp) vp.appendChild(line);
}
function highlightDrop(id){ if(hoverDropId===id) return; hoverDropId=id; drawGraph(); }
/* 拖动对齐：边缘 / 中线接近时吸附，并返回参考线范围 */
function computeAlignSnap(dragId,rawDx,rawDy,follows){
  const g=layoutData; if(!g||!follows||!follows.length) return {dx:rawDx,dy:rawDy,guides:null};
  const tol=7/graph.k, base=follows[0];
  const nx=base.ox+rawDx, ny=base.oy+rawDy;
  const subSet={}; follows.forEach(f=>{ subSet[f.id]=true; });
  const cand=[];
  (g.ids||[]).forEach(id=>{ if(!subSet[id]&&g.pos[id]) cand.push(g.pos[id]); });
  const xs=n=>[n.x-NODE_W/2,n.x,n.x+NODE_W/2];
  const ys=n=>[n.y,n.y+NODE_H/2,n.y+NODE_H];
  const selfX=xs({x:nx}), selfY=ys({y:ny});
  let sx=null,sy=null,xi=-1,yi=-1,bestX=tol+0.001,bestY=tol+0.001;
  cand.forEach(p=>{
    xs(p).forEach(v=>selfX.forEach((s,i)=>{ const d=Math.abs(v-s); if(d<bestX){ bestX=d; sx=v-s; xi=i; } }));
    ys(p).forEach(v=>selfY.forEach((s,i)=>{ const d=Math.abs(v-s); if(d<bestY){ bestY=d; sy=v-s; yi=i; } }));
  });
  const dx=rawDx+(sx||0),dy=rawDy+(sy||0);
  if(xi<0&&yi<0) return {dx:dx,dy:dy,guides:null};
  const boxes=cand.slice();
  follows.forEach(f=>boxes.push({x:f.ox+dx,y:f.oy+dy}));
  const vs=[],hs=[];
  if(xi>=0){
    const gx=selfX[xi]+(sx||0); let y1=Infinity,y2=-Infinity;
    boxes.forEach(b=>{ if(xs(b).some(v=>Math.abs(v-gx)<0.5)){ y1=Math.min(y1,b.y); y2=Math.max(y2,b.y+NODE_H); } });
    if(y1<y2) vs.push({x:gx,y1:y1-16,y2:y2+16});
  }
  if(yi>=0){
    const gy=selfY[yi]+(sy||0); let x1=Infinity,x2=-Infinity;
    boxes.forEach(b=>{ if(ys(b).some(v=>Math.abs(v-gy)<0.5)){ x1=Math.min(x1,b.x-NODE_W/2); x2=Math.max(x2,b.x+NODE_W/2); } });
    if(x1<x2) hs.push({y:gy,x1:x1-16,x2:x2+16});
  }
  return {dx:dx,dy:dy,guides:{vs:vs,hs:hs}};
}
function setupPanZoom(){
  const wrap=$("#canvasWrap");
  if(wrap._panReady) return; wrap._panReady=true;
  wrap.addEventListener("wheel",e=>{ e.preventDefault(); zoomAt(e.deltaY<0?1.12:1/1.12,e.clientX,e.clientY); closeNodePopover(); },{passive:false});
  let drag=null,moved=false,nodeDrag=null,edgeDrag=null,suppressClick=false,clickTimer=null,edgeClickGuard=false;
  wrap.addEventListener("mousedown",e=>{
    if(e.button!==0||e.target.closest("[data-tool-act]")||e.target.closest(".canvas-tools")||e.target.closest(".node-popover")||e.target.closest(".mini-map")||e.target.closest(".org-statusbar")||e.target.closest(".os-handle")) return;
    clearTimeout(clickTimer); closeNodePopover();
    const eh=e.target.closest("[data-edge-id],[data-edge-hold]");
    if(eh){
      activeEdge=eh.dataset.edgeId||eh.dataset.edgeHold||null;
      edgeDrag={childId:activeEdge,x:e.clientX,y:e.clientY,moved:false}; edgeClickGuard=true;
      e.preventDefault(); return;
    }
    edgeClickGuard=false;
    const ng=e.target.closest("[data-node-id]");
    if(ng&&layoutData&&layoutData.pos[ng.dataset.nodeId]){
      const id=ng.dataset.nodeId,p=layoutData.pos[id];
      const follows=[{id,ox:p.x,oy:p.y}].concat(descendants(id).filter(c=>layoutData.pos[c]).map(c=>({id:c,ox:layoutData.pos[c].x,oy:layoutData.pos[c].y})));
      nodeDrag={id,x:e.clientX,y:e.clientY,moved:false,follows};
      return;
    }
    drag={x:e.clientX,y:e.clientY,tx:graph.tx,ty:graph.ty}; moved=false; wrap.classList.add("dragging");
  });
  window.addEventListener("mousemove",e=>{
    if(edgeDrag){
      if(Math.abs(e.clientX-edgeDrag.x)+Math.abs(e.clientY-edgeDrag.y)>3) edgeDrag.moved=true;
      if(edgeDrag.moved){
        const ex=[edgeDrag.childId].concat(descendants(edgeDrag.childId));
        highlightDrop(nodeAtPoint(e.clientX,e.clientY,ex));
        showEdgeDragLine(edgeDrag.childId,e.clientX,e.clientY);
      }
      return;
    }
    if(nodeDrag){
      const rawDx=(e.clientX-nodeDrag.x)/graph.k,rawDy=(e.clientY-nodeDrag.y)/graph.k;
      if(Math.abs(rawDx)+Math.abs(rawDy)>2) nodeDrag.moved=true;
      if(!nodeDrag.moved) return;
      const snap=computeAlignSnap(nodeDrag.id,rawDx,rawDy,nodeDrag.follows);
      const dx=snap.dx,dy=snap.dy;
      alignGuides=snap.guides;
      nodeDrag.follows.forEach(f=>{
        const q=layoutData&&layoutData.pos[f.id];
        if(q){ q.x=f.ox+dx; q.y=f.oy+dy; }
      });
      const ex=[nodeDrag.id].concat(descendants(nodeDrag.id));
      highlightDrop(nodeAtPoint(e.clientX,e.clientY,ex));
      drawGraph();
      return;
    }
    if(!drag) return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.abs(dx)+Math.abs(dy)>3) moved=true;
    graph.tx=drag.tx+dx; graph.ty=drag.ty+dy; applyTransform();
  });
  window.addEventListener("mouseup",()=>{
    if(edgeDrag){
      const target=hoverDropId,child=edgeDrag.childId,wasMoved=edgeDrag.moved;
      clearEdgeDragLine(); hoverDropId=null; edgeDrag=null;
      if(wasMoved&&target) reparentWithSubtree(child,target); else drawGraph();
      return;
    }
    if(nodeDrag){
      const target=hoverDropId;
      alignGuides=null;
      if(nodeDrag.moved){
        nodeDrag.follows.forEach(f=>{
          const n=state.org.nodes[f.id],q=layoutData&&layoutData.pos[f.id];
          if(n&&q){ n.x=Math.round(q.x); n.y=Math.round(q.y); }
        });
        if(target) reparentNode(nodeDrag.id,target,true);
        else { hoverDropId=null; layoutData=computeLayout(currentScopeRoot()); drawGraph(); save(); }
        suppressClick=true; setTimeout(()=>{ suppressClick=false; },80);
      }
      hoverDropId=null; nodeDrag=null; return;
    }
    if(drag){ wrap.classList.remove("dragging"); drag=null; setTimeout(()=>moved=false,0); }
  });
  window._orgMoved=()=>moved;
  wrap.addEventListener("dblclick",e=>{
    clearTimeout(clickTimer);
    const n=e.target.closest("[data-node-id]"); if(!n) return;
    if(e.target.closest("[data-tool-act]")||e.target.closest("[data-person-id]")) return;
    if(e.target.classList&&e.target.classList.contains("node-bg")) openNodePopover(n.dataset.nodeId,e.clientX,e.clientY);
    else editNode(n.dataset.nodeId);
  });
  wrap.addEventListener("click",e=>{
    if(edgeClickGuard){ edgeClickGuard=false; return; }
    if(suppressClick) return;
    if(window._orgMoved&&window._orgMoved()) return;
    if(e.target.closest("[data-tool-act]")||e.target.closest(".canvas-tools")||e.target.closest(".node-popover")||e.target.closest("[data-person-id]")) return;
    if(e.target.closest("[data-edge-id]")||e.target.closest("[data-edge-hold]")) return;
    const ng=e.target.closest("[data-node-id]");
    clearTimeout(clickTimer);
    if(!ng){ activeEdge=null; closeNodePopover(); drawGraph(); return; }
    const id=ng.dataset.nodeId;
    clickTimer=setTimeout(()=>{ clickTimer=null; activeEdge=null; drawGraph(); openNodePopover(id,e.clientX,e.clientY); },240);
  });
  wrap.addEventListener("contextmenu",e=>{
    const n=e.target.closest("[data-node-id]"); if(!n) return;
    e.preventDefault(); closeNodePopover(); openCtx(n.dataset.nodeId,e.clientX,e.clientY);
  });
}
/* 节点点击操作面板 */
function openNodePopover(id,x,y){
  const n=state.org.nodes[id]; if(!n) return;
  const p=$("#nodePopover");
  p.dataset.nodeId=id;
  $("#popTitle").textContent="节点：「"+trunc(n.name,12)+"」";
  p.classList.add("show");
  const w=p.offsetWidth||214,h=p.offsetHeight||230;
  p.style.left=Math.max(6,Math.min(x+14,window.innerWidth-w-8))+"px";
  p.style.top=Math.max(6,Math.min(y+12,window.innerHeight-h-8))+"px";
}
function closeNodePopover(){ const p=$("#nodePopover"); if(p) p.classList.remove("show"); }
$("#nodePopover").addEventListener("click",e=>{
  const b=e.target.closest("[data-pop]"); if(!b) return;
  const id=$("#nodePopover").dataset.nodeId; if(!id) return;
  closeNodePopover();
  const act=b.dataset.pop;
  if(act==="up"||act==="down"||act==="left"||act==="right") addRelative(id,act);
  else if(act==="edit") editNode(id);
  else if(act==="del") deleteNode(id);
  else if(act==="reset") resetNodePos(id);
});
function resetNodePos(id){
  const n=state.org.nodes[id]; if(!n) return;
  if(typeof n.x!=="number"){ toast("该节点已在自动位置"); return; }
  delete n.x; delete n.y; layoutData=computeLayout(currentScopeRoot()); save(); render(); toast("已恢复自动位置");
}
/* 节点操作 */
function descendants(id,acc){ acc=acc||[]; (state.org.nodes[id].children||[]).forEach(c=>{ if(state.org.nodes[c]){ acc.push(c); descendants(c,acc); } }); return acc; }
function editNode(id){
  const n=state.org.nodes[id]; if(!n) return;
  const banned=new Set([id].concat(descendants(id)));
  const opts=Object.values(state.org.nodes).filter(x=>!banned.has(x.id));
  const parentOpts=opts.map(x=>({v:x.id,l:x.name}));
  parentOpts.push({v:"__keep__",l:n.parentId===null?"（保持为根节点）":"（保持当前上级）"});
  if(n.parentId!==null) parentOpts.push({v:"__root__",l:"（提升为根节点）"});
  openFormModal({
    title:"编辑组织节点", fields:[["name","节点名称","text"],["note","备注","textarea"]],
    values:{name:n.name,note:n.note}, onSubmit:v=>{
      if(!v.name.trim()){ toast("名称不能为空",true); return false; }
      n.name=v.name.trim(); n.note=v.note;
      const personText=$("#advPerson").value,par=$("#advParent").value;
      applyOrgPerson(n, n.personId, personText);
      if(par!=="__keep__" && par!==n.parentId){
        const newParent=par==="__root__"?null:par;
        if(n.parentId && state.org.nodes[n.parentId]) state.org.nodes[n.parentId].children=state.org.nodes[n.parentId].children.filter(c=>c!==id);
        if(newParent===null){ state.org.rootId=id; n.parentId=null; }
        else { state.org.nodes[newParent].children.push(id); n.parentId=newParent; }
      }
      save(); render(); toast("已保存");
    }, submitText:"保存"
  });
  const extra=document.createElement("div");
  extra.className="form-grid"; extra.style.marginTop="12px"; extra.style.borderTop="1px solid #E6E6E6"; extra.style.paddingTop="12px";
  extra.innerHTML='<div class="form-field"><label>负责人（可直接输入姓名）</label><input id="advPerson" type="text" value="'+esc(orgPersonName(n))+'"></div>'+
    '<div class="form-field"><label>上级节点 / 移动层级</label><select id="advParent">'+parentOpts.map(o=>'<option value="'+esc(o.v)+'"'+(o.v==="__keep__"?" selected":"")+">"+esc(o.l)+"</option>").join("")+"</select></div>";
  $("#modalBody").appendChild(extra);
  enablePersonNameCombo($("#advPerson"));
}
function addChild(parentId){
  openFormModal({title:"添加下级节点",fields:[["name","节点名称","text"],["note","备注","textarea"],["personText","负责人（可直接输入姓名）","text"]],values:{},onSubmit:v=>{
    if(!v.name.trim()){ toast("名称不能为空",true); return false; }
    const id=newId("o"); state.org.nodes[id]={id,name:v.name.trim(),parentId:parentId,children:[],note:v.note,personId:null,personName:""};
    applyOrgPerson(state.org.nodes[id], null, v.personText);
    state.org.nodes[parentId].children.push(id); ensureParentExpanded(parentId); save(); render(); toast("已添加下级节点");
  }});
  enablePersonNameCombo($('#modalBody [data-key="personText"]'));
}
function addRoot(){
  openFormModal({title:"新建根节点",fields:[["name","节点名称","text"],["note","备注","textarea"]],values:{},onSubmit:v=>{
    if(!v.name.trim()){ toast("名称不能为空",true); return false; }
    const old=state.org.rootId;
    const id=newId("o"); state.org.nodes[id]={id,name:v.name.trim(),parentId:null,children:old&&state.org.nodes[old]?[old]:[],note:v.note,personId:null};
    if(old&&state.org.nodes[old]) state.org.nodes[old].parentId=id;
    state.org.rootId=id; save(); render(); toast("已新建根节点");
  }});
}
function addSibling(id){
  const n=state.org.nodes[id]; if(!n) return;
  if(n.parentId===null){ addRoot(); return; }
  openFormModal({title:"添加同级节点",fields:[["name","节点名称","text"],["note","备注","textarea"]],values:{},onSubmit:v=>{
    if(!v.name.trim()){ toast("名称不能为空",true); return false; }
    const nid=newId("o"); state.org.nodes[nid]={id:nid,name:v.name.trim(),parentId:n.parentId,children:[],note:v.note,personId:null};
    const arr=state.org.nodes[n.parentId].children,idx=arr.indexOf(id); arr.splice(idx+1,0,nid);
    ensureParentExpanded(n.parentId); save(); render(); toast("已添加同级节点");
  }});
}
/* 四方向新增：上=插入上级，下=下级，左/右=同级前后 */
function addRelative(id,dir){
  const n=state.org.nodes[id]; if(!n) return;
  if(dir==="down"){ addChild(id); return; }
  if((dir==="left"||dir==="right")&&n.parentId===null){
    toast("根节点没有同级，请用「上方新增」添加上级",true); return;
  }
  const titles={up:"上方新增（插入上级）",left:"左侧新增（同级在前）",right:"右侧新增（同级在后）"};
  /* 与「下方增加」保持一致的弹窗：节点名称 / 备注 / 负责人（可直接输入姓名） */
  openFormModal({title:titles[dir]||"新增节点",fields:[["name","节点名称","text"],["note","备注","textarea"],["personText","负责人（可直接输入姓名）","text"]],values:{},onSubmit:v=>{
    if(!v.name.trim()){ toast("名称不能为空",true); return false; }
    const nid=newId("o");
    if(dir==="up"){
      const oldParent=n.parentId;
      state.org.nodes[nid]={id:nid,name:v.name.trim(),parentId:oldParent,children:[id],note:v.note,personId:null,personName:""};
      n.parentId=nid;
      if(oldParent&&state.org.nodes[oldParent]){
        const arr=state.org.nodes[oldParent].children,idx=arr.indexOf(id);
        if(idx<0) arr.push(nid); else arr.splice(idx,1,nid);
      } else state.org.rootId=nid;
      ensureParentExpanded(oldParent);
    } else {
      state.org.nodes[nid]={id:nid,name:v.name.trim(),parentId:n.parentId,children:[],note:v.note,personId:null,personName:""};
      const arr=state.org.nodes[n.parentId].children,idx=arr.indexOf(id);
      arr.splice(dir==="left"?(idx<0?0:idx):(idx<0?arr.length:idx+1),0,nid);
      ensureParentExpanded(n.parentId);
    }
    applyOrgPerson(state.org.nodes[nid], null, v.personText);
    save(); render(); toast("已新增节点");
  }});
  enablePersonNameCombo($('#modalBody [data-key="personText"]'));
}
function deleteNode(id){
  const n=state.org.nodes[id]; if(!n) return;
  if(id===state.org.rootId){ toast("根节点不能删除，请先新建根节点并移动层级",true); return; }
  const kids=n.children||[];
  const doDelete=()=>{ const parent=state.org.nodes[n.parentId]; if(parent) parent.children=parent.children.filter(c=>c!==id); delete state.org.nodes[id]; save(); render(); toast("已删除节点"); };
  if(!kids.length){ openChoice("删除节点",'确定删除「'+n.name+"」？",[{label:"取消"},{label:"确认删除",cls:"btn-danger",onClick:doDelete}]); return; }
  openChoice("删除节点","「"+n.name+"」下有 "+kids.length+" 个下级节点，请选择处理方式：",[
    {label:"取消"},
    {label:"连同子树删除",cls:"btn-danger",onClick:()=>{ descendants(id).forEach(c=>delete state.org.nodes[c]); doDelete(); }},
    {label:"子节点上移一层（推荐）",cls:"btn-primary",onClick:()=>{
      const parent=state.org.nodes[n.parentId]; if(!parent) return;
      const idx=parent.children.indexOf(id);
      parent.children.splice(idx,1,...kids);
      kids.forEach(c=>{ if(state.org.nodes[c]) state.org.nodes[c].parentId=n.parentId; });
      delete state.org.nodes[id]; save(); render(); toast("已删除，子节点上移一层");
    }}
  ]);
}
function moveNode(id,dir){
  const n=state.org.nodes[id],p=state.org.nodes[n.parentId]; if(!p) return;
  const arr=p.children,idx=arr.indexOf(id),target=idx+dir;
  if(target<0||target>=arr.length) return;
  arr.splice(idx,1); arr.splice(target,0,id); save(); render(); toast("已调整顺序");
}
function openCtx(id,x,y){
  const m=$("#ctxMenu");
  m.innerHTML='<button data-menu="child">＋ 添加下级</button><button data-menu="sibling">＋ 添加同级</button>'+
    '<button data-menu="addUp">↑ 上方新增上级</button><button data-menu="addLeft">← 左侧新增同级</button><button data-menu="addRight">→ 右侧新增同级</button>'+
    '<button data-menu="edit">✎ 编辑节点</button><button data-menu="resetPos">↺ 恢复自动位置</button><div class="sep"></div>'+
    '<button data-menu="moveUp">↑ 同级上移</button><button data-menu="moveDown">↓ 同级下移</button><div class="sep"></div><button data-menu="del" class="danger">× 删除节点</button>';
  m.dataset.nodeId=id;
  m.style.left=Math.min(x,window.innerWidth-190)+"px"; m.style.top=Math.min(y,window.innerHeight-350)+"px";
  m.classList.add("show");
}
function closeCtx(){ $("#ctxMenu").classList.remove("show"); }
$("#ctxMenu").addEventListener("click",e=>{
  const b=e.target.closest("[data-menu]"); if(!b) return;
  const id=$("#ctxMenu").dataset.nodeId; closeCtx();
  ({child:addChild,sibling:addSibling,edit:editNode,del:deleteNode,
    addUp:()=>addRelative(id,"up"),addLeft:()=>addRelative(id,"left"),addRight:()=>addRelative(id,"right"),
    resetPos:resetNodePos,moveUp:()=>moveNode(id,-1),moveDown:()=>moveNode(id,1)})[b.dataset.menu](id);
});
document.addEventListener("click",e=>{
  if(!e.target.closest("#ctxMenu")) closeCtx();
  if(!e.target.closest(".dropdown")) $("#exportMenu").classList.remove("show");
  if(!e.target.closest("#picker")&&!e.target.closest("[data-picker-anchor]")) hidePicker();
  if(!e.target.closest("#nodePopover")&&!e.target.closest("[data-node-id]")) closeNodePopover();
});
document.addEventListener("keydown",e=>{ if(e.key==="Escape"){ closeDrawer(); closeModal(); closeCtx(); hidePicker(); closeNodePopover(); $("#exportMenu").classList.remove("show"); } });
$("#addRootBtn").addEventListener("click",addRoot);
document.addEventListener("click",e=>{
  const t=e.target.closest("[data-tool-act]");
  if(t){ const id=t.closest("[data-node-id]").dataset.nodeId; ({add:addChild,edit:editNode,del:deleteNode,fold:toggleFold})[t.dataset.toolAct](id); return; }
  const name=e.target.closest("[data-person-id]");
  if(name){ e.preventDefault(); e.stopPropagation(); openDrawer(name.dataset.personId,false); }
});

/* ==================== 5. 项目信息 ==================== */
function prStatusCls(s){ return s==="已完成"?"status-done":s==="进行中"?"status-doing":s==="评估中"?"status-eval":"status-wait"; }
const matFollowOpen=new Set();
function matByKey(key){
  const [prId,pdId,idx]=String(key).split("|"),pr=state.projects[prId],pd=pr&&pr.products.find(x=>x.id===pdId);
  return pd&&pd.materials&&pd.materials[Number(idx)]?pd.materials[Number(idx)]:null;
}
function mfTime(t){ const d=new Date(t); return isNaN(d)?String(t||""):(d.getMonth()+1)+"/"+d.getDate()+" "+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"); }
function matFollowInput(key){
  const els=document.querySelectorAll("[data-mat-follow-input]");
  for(const el of els){ if(el.dataset.matFollowInput===key) return el; }
  return null;
}
function addMatFollow(key){
  const el=matFollowInput(key),text=el?el.value.trim():"";
  if(!text){ toast("请输入跟进内容",true); return; }
  const m=matByKey(key); if(!m) return;
  m.follows=m.follows||[]; m.follows.push({t:new Date().toISOString(),text:text});
  save(); render(); toast("已记录跟进");
}
function delMatFollow(key,j){
  const m=matByKey(key); if(!m||!m.follows) return;
  m.follows.splice(Number(j),1); save(); render(); toast("已删除跟进记录");
}
const matFilters={};
function matFilterSet(pdId,key){
  const f=matFilters[pdId]||(matFilters[pdId]={brand:new Set(),model:new Set()});
  const v=f[key];
  f[key]=v instanceof Set?v:(v?new Set(String(v).split(",").filter(Boolean)):new Set());
  return f[key];
}
function materialFilterValues(pd,key){
  return Array.from(new Set((Array.isArray(pd.materials)?pd.materials:[]).map(m=>String(m[key]||"").trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b,"zh-CN"));
}
function materialRows(prId,pd){
  const all=Array.isArray(pd.materials)?pd.materials:[];
  const brandSet=matFilterSet(pd.id,"brand"),modelSet=matFilterSet(pd.id,"model");
  const rows=all.map((m,i)=>({m:m,i:i})).filter(x=>(!brandSet.size||brandSet.has(String(x.m.brand||"").trim()))&&(!modelSet.size||modelSet.has(String(x.m.model||"").trim()))).map(({m,i})=>{
    const key=prId+"|"+pd.id+"|"+i,fs=Array.isArray(m.follows)?m.follows:[],open=matFollowOpen.has(key);
    const followHtml=open?'<tr class="mat-follow-row"><td colspan="8"><div class="mat-follows">'+(fs.length?fs.map((fj,j)=>'<div class="mat-follow-item"><time>'+esc(mfTime(fj.t))+"</time>"+'<span class="mf-text">'+esc(fj.text)+"</span>"+'<button class="btn-icon" data-del-mat-follow="'+esc(key)+"|"+j+'" title="删除该记录">×</button></div>').join(""):'<div class="muted" style="font-size:11px">暂无跟进记录</div>')+
      '<div class="mat-follow-add"><input type="text" data-mat-follow-input="'+esc(key)+'" placeholder="输入跟进内容，回车添加"><button class="btn btn-sm" data-add-mat-follow="'+esc(key)+'">添加</button></div></div></td></tr>':"";
    return '<tr><td>'+esc(m.brand||"—")+"</td><td>"+modelJumpLink(m.brand,m.model||"")+"</td><td>"+esc(m.application||"—")+"</td><td>"+esc(m.usage||"—")+"</td><td>"+esc(m.note||"—")+"</td><td>"+attCellHTML(m.attachment,m.brand,m.model)+"</td>"+
      '<td class="mat-tools"><button class="mat-follow-btn" data-mat-follow="'+esc(key)+'" title="记录跟进">'+(fs.length?"跟进 "+fs.length:"＋跟进")+"</button></td>"+
      '<td class="mat-tools"><button class="btn-icon" data-edit-mat="'+esc(key)+'" title="编辑物料">✎</button><button class="btn-icon" data-del-mat="'+esc(key)+'" title="删除物料">🗑</button></td></tr>'+followHtml;
  }).join("");
  const head='<thead><tr>'+
    '<th class="mat-filter-th'+(brandSet.size?" filtered":"")+'" data-mat-filter-head="'+esc(pd.id)+'|brand" title="点击筛选品牌">品牌 ▾</th>'+
    '<th class="mat-filter-th'+(modelSet.size?" filtered":"")+'" data-mat-filter-head="'+esc(pd.id)+'|model" title="点击筛选型号">型号 ▾</th>'+
    '<th>应用</th><th>单机用量</th><th>备注</th><th>附件</th><th>跟进</th><th>操作</th></tr></thead>';
  return rows?'<table class="mat-table">'+head+'<tbody>'+rows+"</tbody></table>":'<div class="muted" style="padding:4px 0">'+(all.length?"没有匹配的物料":"暂无物料")+"</div>";
}
let matPopPd=null,matPopField=null,matPopDraft=null;
function closeMatPop(){ $("#matPop").style.display="none"; matPopPd=null; matPopField=null; matPopDraft=null; }
function findProductById(pdId){
  for(const pr of Object.values(state.projects)){
    const pd=(pr.products||[]).find(x=>x.id===pdId); if(pd) return {pr:pr,pd:pd};
  }
  return null;
}
function openMatFilter(pdId,field,anchor){
  const found=findProductById(pdId); if(!found) return;
  const label=field==="brand"?"品牌":"型号",vals=materialFilterValues(found.pd,field),sel=matFilterSet(pdId,field),pop=$("#matPop");
  matPopDraft=new Set(sel);
  pop.innerHTML='<div class="col-pop-title">筛选：'+label+"</div>"+
    (vals.length?vals.map(v=>'<label><input type="checkbox" data-mat-val="'+esc(v)+'"'+(matPopDraft.has(v)?" checked":"")+"> "+esc(v)+"</label>").join(""):'<div class="muted">无可筛选值</div>')+
    '<div class="col-acts"><button data-mat-act="all">全选</button><button data-mat-act="clear">清除</button><button data-mat-act="confirm" class="primary">确定</button></div>';
  const r=anchor.getBoundingClientRect(); pop.style.display="block";
  pop.style.left=Math.max(4,Math.min(r.left,window.innerWidth-190))+"px";
  pop.style.top=Math.max(4,Math.min(r.bottom+4,window.innerHeight-320))+"px";
  matPopPd=pdId; matPopField=field;
}
document.addEventListener("click",e=>{
  if(e.target.closest("#matPop")||e.target.closest("[data-mat-filter-head]")) return;
  closeMatPop();
});
$("#matPop").addEventListener("change",e=>{
  const cb=e.target.closest("[data-mat-val]"); if(!cb||!matPopDraft) return;
  if(cb.checked) matPopDraft.add(cb.dataset.matVal); else matPopDraft.delete(cb.dataset.matVal);
});
$("#matPop").addEventListener("click",e=>{
  const b=e.target.closest("[data-mat-act]"); if(!b||!matPopPd||!matPopField||!matPopDraft) return;
  const act=b.dataset.matAct,pop=$("#matPop");
  if(act==="all"){
    materialFilterValues(findProductById(matPopPd).pd,matPopField).forEach(v=>matPopDraft.add(v));
    pop.querySelectorAll("[data-mat-val]").forEach(cb=>{ cb.checked=true; });
  } else if(act==="clear"){
    matPopDraft.clear();
    pop.querySelectorAll("[data-mat-val]").forEach(cb=>{ cb.checked=false; });
  } else if(act==="confirm"){
    const set=matFilterSet(matPopPd,matPopField);
    set.clear(); matPopDraft.forEach(v=>set.add(v));
    render(); closeMatPop();
  }
});
function renderProjects(){
  const wrap=$("#projectList"),list=Object.values(state.projects);
  if(!list.length){ wrap.innerHTML='<div class="empty">还没有项目，点击右上角「新建项目」开始</div>'; return; }
  wrap.innerHTML=list.map(pr=>{
    const catalog=pr.products.length?pr.products.map(pd=>'<button class="catalog-item" data-goto-product="'+esc(pr.id)+'|'+esc(pd.id)+'" title="点击跳转到对应产品">'+esc(pd.name)+"</button>").join(""):'<span class="catalog-empty">暂无产品，点击下方「添加产品」</span>';
    return '<div class="card project-card'+(focusProjectId===pr.id?" flash":"")+'"><div class="project-head"><span class="pname">'+esc(pr.name)+"</span>"+
      '<span class="status '+prStatusCls(pr.status)+'">'+esc(pr.status)+"</span>"+
      '<span class="progress-bar"><i style="width:'+Math.max(0,Math.min(100,pr.progress))+'%"></i></span><span class="muted">'+pr.progress+"%</span>"+
      '<span class="muted">'+esc(pr.planDate||"—")+" → "+esc(pr.dueDate||"—")+"</span>"+
      '<span class="pnote">'+esc(pr.note||"")+"</span>"+
      '<button class="btn-icon" data-edit-project="'+esc(pr.id)+'" title="编辑项目">✎</button><button class="btn-icon" data-del-project="'+esc(pr.id)+'" title="删除项目">🗑</button></div>'+
      '<div class="add-row" style="border-bottom:1px dashed var(--border)"><b style="font-size:12px">项目清单：</b><span class="catalog-list">'+catalog+'</span></div>'+
      pr.products.map(pd=>{
        const owner=pdOwner(pd);
        return '<div class="product'+(focusProductId===pd.id?" flash":"")+'" id="product-'+esc(pd.id)+'">'+
          '<div class="product-head"><span class="prodname">'+esc(pd.name)+"</span>"+
          '<span class="muted">负责人：'+(owner?esc(personName(owner)):"未指定")+"</span>"+
          '<button class="btn-icon" data-edit-product="'+esc(pr.id)+"|"+esc(pd.id)+'" title="编辑产品">✎</button><button class="btn-icon" data-del-product="'+esc(pr.id)+"|"+esc(pd.id)+'" title="删除产品">🗑</button></div>'+
          (pd.note?'<div class="product-note">'+esc(pd.note)+"</div>":"")+
          '<div class="role-grid">'+ROLES.map(r=>'<div class="role-cell"><span class="role-label">'+r[1]+"</span>"+'<span class="member-list">'+personChip(roleIds(pd,r[0]),pr.id+"|"+pd.id+"|"+r[0])+'</span><button class="btn-icon" data-picker-anchor="'+esc(pr.id)+"|"+esc(pd.id)+"|"+r[0]+'" title="选择负责人（可多选）">⇄</button></div>').join("")+"</div>"+
          '<div style="padding:8px 0 0"><div class="muted">品牌 / 型号 / 应用</div>'+materialRows(pr.id,pd)+'<button class="btn btn-sm" data-add-mat="'+esc(pr.id)+"|"+esc(pd.id)+'">＋ 添加物料</button></div></div>';
      }).join("")+
      '<div class="add-row"><button class="btn btn-sm" data-add-product="'+esc(pr.id)+'">＋ 添加产品</button></div></div>';
  }).join("");
  if(focusProjectId){
    const el=wrap.querySelector('.project-card.flash'),fp=focusProjectId;
    if(el) el.scrollIntoView({block:"center",behavior:"smooth"});
    setTimeout(()=>{ if(focusProjectId===fp){ focusProjectId=null; if(el) el.classList.remove("flash"); } },2600);
  }
  if(focusProductId){
    const el=wrap.querySelector(".product.flash"),fp=focusProductId;
    if(el) el.scrollIntoView({block:"center",behavior:"smooth"});
    setTimeout(()=>{ if(focusProductId===fp){ focusProductId=null; if(el) el.classList.remove("flash"); } },2600);
  }
}
function projectFormFields(){ return [["name","项目名称","text"],["status","项目状态","select:未开始,评估中,进行中,已完成"],["progress","进度（0-100）","text"],["planDate","计划日期","date"],["dueDate","截止日期","date"],["note","备注","textarea"]]; }
$("#addProjectBtn").addEventListener("click",()=>openFormModal({title:"新建项目",fields:projectFormFields(),values:{status:"未开始",progress:0},onSubmit:v=>{
  if(!v.name.trim()){ toast("项目名称不能为空",true); return false; }
  const id=newId("pr"); state.projects[id]={id,name:v.name.trim(),note:v.note,status:v.status,progress:Math.max(0,Math.min(100,Number(v.progress)||0)),planDate:v.planDate,dueDate:v.dueDate,members:[],products:[]};
  save(); render(); toast("已新建项目");
}}));
function addMember(prId){
  openFormModal({title:"安排项目人员",fields:[["personId","选择人员","select:"],["dept","安排到部门","select:"+DEPTS.join(",")],["customDept","自定义部门（可不填）","text"]],values:{dept:"采购部"},onSubmit:v=>{
    const pr=state.projects[prId]; if(!v.personId){ toast("请选择人员",true); return false; }
    const dept=v.customDept.trim()||v.dept||"未分类";
    pr.members=pr.members||[];
    if(pr.members.some(m=>m.personId===v.personId&&(m.dept||"未分类")===dept)){ toast("该人员已在此部门，可改选其它部门",true); return false; }
    pr.members.push({personId:v.personId,dept:dept});
    save(); render(); toast("已将 "+personName(v.personId)+" 安排到"+dept);
  },submitText:"安排"});
  setSelOpts($('#modalBody [data-key="personId"]'),Object.values(state.people).map(p=>({v:p.id,l:p.name})),"");
  enablePersonSearch($('#modalBody [data-key="personId"]'));
  const tip=document.createElement("div"); tip.className="muted"; tip.style.cssText="font-size:12px;margin-top:8px;line-height:1.6";
  tip.textContent="提示：同一部门可安排多人；同一人员也可安排到多个部门。";
  $("#modalBody").appendChild(tip);
}
let pendingMatFile=null;
function renderMatAttachInfo(){
  const box=$("#matAttachInfo"); if(!box) return;
  box.innerHTML=pendingAttHTML(pendingMatFile,"clearMatFile");
  const btn=$("#clearMatFile"); if(btn) btn.onclick=()=>{ releasePendingFile(pendingMatFile); pendingMatFile=null; const f=$('#modalBody [data-key="attachment"]'); if(f) f.value=""; renderMatAttachInfo(); };
}
function editMaterial(prId,pdId,idx){
  const pr=state.projects[prId],pd=pr&&pr.products.find(x=>x.id===pdId); if(!pd) return;
  pd.materials=pd.materials||[];
  const m=idx==null?null:pd.materials[idx];
  const brandOpts=BRANDS.slice(); if(m&&m.brand&&brandOpts.indexOf(m.brand)<0) brandOpts.push(m.brand);
  pendingMatFile=m&&m.attachment?m.attachment:null;
  openFormModal({title:m?"编辑物料":"添加物料",
    fields:[["brand","品牌","select:"+brandOpts.join(",")],["model","型号","text"],["application","应用","text"],["usage","单机用量","text"],["note","备注","textarea"],["attachment","上传附件","file"]],
    values:m||{},onSubmit:async v=>{
      if(!v.brand.trim()&&!v.model.trim()){ toast("品牌或型号至少填一项",true); return false; }
      const attachment=await attachmentFromPending(pendingMatFile);
      const data=Object.assign({},m||{},{brand:v.brand.trim(),model:v.model.trim(),application:(v.application||"").trim(),usage:v.usage.trim(),note:v.note,attachment:attachment});
      if(m) pd.materials[idx]=data; else pd.materials.push(data);
      save(); render(); toast("已保存物料");
    },submitText:m?"保存":"添加"});
  const info=document.createElement("div"); info.id="matAttachInfo"; $("#modalBody").appendChild(info); renderMatAttachInfo();
  const fileInput=$('#modalBody [data-key="attachment"]');
  if(fileInput) fileInput.addEventListener("change",e=>{
    const f=e.target.files[0]; if(!f) return;
    releasePendingFile(pendingMatFile); pendingMatFile=makePendingFile(f); renderMatAttachInfo();
  });
}
$("#projectList").addEventListener("click",e=>{
  const mh=e.target.closest("[data-mat-filter-head]");
  if(mh){ e.stopPropagation(); const [pdId,field]=mh.dataset.matFilterHead.split("|"); openMatFilter(pdId,field,mh); return; }
  const gp=e.target.closest("[data-goto-product]");
  if(gp){ const [pid,pdid]=gp.dataset.gotoProduct.split("|"); focusProductId=pdid; render(); return; }
  const pa=e.target.closest("[data-picker-anchor]");
  if(pa&&!e.target.closest("button")){ openPersonPicker(pa,pa.dataset.pickerAnchor); return; }
  const b=e.target.closest("button"); if(!b) return;
  if(b.dataset.editProject){ const pr=state.projects[b.dataset.editProject]; openFormModal({title:"编辑项目",fields:projectFormFields(),values:pr,onSubmit:v=>{ if(!v.name.trim())return false; pr.name=v.name.trim(); pr.note=v.note; pr.status=v.status; pr.progress=Math.max(0,Math.min(100,Number(v.progress)||0)); pr.planDate=v.planDate; pr.dueDate=v.dueDate; save(); render(); toast("已保存"); }}); }
  else if(b.dataset.delProject){ const pr=state.projects[b.dataset.delProject]; openChoice("删除项目",'确定删除项目「'+pr.name+"」及其全部产品？",[{label:"取消"},{label:"确认删除",cls:"btn-danger",onClick:()=>{ delete state.projects[pr.id]; save(); render(); toast("已删除项目"); }}]); }
  else if(b.dataset.addProduct){ addProduct(b.dataset.addProduct); }
  else if(b.dataset.editProduct){ const [pid,pdid]=b.dataset.editProduct.split("|"),pd=state.projects[pid].products.find(x=>x.id===pdid); openProductForm(pid,pd); }
  else if(b.dataset.delProduct){ const [pid,pdid]=b.dataset.delProduct.split("|"),pr=state.projects[pid],pd=pr.products.find(x=>x.id===pdid); openChoice("删除产品",'确定删除产品「'+pd.name+"」？",[{label:"取消"},{label:"确认删除",cls:"btn-danger",onClick:()=>{ pr.products=pr.products.filter(x=>x.id!==pdid); save(); render(); toast("已删除产品"); }}]); }
  else if(b.dataset.pickerAnchor){ openPersonPicker(b,b.dataset.pickerAnchor); }
  else if(b.dataset.addMember){ addMember(b.dataset.addMember); }
  else if(b.dataset.delMember){ e.stopPropagation(); const [pid,idx]=b.dataset.delMember.split("|"),pr=state.projects[pid]; pr.members.splice(Number(idx),1); save(); render(); toast("已从该部门移除该人员"); }
  else if(b.dataset.matFollow){ const key=b.dataset.matFollow; if(matFollowOpen.has(key)) matFollowOpen.delete(key); else matFollowOpen.add(key); render(); }
  else if(b.dataset.addMatFollow){ addMatFollow(b.dataset.addMatFollow); }
  else if(b.dataset.delMatFollow){ const raw=b.dataset.delMatFollow,at=raw.lastIndexOf("|"); delMatFollow(raw.slice(0,at),raw.slice(at+1)); }
  else if(b.dataset.addMat){ const [pid,pdid]=b.dataset.addMat.split("|"); editMaterial(pid,pdid,null); }
  else if(b.dataset.editMat){ const [pid,pdid,idx]=b.dataset.editMat.split("|"); editMaterial(pid,pdid,Number(idx)); }
  else if(b.dataset.delMat){ const [pid,pdid,idx]=b.dataset.delMat.split("|"),pr=state.projects[pid],pd=pr.products.find(x=>x.id===pdid); pd.materials.splice(Number(idx),1); save(); render(); toast("已删除物料"); }
});
document.addEventListener("click",e=>{
  if(e.target.closest&&e.target.closest("[data-goto-project],[data-goto-product],[data-goto-biz],[data-goto-person-biz],[data-alpha]")) return;
  clearFocusHighlights();
});
$("#projectList").addEventListener("keydown",e=>{
  if(e.key==="Enter"&&e.target&&e.target.dataset&&e.target.dataset.matFollowInput){ e.preventDefault(); addMatFollow(e.target.dataset.matFollowInput); }
});
function openProductForm(pid,pd){
  const isEdit=!!pd;
  openFormModal({title:isEdit?"编辑产品":"添加产品",fields:[["name","产品名称","text"],["owner","负责人","select:"],["note","备注","textarea"]],values:pd||{},onSubmit:v=>{
    if(!v.name.trim()){ toast("产品名称不能为空",true); return false; }
    const pr=state.projects[pid]; if(!pr) return false;
    const owner=v.owner&&state.people[v.owner]?v.owner:"";
    if(isEdit){ pd.name=v.name.trim(); pd.owner=owner; pd.note=v.note; }
    else pr.products.push({id:newId("pd"),name:v.name.trim(),note:v.note,owner:owner,roles:{manager:[],purchasing:[],hardware:[],software:[]},materials:[]});
    save(); render(); toast(isEdit?"已保存产品":"已添加产品");
  }});
  const sel=$('#modalBody [data-key="owner"]');
  setSelOpts(sel,Object.values(state.people).map(p=>({v:p.id,l:p.name})),pd&&pd.owner||"");
  enablePersonSearch(sel);
  const noteWrap=$('#modalBody [data-key="note"]')&&$('#modalBody [data-key="note"]').closest(".form-field");
  if(noteWrap) noteWrap.classList.add("note-newline"); /* 备注另起一行 */
}
function addProduct(pid){ openProductForm(pid,null); }
/* 人员选择器：项目角色（多选）/ 业务记录人员字段（单选） */
let pickerTarget=null, pickerSelected=[];
const PICKER_KIND_LABEL={quote:"对接人",sample:"样品接收人",followup:"负责人",todo:"对接人"};
function pickerHeadText(){
  if(!pickerTarget) return "";
  let title;
  if(pickerTarget.kind){
    title=PICKER_KIND_LABEL[pickerTarget.kind]||"人员";
    const nm=pickerSelected.length&&state.people[pickerSelected[0]]?state.people[pickerSelected[0]].name:"";
    return title+"（"+(nm?"已选："+nm:"未选择")+" · 单选）";
  }
  const roleName=(ROLES.find(r=>r[0]===pickerTarget.role)||["","负责人"])[1];
  const names=pickerSelected.map(id=>state.people[id]&&state.people[id].name).filter(Boolean);
  return roleName+"（已选 "+pickerSelected.length+" 人，可多选"+(names.length?"："+names.join("、"):"")+"）";
}
/* spec: "pid|pdid|role"（项目角色，多选）或 "biz~kind|id|field"（业务记录，单选） */
function openPersonPicker(anchor,spec){
  const p=$("#picker"),raw=String(spec||"");
  if(raw.indexOf("biz~")===0){
    const [kind,id,field]=raw.slice(4).split("|");
    const arr=kind==="quote"?state.quotes:kind==="sample"?state.samples:kind==="followup"?state.followups:state.todos;
    const rec=(arr||[]).find(x=>x.id===id); if(!rec) return;
    pickerTarget={kind,id,field};
    pickerSelected=rec[field]&&state.people[rec[field]]?[rec[field]]:[];
  } else {
    const [pid,pdid,role]=raw.split("|");
    const pd=state.projects[pid]&&state.projects[pid].products.find(x=>x.id===pdid); if(!pd) return;
    pickerTarget={pid,pdid,role};
    pickerSelected=roleIds(pd,role).slice();
  }
  $("#pickerHead").textContent=pickerHeadText();
  const r=anchor.getBoundingClientRect();
  p.style.left=Math.min(r.left,window.innerWidth-235)+"px"; p.style.top=Math.min(r.bottom+4,window.innerHeight-350)+"px";
  $("#pickerSearch").value=""; renderPickerList(); p.classList.add("show"); $("#pickerSearch").focus();
}
function hidePicker(){ $("#picker").classList.remove("show"); pickerTarget=null; pickerSelected=[]; }
function renderPickerList(){
  const kw=$("#pickerSearch").value.trim().toLowerCase();
  const list=Object.values(state.people).filter(p=>!kw||[p.name,p.dept,p.position,p.phone,p.email].some(v=>String(v||"").toLowerCase().includes(kw)));
  $("#pickerHead").textContent=pickerHeadText();
  $("#pickerList").innerHTML=list.map(p=>{
    const on=pickerSelected.indexOf(p.id)>=0;
    return '<button data-pick="'+esc(p.id)+'"><span style="display:inline-block;width:15px">'+(on?"✓":"")+'</span>'+esc(p.name)+(p.dept?' <small style="color:#7F7F7F;font-size:11px">'+esc(p.dept)+"</small>":"")+"</button>";
  }).join("")+(list.length?"":'<div style="padding:8px;color:#7F7F7F;font-size:12px">无匹配人员</div>');
}
$("#pickerSearch").addEventListener("input",renderPickerList);
$("#pickerList").addEventListener("click",e=>{
  e.stopPropagation(); // 防止冒泡到 document 的全局 click（重建列表后 target 会脱离 DOM 被误判为外部点击）
  const b=e.target.closest("[data-pick]"); if(!b||!pickerTarget) return;
  const id=b.dataset.pick;
  if(pickerTarget.kind){ pickerSelected=[id]; }
  else { const idx=pickerSelected.indexOf(id); if(idx>=0) pickerSelected.splice(idx,1); else pickerSelected.push(id); }
  renderPickerList();
});
$("#pickerClear").addEventListener("click",e=>{ e.stopPropagation(); pickerSelected=[]; renderPickerList(); });
$("#pickerDone").addEventListener("click",e=>{
  e.stopPropagation();
  if(!pickerTarget) return;
  if(pickerTarget.kind){
    const {kind,id,field}=pickerTarget;
    const arr=kind==="quote"?state.quotes:kind==="sample"?state.samples:kind==="followup"?state.followups:state.todos;
    const rec=(arr||[]).find(x=>x.id===id); if(!rec) return;
    rec[field]=pickerSelected[0]||"";
    if(kind==="quote"&&field==="contactId") rec.contact=rec.contactId&&state.people[rec.contactId]?state.people[rec.contactId].name:"";
    save(); hidePicker(); render(); toast(rec[field]?"已设置"+(PICKER_KIND_LABEL[kind]||"人员")+"："+personName(rec[field]):"已清除"+(PICKER_KIND_LABEL[kind]||"人员"));
    return;
  }
  const {pid,pdid,role}=pickerTarget;
  const pd=state.projects[pid].products.find(x=>x.id===pdid);
  const n=pickerSelected.length;
  pd.roles[role]=pickerSelected.slice();
  save(); hidePicker(); render(); toast("已确认负责人（共 "+n+" 人）");
});

/* ==================== 5a. 报价明细 / 送样明细 ==================== */
function projectMaterialEntries(projectId){
  const pr=state.projects[projectId]; const out=[];
  if(!pr) return out;
  (pr.products||[]).forEach(pd=>(pd.materials||[]).forEach((m,i)=>out.push({productId:pd.id,idx:i,brand:m.brand||"—",model:m.model||"—",usage:m.usage||"",label:pd.name+"｜"+(m.brand||"—")+" / "+(m.model||"—")})));
  return out;
}
function materialByLabel(label,projectId){
  if(!label) return null;
  return projectMaterialEntries(projectId).find(m=>m.label===label)||null;
}
function materialByModel(model,projectId){
  const s=String(model||"").trim(); if(!s) return null;
  const list=projectMaterialEntries(projectId);
  return list.find(m=>m.model===s)||list.find(m=>m.label===s)||null;
}
/* 文本框 + 可选下拉：项目有数据时给出候选，没有候选时仍可自由填写 */
function attachCombo(input,listId,getOptions){
  if(!input) return null;
  const wrap=document.createElement("div"); wrap.className="combo-wrap";
  input.parentNode.insertBefore(wrap,input); wrap.appendChild(input);
  const toggle=document.createElement("button"); toggle.type="button"; toggle.className="combo-toggle"; toggle.tabIndex=-1; toggle.title="展开备选"; toggle.textContent="▾";
  const list=document.createElement("div"); list.className="combo-list"; list.id=listId;
  wrap.appendChild(toggle); wrap.appendChild(list);
  initCombo(input,list,getOptions);
  const refresh=()=>{ toggle.style.visibility=(getOptions()||[]).filter(Boolean).length?"visible":"hidden"; refreshCombo(list); };
  refresh();
  return list;
}
/* 项目 + 品牌/型号 或 项目 + 型号 的联想与单机用量自动带出 */
function bindBizMaterial(kind,item){
  const us=$('#modalBody [data-key="usage"]'),ps=$('#modalBody [data-key="projectId"]');
  if(!us||!ps) return;
  let touched=false; us.addEventListener("input",()=>{ touched=true; });
  const entries=()=>projectMaterialEntries(ps.value);
  const uniq=arr=>Array.from(new Set(arr.filter(v=>v&&v!=="—")));
  const applyUsage=m=>{ if(!touched&&m) us.value=m.usage||""; };
  if(kind==="quote"){
    const bs=$('#modalBody [data-key="brand"]'),mo=$('#modalBody [data-key="model"]');
    if(!bs||!mo) return;
    const brandList=attachCombo(bs,"quoteBrandList",()=>uniq(entries().map(m=>m.brand)));
    const modelList=attachCombo(mo,"quoteModelList",()=>uniq(entries().map(m=>m.model)));
    const refresh=()=>{ refreshCombo(brandList); refreshCombo(modelList); };
    ps.addEventListener("change",()=>{ refresh(); }); /* 选择项目只更新候选，不自动填充品牌/型号/用量 */
    bs.addEventListener("change",()=>{ refreshCombo(modelList); applyUsage(entries().find(m=>m.brand===bs.value&&m.model===mo.value)); });
    mo.addEventListener("change",()=>applyUsage(entries().find(m=>m.brand===bs.value&&m.model===mo.value)));
    refresh();
  } else {
    const ms=$('#modalBody [data-key="material"]'); if(!ms) return;
    const modelList=attachCombo(ms,"sampleModelList",()=>uniq(entries().map(m=>m.model)));
    ps.addEventListener("change",()=>refreshCombo(modelList));
    ms.addEventListener("change",()=>applyUsage(materialByModel(ms.value,ps.value)));
  }
}
const SAMPLE_STATUSES=["已申请","已送样","测试中","测试OK","测试NG"];
function bizStatusCls(s){
  if(s==="测试OK"||s==="已成交"||s==="已报价") return "status-done";
  if(s==="测试中"||s==="客户确认中"||s==="已申请"||s==="待报价") return "status-eval";
  if(s==="已送样") return "status-doing";
  if(s==="测试NG"||s==="已失效") return "status-hold";
  return "status-wait";
}
function projectLink(id){
  if(!id||!state.projects[id]) return "—";
  return '<button class="link-project" data-goto-project="'+esc(id)+'">'+esc(state.projects[id].name)+"</button>";
}
/* 表头列配置：可拖动排序、按列筛选、升降序 */
const BIZ_COLS={
  people:[
    {k:"name",label:"姓名",v:x=>x.name||""},
    {k:"keynote",label:"重要性",v:x=>Number(x.keynote)||0},
    {k:"gender",label:"性别",v:x=>x.gender||""},
    {k:"dept",label:"部门",v:x=>x.dept||""},
    {k:"position",label:"职位",v:x=>x.position||""},
    {k:"phone",label:"电话",v:x=>x.phone||""},
    {k:"email",label:"邮箱",v:x=>x.email||""},
    {k:"projects",label:"关联产品",v:x=>personProductInfo(x.id).map(p=>p.name).join("、")},
    {k:"biz",label:"关联业务",v:x=>{ const b=personBizInfo(x.id); return "报价"+(b.quotes.length?" "+b.quotes.length:"")+" / 送样"+(b.samples.length?" "+b.samples.length:"")+" / 跟进"+(b.followups.length?" "+b.followups.length:"")+" / 待办"+(b.todos.length?" "+b.todos.length:""); }}
  ],
  todo:[
    {k:"done",label:"完成",v:x=>x.done?"已完成":"未完成"},
    {k:"title",label:"事项",v:x=>x.title||""},
    {k:"priority",label:"优先级",v:x=>x.priority||""},
    {k:"person",label:"对接人",v:x=>personName(x.personId)},
    {k:"status",label:"状态",v:x=>x.status||""},
    {k:"dueDate",label:"截止日期",v:x=>x.dueDate||""},
    {k:"note",label:"备注",v:x=>x.note||""}
  ],
  quote:[
    {k:"date",label:"报价日期",v:x=>x.date||"",c:x=>esc(x.date||"—")},
    {k:"project",label:"项目",v:x=>x.projectId&&state.projects[x.projectId]?state.projects[x.projectId].name:"",c:x=>projectLink(x.projectId)},
    {k:"product",label:"产品",v:x=>{ const pr=x.projectId&&state.projects[x.projectId]; const pd=pr&&(pr.products||[]).find(pd=>pd.id===x.productId); return pd?pd.name:""; },c:x=>{ const pr=x.projectId&&state.projects[x.projectId]; const pd=pr&&(pr.products||[]).find(pd=>pd.id===x.productId); return pd?esc(pd.name):"—"; }},
    {k:"brand",label:"品牌",v:x=>x.brand||"",c:x=>esc(x.brand||"—")},
    {k:"model",label:"型号",v:x=>x.model||"",c:x=>modelJumpLink(x.brand,x.model||"")},
    {k:"usage",label:"单机用量",v:x=>x.usage||"",c:x=>esc(x.usage||"—")},
    {k:"contact",label:"对接人",v:x=>x.contactId&&state.people[x.contactId]?state.people[x.contactId].name:(x.contact||""),c:x=>x.contactId&&state.people[x.contactId]?personChip(x.contactId,"biz~quote|"+x.id+"|contactId"):(x.contact?esc(x.contact):personChip(null,"biz~quote|"+x.id+"|contactId"))},
    {k:"monthlyQty",label:"月用量",v:x=>x.monthlyQty||"",c:x=>esc(x.monthlyQty||"—")},
    {k:"price",label:"单价",v:x=>x.price||"",c:x=>esc(x.price||"—")},
    {k:"amount",label:"总价",v:x=>x.amount||"",c:x=>"<b>"+esc(x.amount||"—")+"</b>"},
    {k:"status",label:"状态",v:x=>x.status||"",c:x=>'<span class="status '+bizStatusCls(x.status)+'">'+esc(x.status)+"</span>"},
    {k:"follow",label:"跟进",v:x=>Array.isArray(x.follows)?x.follows.length:0,c:x=>{ const n=Array.isArray(x.follows)?x.follows.length:0; return '<button class="mat-follow-btn" data-quote-follow="'+esc(x.id)+'" title="记录跟进">'+(n?"跟进 "+n:"＋跟进")+"</button>"; }},
  ],
  sample:[
    {k:"date",label:"送样日期",v:x=>x.date||"",c:x=>esc(x.date||"—")},
    {k:"project",label:"项目",v:x=>x.projectId&&state.projects[x.projectId]?state.projects[x.projectId].name:"",c:x=>projectLink(x.projectId)},
    {k:"product",label:"产品",v:x=>{ const pr=x.projectId&&state.projects[x.projectId]; const pd=pr&&(pr.products||[]).find(pd=>pd.id===x.productId); return pd?pd.name:""; },c:x=>{ const pr=x.projectId&&state.projects[x.projectId]; const pd=pr&&(pr.products||[]).find(pd=>pd.id===x.productId); return pd?esc(pd.name):"—"; }},
    {k:"material",label:"型号",v:x=>x.material||"",c:x=>modelJumpLink(x.brand,x.material||"")},
    {k:"usage",label:"单机用量",v:x=>x.usage||"",c:x=>esc(x.usage||"—")},
    {k:"qty",label:"送样数量",v:x=>x.qty||"",c:x=>esc(x.qty||"—")},
    {k:"person",label:"样品接收人",v:x=>personName(x.personId),c:x=>personChip(x.personId,"biz~sample|"+x.id+"|personId")},
    {k:"status",label:"状态",v:x=>x.status||"",c:x=>'<span class="status '+bizStatusCls(x.status)+'" data-sample-status="'+esc(x.id)+'" title="双击切换状态">'+esc(x.status)+"</span>"},
    {k:"follow",label:"跟进",v:x=>Array.isArray(x.follows)?x.follows.length:0,c:x=>{ const n=Array.isArray(x.follows)?x.follows.length:0; return '<button class="mat-follow-btn" data-sample-follow="'+esc(x.id)+'" title="记录跟进">'+(n?"跟进 "+n:"＋跟进")+"</button>"; }}
  ],
  followup:[
    {k:"title",label:"事项",v:x=>x.title||"",c:x=>"<b>"+esc(x.title)+"</b>",edit:"title"},
    {k:"projects",label:"关联项目",v:x=>projectLinks(x),c:x=>esc(projectLinks(x)),edit:"projects"},
    {k:"person",label:"负责人",v:x=>personName(x.personId),c:x=>personChip(x.personId,"biz~followup|"+x.id+"|personId"),edit:"person"},
    {k:"status",label:"状态",v:x=>x.status||"",c:x=>'<span class="status '+statusCls(x.status)+'">'+esc(x.status)+"</span>",edit:"status"},
    {k:"progress",label:"进度（可滑动）",v:x=>String(Math.max(0,Math.min(100,Number(x.progress)||0))),c:x=>{ const p=Math.max(0,Math.min(100,Number(x.progress)||0)); return '<span class="progress-slider" data-progress-id="'+esc(x.id)+'" title="按住左右滑动调整进度（10% 步进）"><i style="width:'+p+'%"></i></span><span class="progress-pct">'+p+"%</span>"; },edit:"progress"},
    {k:"planDate",label:"计划日期",v:x=>x.planDate||"",c:x=>esc(x.planDate||"—"),edit:"planDate"},
    {k:"dueDate",label:"截止日期",v:x=>x.dueDate||"",c:x=>esc(x.dueDate||"—"),edit:"dueDate"},
    {k:"note",label:"备注",v:x=>x.note||"",c:x=>esc(trunc(x.note||"—",24)),edit:"note"}
  ]
};
const BIZ_DATA={people:()=>Object.values(state.people),quote:()=>state.quotes,sample:()=>state.samples,followup:()=>state.followups,todo:()=>state.todos};
const bizUi={people:{filter:{},sort:""},quote:{filter:{},sort:""},sample:{filter:{},sort:""},followup:{filter:{},sort:""},todo:{filter:{},sort:""}};
const BIZ_ORDER_KEY=k=>k==="quote"?"quoteCols":(k==="sample"?"sampleCols":(k==="todo"?"todoCols":(k==="people"?"peopleCols":"followupCols")));
function bizOrder(kind){
  const key=BIZ_ORDER_KEY(kind),valid=BIZ_COLS[kind].map(c=>c.k);
  /* 报价 / 送样 / 跟进进度 / 其它待办：恢复固定表头顺序，忽略以前拖动保存的顺序 */
  if(kind==="quote"||kind==="sample"||kind==="followup"||kind==="todo"){ state.meta[key]=valid.slice(); return state.meta[key]; }
  /* 人员表头顺序升级：首次加载新顺序时重置一次，之后仍可拖动 */
  if(kind==="people"&&state.meta["peopleColsVer"]!=="v2"){ state.meta[key]=valid.slice(); state.meta["peopleColsVer"]="v2"; }
  const saved=(state.meta[key]||[]).filter(k=>valid.indexOf(k)>=0);
  valid.forEach(k=>{ if(saved.indexOf(k)<0) saved.push(k); });
  state.meta[key]=saved; return saved;
}
function bizFiltered(kind,list){
  const ui=bizUi[kind],by={}; BIZ_COLS[kind].forEach(c=>{ by[c.k]=c; });
  Object.keys(ui.filter).forEach(k=>{
    const set=ui.filter[k]; if(!set||!set.size||!by[k]) return;
    list=list.filter(x=>set.has(String(by[k].v(x))));
  });
  if(ui.sort){
    const desc=ui.sort.charAt(0)==="-",k=desc?ui.sort.slice(1):ui.sort,c=by[k];
    if(c) list=list.slice().sort((a,b)=>{ const r=String(c.v(a)).localeCompare(String(c.v(b)),undefined,{numeric:true}); return desc?-r:r; });
  }
  return list;
}
/* 报价跟进：沿用项目物料的「＋跟进 / 跟进 N」展开记录方式 */
const quoteFollowOpen=new Set();
function quoteById(id){ return state.quotes.find(q=>q.id===id)||null; }
function quoteFollowInput(id){
  const els=document.querySelectorAll("[data-quote-follow-input]");
  for(const el of els){ if(el.dataset.quoteFollowInput===id) return el; }
  return null;
}
function addQuoteFollow(id){
  const el=quoteFollowInput(id),text=el?el.value.trim():"";
  if(!text){ toast("请输入跟进内容",true); return; }
  const q=quoteById(id); if(!q) return;
  q.follows=Array.isArray(q.follows)?q.follows:[];
  q.follows.push({t:new Date().toISOString(),text:text});
  save(); render(); toast("已记录跟进");
}
function delQuoteFollow(id,j){
  const q=quoteById(id); if(!q||!Array.isArray(q.follows)) return;
  q.follows.splice(Number(j),1); save(); render(); toast("已删除跟进记录");
}
function quoteFollowHtml(q,cols){
  if(!quoteFollowOpen.has(q.id)) return "";
  const fs=Array.isArray(q.follows)?q.follows:[];
  return '<tr class="mat-follow-row"><td colspan="'+(cols+1)+'"><div class="mat-follows">'+
    (fs.length?fs.map((fj,j)=>'<div class="mat-follow-item"><time>'+esc(mfTime(fj.t))+"</time>"+'<span class="mf-text">'+esc(fj.text)+"</span>"+'<button class="btn-icon" data-del-quote-follow="'+esc(q.id)+"|"+j+'" title="删除该记录">×</button></div>').join(""):'<div class="muted" style="font-size:11px">暂无跟进记录</div>')+
    '<div class="mat-follow-add"><input type="text" data-quote-follow-input="'+esc(q.id)+'" placeholder="输入跟进内容，回车添加"><button class="btn btn-sm" data-add-quote-follow="'+esc(q.id)+'">添加</button></div></div></td></tr>';
}
/* 送样跟进：与报价 / 物料跟进一致 */
const sampleFollowOpen=new Set();
function sampleById(id){ return state.samples.find(s=>s.id===id)||null; }
function sampleFollowInput(id){
  const els=document.querySelectorAll("[data-sample-follow-input]");
  for(const el of els){ if(el.dataset.sampleFollowInput===id) return el; }
  return null;
}
function addSampleFollow(id){
  const el=sampleFollowInput(id),text=el?el.value.trim():"";
  if(!text){ toast("请输入跟进内容",true); return; }
  const s=sampleById(id); if(!s) return;
  s.follows=Array.isArray(s.follows)?s.follows:[];
  s.follows.push({t:new Date().toISOString(),text:text});
  save(); render(); toast("已记录跟进");
}
function delSampleFollow(id,j){
  const s=sampleById(id); if(!s||!Array.isArray(s.follows)) return;
  s.follows.splice(Number(j),1); save(); render(); toast("已删除跟进记录");
}
function sampleFollowHtml(s,cols){
  if(!sampleFollowOpen.has(s.id)) return "";
  const fs=Array.isArray(s.follows)?s.follows:[];
  return '<tr class="mat-follow-row"><td colspan="'+(cols+1)+'"><div class="mat-follows">'+
    (fs.length?fs.map((fj,j)=>'<div class="mat-follow-item"><time>'+esc(mfTime(fj.t))+"</time>"+'<span class="mf-text">'+esc(fj.text)+"</span>"+'<button class="btn-icon" data-del-sample-follow="'+esc(s.id)+"|"+j+'" title="删除该记录">×</button></div>').join(""):'<div class="muted" style="font-size:11px">暂无跟进记录</div>')+
    '<div class="mat-follow-add"><input type="text" data-sample-follow-input="'+esc(s.id)+'" placeholder="输入跟进内容，回车添加"><button class="btn btn-sm" data-add-sample-follow="'+esc(s.id)+'">添加</button></div></div></td></tr>';
}
function renderBizTable(kind,list,wrapSel,key){
  const wrap=$(wrapSel);
  if(!list.length){
    const msg=kind==="quote"?(state.quotes.length?"没有匹配的报价":"还没有报价记录，点击「新增报价」开始"):kind==="sample"?(state.samples.length?"没有匹配的送样":"还没有送样记录，点击「新增送样」开始"):(state.followups.length?"没有符合条件的跟进事项":"没有跟进事项，点击「新增跟进」开始");
    wrap.innerHTML='<div class="empty">'+msg+"</div>"; return;
  }
  const order=bizOrder(kind),by={},ui=bizUi[kind]; BIZ_COLS[kind].forEach(c=>{ by[c.k]=c; });
  const heads=order.map(k=>{
    const c=by[k],filtered=ui.filter[k]&&ui.filter[k].size,mark=ui.sort.replace("-","")===k?(ui.sort.charAt(0)==="-"?" ↓":" ↑"):"";
    const moveable=kind==="people"; /* 报价 / 跟进 / 待办 / 送样：表头固定不可调整 */
    return '<th class="col-filter-th'+(moveable?" col-sortable":"")+(filtered?" filtered":"")+'" data-kind="'+kind+'" data-col="'+k+'" title="单击筛选 · 按住表头左右拖动查看'+(moveable?" · 用 ⋮⋮ 拖动排序":"")+'">'+esc(c.label)+'<button class="col-filter" title="筛选">▾</button><span class="sort-mark">'+mark+'</span>'+(moveable?'<span class="col-handle" draggable="true" title="按住拖动调整列顺序">⋮⋮</span>':"")+"</th>";
  }).join("")+'<th style="width:78px">操作</th>';
  wrap.innerHTML='<table><thead><tr>'+heads+"</tr></thead><tbody>"+
    list.map(x=>'<tr'+((kind==="quote"||kind==="sample")?' data-biz-row-id="'+esc(x.id)+'"':"")+(kind==="followup"?' data-followup-row="'+esc(x.id)+'"':"")+(focusBiz&&focusBiz.kind===kind&&focusBiz.id===x.id?' class="flash" data-biz-row="'+esc(x.id)+'"':"")+'>'+order.map(k=>{
      const c=by[k],cls=((k==="note"?"todo-note ":"")+(c.edit?"editable-cell":"")).trim();
      const attrs=(cls?' class="'+cls+'"':"")+(c.edit?' data-edit-field="'+c.edit+'"':"");
      return "<td"+attrs+">"+c.c(x)+"</td>";
    }).join("")+
      '<td><button class="btn-icon" data-edit-'+key+'="'+esc(x.id)+'" title="编辑">✎</button><button class="btn-icon" data-del-'+key+'="'+esc(x.id)+'" title="删除">🗑</button></td></tr>'+(kind==="quote"?quoteFollowHtml(x,order.length):(kind==="sample"?sampleFollowHtml(x,order.length):""))).join("")+"</tbody></table>";
  if(kind==="quote"||kind==="sample"){
    wrap.querySelectorAll("tbody tr:not(.mat-follow-row) td").forEach(td=>{
      if(td.querySelector("button,a,.status")) return;
      const n=(td.textContent||"").trim().length;
      let fs=12.5; if(n>10)fs=12; if(n>16)fs=11.5; if(n>24)fs=11; if(n>34)fs=10.5;
      td.style.fontSize=fs+"px"; if(n>16) td.title=(td.textContent||"").trim();
    });
  }
  if(focusBiz&&focusBiz.kind===kind){
    const el=wrap.querySelector('.flash[data-biz-row]'),fb=focusBiz;
    if(el) el.scrollIntoView({block:"center",behavior:"smooth"});
    setTimeout(()=>{ if(focusBiz===fb){ focusBiz=null; if(el) el.classList.remove("flash"); } },2600);
  }
}
/* 表头拖动排序 */
let colDrag=null,lastColDragAt=0;
document.addEventListener("dragstart",e=>{
  const h=e.target.closest(".col-handle"); if(!h) return;
  const th=h.closest("th.col-sortable"); if(!th) return;
  colDrag={kind:th.dataset.kind,key:th.dataset.col};
  e.dataTransfer.effectAllowed="move"; e.dataTransfer.setData("text/plain",th.dataset.col); th.classList.add("dragging");
});
document.addEventListener("dragover",e=>{
  const th=e.target.closest("th.col-sortable"); if(!th||!colDrag||th.dataset.kind!==colDrag.kind) return;
  e.preventDefault();
  document.querySelectorAll("th.col-sortable").forEach(x=>x.classList.remove("drop-before","drop-after"));
  const r=th.getBoundingClientRect(); th.classList.add(e.clientX<r.left+r.width/2?"drop-before":"drop-after");
});
document.addEventListener("drop",e=>{
  const th=e.target.closest("th.col-sortable"); if(!th||!colDrag||th.dataset.kind!==colDrag.kind) return;
  e.preventDefault();
  const order=bizOrder(colDrag.kind),from=order.indexOf(colDrag.key),to=order.indexOf(th.dataset.col);
  if(from>=0&&to>=0&&from!==to){
    order.splice(from,1); order.splice(to,0,colDrag.key);
    state.meta[BIZ_ORDER_KEY(colDrag.kind)]=order; save();
  }
  lastColDragAt=Date.now(); colDrag=null; render();
});
document.addEventListener("dragend",()=>{ lastColDragAt=Date.now(); colDrag=null; document.querySelectorAll("th.col-sortable").forEach(x=>x.classList.remove("dragging","drop-before","drop-after")); });
/* 表头 / 表格区域按住左右拖动平移（表格横向溢出时） */
let headPan=null,lastHeadPanAt=0;
document.addEventListener("mousedown",e=>{
  if(e.button!==0||colDrag) return;
  if(e.target.closest(".col-handle,.col-filter,#colPop,button,input,a,.progress-slider,[data-progress-id]")) return;
  const wrap=e.target.closest(".table-wrap"); if(!wrap) return;
  const th=e.target.closest("th"); if(!th) return;
  if(wrap.scrollWidth<=wrap.clientWidth+1) return;
  headPan={wrap,th,startX:e.clientX,startSL:wrap.scrollLeft,moved:false};
});
window.addEventListener("mousemove",e=>{
  if(!headPan) return;
  const dx=e.clientX-headPan.startX;
  if(!headPan.moved&&Math.abs(dx)>3){ headPan.moved=true; headPan.wrap.classList.add("panning"); }
  if(!headPan.moved) return;
  e.preventDefault();
  headPan.wrap.scrollLeft=headPan.startSL-dx;
});
window.addEventListener("mouseup",()=>{
  if(!headPan) return;
  if(headPan.moved) lastHeadPanAt=Date.now();
  headPan.wrap.classList.remove("panning"); headPan=null;
});
/* 列筛选弹层 */
let colPopKind=null,colPopKey=null;
function closeColPop(){ $("#colPop").style.display="none"; colPopKey=null; }
function openColPop(kind,k,anchor){
  const c=BIZ_COLS[kind].find(c=>c.k===k); if(!c) return;
  const vals=[...new Set(BIZ_DATA[kind]().map(c.v))].sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true}));
  const sel=bizUi[kind].filter[k]||new Set(),pop=$("#colPop");
  const isStar=kind==="people"&&k==="keynote";
  const labelOf=v=>isStar?(Number(v)?starText(v):"（空）"):(v||"（空）");
  pop.innerHTML='<div class="col-pop-title">筛选：'+esc(c.label)+"</div>"+
    (vals.length?vals.map(v=>'<label><input type="checkbox" data-col-val="'+esc(String(v))+'"'+(sel.has(String(v))?" checked":"")+"> "+esc(labelOf(v))+"</label>").join(""):'<div class="muted">无可筛选值</div>')+
    '<div class="col-acts"><button data-col-act="all">全部</button><button data-col-act="asc">升序</button><button data-col-act="desc">降序</button><button data-col-act="clear">清除排序</button></div>';
  const r=anchor.getBoundingClientRect(); pop.style.display="block";
  pop.style.left=Math.max(4,Math.min(r.left,window.innerWidth-190))+"px";
  pop.style.top=Math.max(4,Math.min(r.bottom+4,window.innerHeight-320))+"px";
  colPopKind=kind; colPopKey=k;
}
document.addEventListener("click",e=>{
  if(Date.now()-lastColDragAt<280||Date.now()-lastHeadPanAt<280) return;
  const th=e.target.closest("th.col-filter-th, th.people-filter");
  if(th && !e.target.closest(".col-handle")){
    if(th.dataset.kind==="people" && !th.querySelector(".col-filter")) return;
    e.stopPropagation(); openColPop(th.dataset.kind,th.dataset.col,th.querySelector(".col-filter")||th); return;
  }
  if(!e.target.closest("#colPop")) closeColPop();
});
$("#colPop").addEventListener("change",e=>{
  const cb=e.target.closest("[data-col-val]"); if(!cb||!colPopKey) return;
  const ui=bizUi[colPopKind]; let set=ui.filter[colPopKey];
  if(!set){ set=new Set(); ui.filter[colPopKey]=set; }
  if(cb.checked) set.add(cb.dataset.colVal); else set.delete(cb.dataset.colVal);
  if(!set.size) delete ui.filter[colPopKey];
  render();
});
$("#colPop").addEventListener("click",e=>{
  const b=e.target.closest("[data-col-act]"); if(!b||!colPopKey) return;
  const ui=bizUi[colPopKind],act=b.dataset.colAct;
  if(act==="all") delete ui.filter[colPopKey];
  else if(act==="asc") ui.sort=colPopKey;
  else if(act==="desc") ui.sort="-"+colPopKey;
  else if(act==="clear") ui.sort="";
  render();
});
const QUOTE_FIELDS=[["date","报价日期","date"],["projectId","项目","select:"],["productId","产品","select:"],["brand","品牌","text"],["model","型号","text"],["usage","单机用量","text"],["contactId","对接人","select:"],["monthlyQty","月用量","text"],["price","单价（元）","text"],["amount","总价（元）","text"],["status","状态","select:待报价,已报价,客户确认中,已成交,已失效"],["note","备注","textarea"],["attachment","附件","file"]];
const SAMPLE_FIELDS=[["date","送样日期","date"],["projectId","项目","select:"],["productId","产品","select:"],["material","型号","text"],["usage","单机用量","text"],["qty","送样数量","text"],["personId","样品接收人","select:"],["status","状态","select:"+SAMPLE_STATUSES.join(",")],["note","备注","textarea"],["attachment","附件","file"]];
let pendingQuoteFile=null;
function renderQuoteAttach(){
  const box=$("#quoteAttachInfo"); if(!box) return;
  box.innerHTML=pendingAttHTML(pendingQuoteFile,"clearQuoteFile");
  const btn=$("#clearQuoteFile"); if(btn) btn.onclick=()=>{ releasePendingFile(pendingQuoteFile); pendingQuoteFile=null; const f=$('#modalBody [data-key="attachment"]'); if(f) f.value=""; renderQuoteAttach(); };
}
function editQuote(id){
  const q=id?state.quotes.find(x=>x.id===id):null;
  pendingQuoteFile=q&&q.attachment?q.attachment:null;
  openFormModal({title:q?"编辑报价":"新增报价",fields:QUOTE_FIELDS,values:q||{date:dateStr().replace(/(\d{4})(\d{2})(\d{2})/,"$1-$2-$3"),status:"待报价"},onSubmit:async v=>{
    const mat=materialByModel(v.model,v.projectId);
    const amount=(Number(v.monthlyQty)||0)*(Number(v.price)||0);
    const attachment=await attachmentFromPending(pendingQuoteFile);
    const contactId=v.contactId||"";
    const contact=contactId?(state.people[contactId]?state.people[contactId].name:""):(q&&!q.contactId?(q.contact||""):"");
    const data={date:v.date,customer:q?(q.customer||""):"",projectId:v.projectId||"",productId:v.productId||(mat?mat.productId:""),brand:v.brand.trim(),model:v.model.trim(),usage:v.usage.trim(),contactId:contactId,contact:contact,monthlyQty:v.monthlyQty.trim(),price:v.price.trim(),amount:amount?amount.toFixed(2):"",status:v.status,note:v.note,attachment:attachment};
    if(q) Object.assign(q,data); else state.quotes.push(Object.assign({id:newId("q")},data));
    save(); render(); toast(q?"已保存报价":"已新增报价");
  },submitText:q?"保存":"新增"});
  setSelOpts($('#modalBody [data-key="projectId"]'),Object.values(state.projects).map(p=>({v:p.id,l:p.name})),q?q.projectId:"");
  const quoteProdSel=$('#modalBody [data-key="productId"]');
  const refreshQuoteProducts=()=>{ const pr=state.projects[$('#modalBody [data-key="projectId"]').value]; setSelOpts(quoteProdSel,(pr&&pr.products||[]).map(pd=>({v:pd.id,l:pd.name})),q?q.productId:""); };
  $('#modalBody [data-key="projectId"]').addEventListener("change",refreshQuoteProducts); refreshQuoteProducts();
  const contactSel=$('#modalBody [data-key="contactId"]');
  setSelOpts(contactSel,Object.values(state.people).map(p=>({v:p.id,l:p.name})),q?q.contactId||"":"");
  enablePersonSearch(contactSel);
  bindBizMaterial("quote",q);
  const info=document.createElement("div"); info.id="quoteAttachInfo"; $("#modalBody").appendChild(info); renderQuoteAttach();
  const fileInput=$('#modalBody [data-key="attachment"]');
  if(fileInput) fileInput.addEventListener("change",e=>{
    const f=e.target.files[0]; if(!f) return;
    releasePendingFile(pendingQuoteFile); pendingQuoteFile=makePendingFile(f); renderQuoteAttach();
  });
}
function renderQuotes(){
  const kw=$("#quoteSearch").value.trim().toLowerCase();
  let list=state.quotes.filter(q=>!kw||[q.brand,q.model,q.note,personName(q.contactId),q.contact,q.projectId&&state.projects[q.projectId]?state.projects[q.projectId].name:""].some(v=>String(v||"").toLowerCase().includes(kw)));
  list=bizFiltered("quote",list);
  $("#quoteCount").textContent="共 "+state.quotes.length+" 条"+(kw||Object.keys(bizUi.quote.filter).length||bizUi.quote.sort?"（筛出 "+list.length+"）":"");
  renderBizTable("quote",list,"#quoteList","quote");
}
let pendingSampleFile=null;
function renderSampleAttach(){
  const box=$("#sampleAttachInfo"); if(!box) return;
  box.innerHTML=pendingAttHTML(pendingSampleFile,"clearSampleFile");
  const btn=$("#clearSampleFile"); if(btn) btn.onclick=()=>{ releasePendingFile(pendingSampleFile); pendingSampleFile=null; const f=$('#modalBody [data-key="attachment"]'); if(f) f.value=""; renderSampleAttach(); };
}
function editSample(id){
  const s=id?state.samples.find(x=>x.id===id):null;
  pendingSampleFile=s&&s.attachment?s.attachment:null;
  openFormModal({title:s?"编辑送样":"新增送样",fields:SAMPLE_FIELDS,values:s||{date:dateStr().replace(/(\d{4})(\d{2})(\d{2})/,"$1-$2-$3"),status:"已申请"},onSubmit:async v=>{
    if(!v.personId){ toast("请先指定样品接收人",true); return false; }
    const mat=materialByModel(v.material.trim(),v.projectId);
    const attachment=await attachmentFromPending(pendingSampleFile);
    const data={date:v.date,customer:s?(s.customer||""):"",projectId:v.projectId||"",productId:v.productId||(mat?mat.productId:""),material:v.material.trim(),brand:mat?mat.brand:"",model:mat?mat.model:"",materialIdx:mat?mat.idx:null,usage:v.usage.trim(),qty:v.qty.trim(),personId:v.personId,status:v.status,note:v.note,attachment:attachment};
    if(s) Object.assign(s,data); else state.samples.push(Object.assign({id:newId("s")},data));
    save(); render(); toast(s?"已保存送样":"已新增送样");
  },submitText:s?"保存":"新增"});
  setSelOpts($('#modalBody [data-key="projectId"]'),Object.values(state.projects).map(p=>({v:p.id,l:p.name})),s?s.projectId:"");
  const sampleProdSel=$('#modalBody [data-key="productId"]');
  const refreshSampleProducts=()=>{ const pr=state.projects[$('#modalBody [data-key="projectId"]').value]; setSelOpts(sampleProdSel,(pr&&pr.products||[]).map(pd=>({v:pd.id,l:pd.name})),s?s.productId:""); };
  $('#modalBody [data-key="projectId"]').addEventListener("change",refreshSampleProducts); refreshSampleProducts();
  setSelOpts($('#modalBody [data-key="personId"]'),Object.values(state.people).map(p=>({v:p.id,l:p.name})),s?s.personId:"");
  enablePersonSearch($('#modalBody [data-key="personId"]'));
  const samplePersonSel=$('#modalBody [data-key="personId"]'),sampleSubmitBtn=$('#modalFoot [data-modal="ok"]');
  const syncSampleSubmit=()=>{ if(sampleSubmitBtn) sampleSubmitBtn.disabled=!samplePersonSel.value; };
  samplePersonSel.addEventListener("change",syncSampleSubmit); syncSampleSubmit();
  bindBizMaterial("sample",s);
  const info=document.createElement("div"); info.id="sampleAttachInfo"; $("#modalBody").appendChild(info); renderSampleAttach();
  const fileInput=$('#modalBody [data-key="attachment"]');
  if(fileInput) fileInput.addEventListener("change",e=>{
    const f=e.target.files[0]; if(!f) return;
    releasePendingFile(pendingSampleFile); pendingSampleFile=makePendingFile(f); renderSampleAttach();
  });
}
function renderSamples(){
  const kw=$("#sampleSearch").value.trim().toLowerCase(),st=$("#sampleStatus").value;
  let list=state.samples.slice();
  if(st) list=list.filter(s=>s.status===st);
  if(kw) list=list.filter(s=>[s.material,s.note,s.attachment&&s.attachment.name||"",personName(s.personId),s.projectId&&state.projects[s.projectId]?state.projects[s.projectId].name:""].some(v=>String(v||"").toLowerCase().includes(kw)));
  list=bizFiltered("sample",list);
  $("#sampleCount").textContent="共 "+state.samples.length+" 条"+(kw||st||Object.keys(bizUi.sample.filter).length||bizUi.sample.sort?"（筛出 "+list.length+"）":"");
  renderBizTable("sample",list,"#sampleList","sample");
}
/* ========== 报价 / 送样 详情抽屉（参考人员档案：只读详情 + 右下角「编辑详情」切换到编辑表单） ========== */
function bizDetailRows(kind,x){
  const prodName=(x.productId&&state.projects[x.projectId]&&state.projects[x.projectId].products||[]).find(pd=>pd.id===x.productId);
  const base=kind==="quote"?[
    ["报价日期",x.date||"—"],
    ["项目",x.projectId&&state.projects[x.projectId]?state.projects[x.projectId].name:"—"],
    ["产品",prodName?prodName.name:"—"],
    ["品牌",x.brand||"—"],
    ["型号",modelJumpLink(x.brand,x.model||""),true],
    ["单机用量",x.usage||"—"],
    ["对接人",x.contactId&&state.people[x.contactId]?state.people[x.contactId].name:(x.contact||"—")],
    ["月用量",x.monthlyQty||"—"],
    ["单价（元）",x.price||"—"],
    ["总价（元）",x.amount||"—"]
  ]:[
    ["送样日期",x.date||"—"],
    ["项目",x.projectId&&state.projects[x.projectId]?state.projects[x.projectId].name:"—"],
    ["产品",prodName?prodName.name:"—"],
    ["型号",modelJumpLink(x.brand,x.material||""),true],
    ["单机用量",x.usage||"—"],
    ["送样数量",x.qty||"—"],
    ["样品接收人",x.personId&&state.people[x.personId]?state.people[x.personId].name:"—"]
  ];
  base.push(["状态",'<span class="status '+bizStatusCls(x.status)+'">'+esc(x.status||"—")+"</span>",true]);
  base.push(["备注",x.note||"—"]);
  base.push(["附件",attCellHTML(x.attachment,x.brand,x.model||x.material),!!x.attachment]);
  return base;
}
function renderBizDrawer(){
  const kind=drawerState.biz,id=drawerState.id,edit=drawerState.edit;
  const item=kind==="quote"?(state.quotes||[]).find(x=>x.id===id):(state.samples||[]).find(x=>x.id===id);
  const label=kind==="quote"?"报价":"送样";
  $("#drawerTitle").textContent=(edit?"编辑":(kind==="quote"?"报价详情":"送样详情"));
  if(!item){ $("#drawerBody").innerHTML='<div class="empty">记录不存在或已被删除</div>'; $("#drawerFoot").innerHTML=""; return; }
  if(!edit){
    const rows=bizDetailRows(kind,item);
    let html=rows.map(r=>'<div class="field-view"><div class="k">'+esc(r[0])+'</div><div class="v">'+(r[2]?r[1]:esc(r[1]))+"</div></div>").join("");
    const fs=Array.isArray(item.follows)?item.follows:[];
    html+='<div class="rel-sec"><div class="rel-sec-title">跟进记录（'+fs.length+'）</div>';
    html+=fs.length?fs.map(f=>'<div class="rel-item"><span class="muted">'+esc(mfTime(f.t))+"</span> · "+esc(f.text)+"</div>").join(""):'<div class="muted">暂无跟进记录</div>';
    html+="</div>";
    $("#drawerBody").innerHTML=html;
    $("#drawerFoot").innerHTML='<button class="btn btn-primary" id="bizEditBtn">编辑详情</button>';
    $("#bizEditBtn").onclick=()=>{ drawerState.edit=true; renderDrawer(); };
    return;
  }
  /* 编辑模式：复用新增/编辑弹窗字段与保存逻辑 */
  const fields=kind==="quote"?QUOTE_FIELDS:SAMPLE_FIELDS;
  $("#drawerBody").innerHTML='<div class="form-grid" id="bizEditGrid">'+fields.map(f=>{
    const key=f[0],fLabel=f[1],type=f[2],full=type==="textarea"?" full":"";
    const val=item[key]==null?"":item[key];
    let ctrl;
    if(type.startsWith("select:")){ const opts=type.slice(7).split(","); if(opts.indexOf(String(val))<0) opts.unshift(""); ctrl='<select data-pkey="'+key+'">'+opts.map(o=>'<option value="'+esc(o)+'"'+(o===String(val)?" selected":"")+'>'+(o===""?"（无）":esc(o))+"</option>").join("")+"</select>"; }
    else if(type==="textarea") ctrl='<textarea data-pkey="'+key+'">'+esc(val)+"</textarea>";
    else if(type==="file") ctrl='<input type="file" data-pkey="'+key+'" data-no-value="1">';
    else ctrl='<input type="text"'+(type==="date"?' data-date-input="1" inputmode="numeric" maxlength="10"':'')+' data-pkey="'+key+'" value="'+esc(val)+'">';
    return '<div class="form-field'+full+'"><label>'+esc(fLabel)+"</label>"+ctrl+"</div>";
  }).join("")+"</div>"+'<div id="bizDrawerAttach"></div>';
  bindBizDrawerEditFields(kind,item);
  $("#drawerFoot").innerHTML='<button class="btn" id="bizCancelBtn">取消</button><button class="btn btn-primary" id="bizSaveBtn">保存</button>';
  $("#bizCancelBtn").onclick=()=>{ drawerState.edit=false; renderDrawer(); };
  $("#bizSaveBtn").onclick=async()=>{
    let badDate=null; $("#drawerBody").querySelectorAll("[data-date-input]").forEach(el=>{ if(!validateDateField(el)&&!badDate) badDate=el; });
    if(badDate){ badDate.focus(); return; }
    const v={}; $("#drawerBody").querySelectorAll("[data-pkey]").forEach(el=>{ if(!el.dataset.noValue) v[el.dataset.pkey]=el.value; });
    if(kind==="quote"){
      const mat=materialByModel(v.model,v.projectId),amount=(Number(v.monthlyQty)||0)*(Number(v.price)||0);
      const contactId=v.contactId||"",contact=contactId?(state.people[contactId]?state.people[contactId].name:""):(item.contact||"");
      const attachment=await attachmentFromPending(pendingQuoteFile);
      Object.assign(item,{date:v.date,projectId:v.projectId||"",productId:v.productId||(mat?mat.productId:""),brand:(v.brand||"").trim(),model:(v.model||"").trim(),usage:(v.usage||"").trim(),contactId:contactId,contact:contact,monthlyQty:(v.monthlyQty||"").trim(),price:(v.price||"").trim(),amount:amount?amount.toFixed(2):"",status:v.status,note:v.note,attachment:attachment});
    } else {
      if(!v.personId){ toast("请先指定样品接收人",true); return; }
      const mat=materialByModel(v.material,v.projectId),attachment=await attachmentFromPending(pendingSampleFile);
      Object.assign(item,{date:v.date,projectId:v.projectId||"",productId:v.productId||(mat?mat.productId:""),material:(v.material||"").trim(),brand:mat?mat.brand:"",model:mat?mat.model:"",materialIdx:mat?mat.idx:null,usage:(v.usage||"").trim(),qty:(v.qty||"").trim(),personId:v.personId,status:v.status,note:v.note,attachment:attachment});
    }
    save(); drawerState.edit=false; render(); renderDrawer(); toast("已保存"+label+"详情");
  };
}
function bindBizDrawerEditFields(kind,item){
  const root="#drawerBody";
  const ps=$(root+' [data-pkey="projectId"]');
  const prodSel=$(root+' [data-pkey="productId"]');
  if(ps) setSelOpts(ps,Object.values(state.projects).map(p=>({v:p.id,l:p.name})),item.projectId||"");
  const refreshProducts=()=>{ const pr=state.projects[ps.value]; setSelOpts(prodSel,(pr&&pr.products||[]).map(pd=>({v:pd.id,l:pd.name})),item.productId||""); };
  if(ps){ ps.addEventListener("change",refreshProducts); refreshProducts(); }
  if(kind==="quote"){
    const cs=$(root+' [data-pkey="contactId"]'); setSelOpts(cs,Object.values(state.people).map(p=>({v:p.id,l:p.name})),item.contactId||""); enablePersonSearch(cs);
  } else {
    const personSel=$(root+' [data-pkey="personId"]'); setSelOpts(personSel,Object.values(state.people).map(p=>({v:p.id,l:p.name})),item.personId||""); enablePersonSearch(personSel);
  }
  bindBizMaterialIn(kind,item,root);
  const pend=kind==="quote"?pendingQuoteFile:pendingSampleFile;
  const box=$("#bizDrawerAttach");
  const showAtt=()=>{ box.innerHTML=pendingAttHTML(pend,"bizDrawerClearAtt"); const cl=$("#bizDrawerClearAtt"); if(cl) cl.onclick=()=>{ if(kind==="quote"){ releasePendingFile(pendingQuoteFile); pendingQuoteFile=null; } else { releasePendingFile(pendingSampleFile); pendingSampleFile=null; } const f=$(root+' [data-pkey="attachment"]'); if(f) f.value=""; showAtt(); }; };
  showAtt();
  const fileInput=$(root+' [data-pkey="attachment"]');
  if(fileInput) fileInput.addEventListener("change",e=>{ const f=e.target.files[0]; if(!f) return; if(kind==="quote"){ releasePendingFile(pendingQuoteFile); pendingQuoteFile=makePendingFile(f); } else { releasePendingFile(pendingSampleFile); pendingSampleFile=makePendingFile(f); } showAtt(); });
}
/* 详情抽屉内的品牌/型号联动（与弹窗一致：选项目只更新候选，不自动填充） */
function bindBizMaterialIn(kind,item,root){
  const us=$(root+' [data-pkey="usage"]'),ps=$(root+' [data-pkey="projectId"]');
  if(!us||!ps) return;
  const entries=()=>projectMaterialEntries(ps.value);
  const uniq=arr=>Array.from(new Set(arr.filter(v=>v&&v!=="—")));
  if(kind==="quote"){
    const bs=$(root+' [data-pkey="brand"]'),mo=$(root+' [data-pkey="model"]'); if(!bs||!mo) return;
    const brandList=attachCombo(bs,"drawerQuoteBrandList",()=>uniq(entries().map(m=>m.brand)));
    const modelList=attachCombo(mo,"drawerQuoteModelList",()=>uniq(entries().map(m=>m.model)));
    ps.addEventListener("change",()=>{ refreshCombo(brandList); refreshCombo(modelList); });
    bs.addEventListener("change",()=>refreshCombo(modelList));
  } else {
    const ms=$(root+' [data-pkey="material"]'); if(!ms) return;
    const modelList=attachCombo(ms,"drawerSampleModelList",()=>uniq(entries().map(m=>m.model)));
    ps.addEventListener("change",()=>refreshCombo(modelList));
  }
}
$("#addQuoteBtn").addEventListener("click",()=>editQuote(null));
$("#addSampleBtn").addEventListener("click",()=>editSample(null));
$("#quoteSearch").addEventListener("input",renderQuotes);
$("#sampleSearch").addEventListener("input",renderSamples);
$("#sampleStatus").addEventListener("change",renderSamples);
function bindBizList(sel,editFn,key,label){
  $(sel).addEventListener("click",e=>{
    const pa=e.target.closest("[data-picker-anchor]");
    if(pa){ e.stopPropagation(); openPersonPicker(pa,pa.dataset.pickerAnchor); return; }
    const go=e.target.closest("[data-goto-project]");
    if(go){ focusProjectId=go.dataset.gotoProject; switchTab("project"); return; }
    const ed=e.target.closest("[data-edit-"+key+"]"); if(ed){ editFn(ed.dataset["edit"+key.charAt(0).toUpperCase()+key.slice(1)]); return; }
    const dl=e.target.closest("[data-del-"+key+"]");
    if(!dl){
      if(e.target.closest("button,a,input,[data-sample-status],.mat-follow-row")) return;
      const row=e.target.closest("tr[data-biz-row-id]");
      if(row) openBizDrawer(key,row.dataset.bizRowId);
      return;
    }
    const id=dl.dataset["del"+key.charAt(0).toUpperCase()+key.slice(1)];
    const item=(key==="quote"?state.quotes:state.samples).find(x=>x.id===id); if(!item) return;
    openChoice("删除记录",'确定删除「'+item.customer+"」的这条"+label+"记录？",[{label:"取消"},{label:"确认删除",cls:"btn-danger",onClick:()=>{
      if(key==="quote") state.quotes=state.quotes.filter(x=>x.id!==id); else state.samples=state.samples.filter(x=>x.id!==id);
      save(); render(); toast("已删除");
    }}]);
  });
}
bindBizList("#quoteList",editQuote,"quote","报价");
$("#quoteList").addEventListener("click",e=>{
  const b=e.target.closest("button"); if(!b) return;
  if(b.dataset.quoteFollow){ const id=b.dataset.quoteFollow; if(quoteFollowOpen.has(id)) quoteFollowOpen.delete(id); else quoteFollowOpen.add(id); render(); return; }
  if(b.dataset.addQuoteFollow){ addQuoteFollow(b.dataset.addQuoteFollow); return; }
  if(b.dataset.delQuoteFollow){ const raw=b.dataset.delQuoteFollow,at=raw.lastIndexOf("|"); delQuoteFollow(raw.slice(0,at),raw.slice(at+1)); }
});
$("#quoteList").addEventListener("keydown",e=>{
  if(e.key==="Enter"&&e.target&&e.target.dataset&&e.target.dataset.quoteFollowInput){ e.preventDefault(); addQuoteFollow(e.target.dataset.quoteFollowInput); }
});
bindBizList("#sampleList",editSample,"sample","送样");
$("#sampleList").addEventListener("click",e=>{
  const b=e.target.closest("button"); if(!b) return;
  if(b.dataset.sampleFollow){ const id=b.dataset.sampleFollow; if(sampleFollowOpen.has(id)) sampleFollowOpen.delete(id); else sampleFollowOpen.add(id); render(); return; }
  if(b.dataset.addSampleFollow){ addSampleFollow(b.dataset.addSampleFollow); return; }
  if(b.dataset.delSampleFollow){ const raw=b.dataset.delSampleFollow,at=raw.lastIndexOf("|"); delSampleFollow(raw.slice(0,at),raw.slice(at+1)); }
});
$("#sampleList").addEventListener("keydown",e=>{
  if(e.key==="Enter"&&e.target&&e.target.dataset&&e.target.dataset.sampleFollowInput){ e.preventDefault(); addSampleFollow(e.target.dataset.sampleFollowInput); }
});
$("#sampleList").addEventListener("dblclick",e=>{
  const st=e.target.closest("[data-sample-status]"); if(!st) return;
  e.preventDefault(); const s=state.samples.find(x=>x.id===st.dataset.sampleStatus); if(!s) return;
  openChoice("设置送样状态","请选择状态：",SAMPLE_STATUSES.map(v=>({label:v,onClick:()=>{ s.status=v; save(); render(); toast("已设为"+v); }})));
});

/* ==================== 5b. 跟进进度 / 其它待办 ==================== */
function setSelOpts(sel,opts,cur){
  if(!sel) return;
  sel.innerHTML='<option value="">（无）</option>'+opts.map(o=>'<option value="'+esc(o.v)+'"'+(o.v===cur?" selected":"")+'>'+esc(o.l)+"</option>").join("");
}
/* 人员下拉统一支持搜索：姓名 / 部门 / 职位 / 电话 / 邮箱 */
function enablePersonSearch(sel){
  if(!sel || sel.dataset.searchable) return;
  sel.dataset.searchable="1"; sel.classList.add("person-native-select");
  const all=()=>Object.values(state.people);
  const label=p=>p.name+(p.dept?" · "+p.dept:"")+(p.position?" / "+p.position:"");
  const detail=p=>[p.dept,p.position,p.phone].filter(Boolean).join(" · ");
  const wrap=document.createElement("div"); wrap.className="person-combo";
  const input=document.createElement("input"); input.type="text"; input.className="person-combo-input"; input.placeholder="搜索姓名 / 部门 / 电话…"; input.autocomplete="off";
  const list=document.createElement("div"); list.className="person-combo-list";
  wrap.appendChild(input); sel.parentNode.insertBefore(wrap,sel.nextSibling); document.body.appendChild(list);
  const cur=all().find(p=>p.id===sel.value);
  input.value=cur?label(cur):"";
  let shown=[],active=-1;
  function paint(){
    const kw=input.value.trim().toLowerCase();
    shown=all().filter(p=>!kw||[p.name,p.dept,p.position,p.phone,p.email].some(v=>String(v||"").toLowerCase().includes(kw)));
    if(active>=shown.length) active=-1;
    list.innerHTML=(shown.length?shown.map((p,i)=>'<div class="person-combo-item'+(i===active?" active":"")+'" data-pid="'+esc(p.id)+'"><span>'+esc(p.name)+"</span><small>"+esc(detail(p))+"</small></div>").join(""):'<div class="person-combo-empty">未找到匹配人员</div>')+'<div class="person-combo-item" data-pid=""><span>（无 / 清空选择）</span></div>';
  }
  function open(){
    const r=input.getBoundingClientRect();
    list.style.left=r.left+"px"; list.style.width=r.width+"px"; list.style.top=(r.bottom+3)+"px";
    list.style.maxHeight=Math.max(120,Math.min(248,window.innerHeight-r.bottom-12))+"px";
    list.style.display="block"; active=-1; paint();
  }
  function close(){ list.style.display="none"; }
  function pick(p){
    sel.value=p?p.id:""; input.value=p?label(p):""; close();
    sel.dispatchEvent(new Event("change",{bubbles:true}));
  }
  input.addEventListener("focus",open);
  input.addEventListener("input",open);
  input.addEventListener("blur",()=>{ setTimeout(()=>{ const p=all().find(x=>x.id===sel.value); input.value=p?label(p):""; },120); });
  input.addEventListener("keydown",e=>{
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      if(list.style.display!=="block"){ open(); return; }
      active=e.key==="ArrowDown"?Math.min(active+1,shown.length-1):Math.max(active-1,0); paint();
      const el=list.querySelector(".person-combo-item.active"); if(el&&el.scrollIntoView) el.scrollIntoView({block:"nearest"});
    } else if(e.key==="Enter"){
      e.preventDefault(); if(list.style.display==="block"&&active>=0&&shown[active]) pick(shown[active]);
    } else if(e.key==="Escape"){ close(); }
  });
  list.addEventListener("mousedown",e=>{
    const it=e.target.closest("[data-pid]"); if(!it) return;
    e.preventDefault(); const id=it.dataset.pid; pick(id?all().find(p=>p.id===id)||null:null);
  });
}
/* 可自由输入的负责人文本框：输入即筛选档案人员候选，点击候选填入姓名；也允许输入档案外的任意姓名 */
function enablePersonNameCombo(input){
  if(!input || input.dataset.nameCombo) return;
  input.dataset.nameCombo="1";
  input.classList.add("person-name-input");
  input.placeholder="直接输入姓名，或从名单选择…";
  const list=document.createElement("div"); list.className="person-combo-list"; document.body.appendChild(list);
  const all=()=>Object.values(state.people);
  const detail=p=>[p.dept,p.position,p.phone].filter(Boolean).join(" · ");
  let shown=[],active=-1;
  function paint(){
    const kw=input.value.trim().toLowerCase();
    shown=all().filter(p=>!kw||[p.name,p.dept,p.position,p.phone,p.email].some(v=>String(v||"").toLowerCase().includes(kw)));
    if(active>=shown.length) active=-1;
    list.innerHTML=(shown.length?shown.map((p,i)=>'<div class="person-combo-item'+(i===active?" active":"")+'" data-pname="'+esc(p.name)+'"><span>'+esc(p.name)+"</span><small>"+esc(detail(p))+"</small></div>").join(""):'<div class="person-combo-empty">无匹配人员，可直接输入姓名</div>');
  }
  function open(){
    const r=input.getBoundingClientRect();
    list.style.left=r.left+"px"; list.style.width=Math.max(r.width,220)+"px"; list.style.top=(r.bottom+3)+"px";
    list.style.maxHeight=Math.max(120,Math.min(248,window.innerHeight-r.bottom-12))+"px";
    list.style.display="block"; active=-1; paint();
  }
  function close(){ list.style.display="none"; }
  function pick(name){ input.value=name; close(); }
  input.addEventListener("focus",open);
  input.addEventListener("input",()=>{ active=-1; open(); });
  input.addEventListener("keydown",e=>{
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      if(list.style.display!=="block"){ open(); return; }
      active=e.key==="ArrowDown"?Math.min(active+1,shown.length-1):Math.max(active-1,0); paint();
      const el=list.querySelector(".person-combo-item.active"); if(el&&el.scrollIntoView) el.scrollIntoView({block:"nearest"});
    } else if(e.key==="Enter"){
      if(list.style.display==="block"&&active>=0&&shown[active]){ e.preventDefault(); pick(shown[active].name); }
      else close();
    } else if(e.key==="Escape"){ close(); }
  });
  list.addEventListener("mousedown",e=>{
    const it=e.target.closest("[data-pname]"); if(!it) return;
    e.preventDefault(); pick(it.dataset.pname);
  });
}
function hidePersonLists(){ document.querySelectorAll(".person-combo-list").forEach(l=>{ l.style.display="none"; }); }
function clearPersonLists(){ document.querySelectorAll(".person-combo-list").forEach(l=>l.remove()); }
document.addEventListener("mousedown",e=>{
  if(e.target.closest(".person-combo")||e.target.closest(".person-combo-list")||e.target.closest(".person-name-input")) return;
  hidePersonLists();
});
document.addEventListener("scroll",e=>{
  if(e.target&&e.target.classList&&e.target.classList.contains("person-combo-list")) return;
  hidePersonLists();
},true);
window.addEventListener("resize",hidePersonLists);
function statusCls(s){ return s==="进行中"?"status-doing":s==="已完成"?"status-done":s==="评估中"?"status-eval":s==="已搁置"?"status-hold":"status-wait"; }
function prioCls(p){ return p==="高"?"prio-high":p==="低"?"prio-low":"prio-mid"; }
function projectLinks(f){ return (f.projectIds||[]).map(id=>state.projects[id]?state.projects[id].name:"").filter(Boolean).join("、")||"—"; }
function renderFollowup(){
  const kw=$("#followupSearch").value.trim().toLowerCase(),st=$("#followupStatus").value;
  let list=state.followups.slice();
  if(st) list=list.filter(f=>f.status===st);
  if(kw) list=list.filter(f=>(f.title+" "+(f.note||"")+" "+personName(f.personId)+" "+projectLinks(f)).toLowerCase().includes(kw));
  list=bizFiltered("followup",list);
  $("#followupCount").textContent=list.length+" 条";
  renderBizTable("followup",list,"#followupList","followup");
}
const FU_LABELS={title:"事项",person:"责任人",status:"状态",projects:"关联项目",progress:"进度",planDate:"计划日期",dueDate:"截止日期",note:"备注"};
function openProjectMultiPicker(f){
  $("#modalTitle").textContent="关联项目（可多选）";
  const list=Object.values(state.projects);
  $("#modalBody").innerHTML=list.length?'<div style="display:flex;flex-direction:column;gap:8px">'+list.map(p=>'<label style="display:flex;gap:8px;align-items:center;padding:7px;border:1px solid var(--border);border-radius:7px"><input type="checkbox" data-proj="'+esc(p.id)+'"'+((f.projectIds||[]).indexOf(p.id)>=0?" checked":"")+"> "+esc(p.name)+"</label>").join("")+"</div>":'<div class="modal-msg">还没有项目，请先到「项目信息」新建。</div>';
  $("#modalFoot").innerHTML='<button class="btn" data-modal="cancel">取消</button><button class="btn btn-primary" id="saveProjLinks">保存</button>';
  modalSubmit=null; $("#modalWrap").classList.add("show");
  $("#saveProjLinks").onclick=()=>{
    f.projectIds=[...$("#modalBody").querySelectorAll("[data-proj]:checked")].map(el=>el.dataset.proj);
    save(); closeModal(); render(); toast("已更新关联项目");
  };
}
function editFollowupField(id,field){
  const f=state.followups.find(x=>x.id===id); if(!f) return;
  if(field==="projects"){ openProjectMultiPicker(f); return; }
  if(field==="status"){
    openChoice("设置状态","事项「"+trunc(f.title,16)+"」请选择新状态：",
      ["未开始","评估中","进行中","已完成"].map(s=>({label:s,onClick:()=>{ f.status=s; save(); render(); toast("已设为"+s); }})));
    return;
  }
  if(field==="person"){
    openFormModal({title:"设置责任人",fields:[["personId","选择人员","select:"]],values:{personId:f.personId},onSubmit:v=>{ f.personId=v.personId; save(); render(); toast("已更新责任人"); }});
    setSelOpts($('#modalBody [data-key="personId"]'),Object.values(state.people).map(p=>({v:p.id,l:p.name})),f.personId);
    enablePersonSearch($('#modalBody [data-key="personId"]'));
    return;
  }
  const type=field==="note"?"textarea":(field==="planDate"||field==="dueDate")?"date":"text";
  openFormModal({title:"编辑"+FU_LABELS[field],fields:[[field,FU_LABELS[field],type]],values:{[field]:f[field]},onSubmit:v=>{
    const val=field==="progress"?Math.max(0,Math.min(100,Number(v[field])||0)):String(v[field]).trim();
    if(field!=="note"&&!val){ toast("内容不能为空",true); return false; }
    f[field]=val; save(); render(); toast("已保存");
  }});
}
function editFollowup(id){
  const f=id?state.followups.find(x=>x.id===id):null;
  openFormModal({title:f?"编辑跟进":"新增跟进",
    fields:[["title","事项名称","text"],["status","状态","select:未开始,评估中,进行中,已完成,已搁置"],["progress","进度（0-100）","text"],["planDate","计划日期","date"],["dueDate","截止日期","date"],["note","备注","textarea"]],
    values:f||{status:"未开始",progress:0},onSubmit:v=>{
      if(!v.title.trim()){ toast("事项名称不能为空",true); return false; }
      const data={title:v.title.trim(),status:v.status,progress:Math.max(0,Math.min(100,Number(v.progress)||0)),
        planDate:v.planDate,dueDate:v.dueDate,note:v.note,
        projectIds:$("#fProject")?[$("#fProject").value].filter(Boolean):[],personId:$("#fPerson")?$("#fPerson").value:""};
      if(f) Object.assign(f,data); else state.followups.push(Object.assign({id:newId("f")},data));
      save(); render(); toast(f?"已保存":"已新增跟进");
    },submitText:f?"保存":"新增"});
  const extra=document.createElement("div"); extra.className="form-grid"; extra.style.marginTop="12px"; extra.style.borderTop="1px solid #E6E6E6"; extra.style.paddingTop="12px";
  extra.innerHTML='<div class="form-field"><label>关联项目</label><select id="fProject"></select></div><div class="form-field"><label>负责人</label><select id="fPerson"></select></div>';
  $("#modalBody").appendChild(extra);
  setSelOpts($("#fProject"),Object.values(state.projects).map(p=>({v:p.id,l:p.name})),f&&f.projectIds&&f.projectIds.length?f.projectIds[0]:"");
  setSelOpts($("#fPerson"),Object.values(state.people).map(p=>({v:p.id,l:p.name})),f?f.personId:"");
  enablePersonSearch($("#fPerson"));
}
$("#addFollowupBtn").addEventListener("click",()=>editFollowup(null));
$("#followupSearch").addEventListener("input",renderFollowup);
$("#followupStatus").addEventListener("change",renderFollowup);
$("#followupList").addEventListener("click",e=>{
  const pa=e.target.closest("[data-picker-anchor]");
  if(pa){ e.stopPropagation(); openPersonPicker(pa,pa.dataset.pickerAnchor); return; }
  const b=e.target.closest("button"); if(!b) return;
  if(b.dataset.editFollowup) editFollowup(b.dataset.editFollowup);
  else if(b.dataset.delFollowup){
    const f=state.followups.find(x=>x.id===b.dataset.delFollowup); if(!f) return;
    openChoice("删除跟进",'确定删除「'+f.title+"」？",[{label:"取消"},{label:"确认删除",cls:"btn-danger",onClick:()=>{ state.followups=state.followups.filter(x=>x.id!==f.id); save(); render(); toast("已删除"); }}]);
  }
});
let progressDrag=null,progressDragged=false;
function setProgressVisual(el,val){ const bar=el.querySelector("i"),pct=el.parentElement.querySelector(".progress-pct"); if(bar) bar.style.width=val+"%"; if(pct) pct.textContent=val+"%"; }
document.addEventListener("mousedown",e=>{
  const el=e.target.closest("[data-progress-id]"); if(!el) return;
  const f=state.followups.find(x=>x.id===el.dataset.progressId); if(!f) return;
  e.preventDefault(); e.stopPropagation();
  progressDrag={id:f.id,x:e.clientX,start:Math.max(0,Math.min(100,Number(f.progress)||0)),width:el.getBoundingClientRect().width||110,el:el,val:Math.max(0,Math.min(100,Number(f.progress)||0)),moved:false};
  el.classList.add("dragging");
});
window.addEventListener("mousemove",e=>{
  if(!progressDrag) return;
  const steps=Math.round((e.clientX-progressDrag.x)/progressDrag.width*100/10);
  const val=Math.max(0,Math.min(100,progressDrag.start+steps*10));
  if(val!==progressDrag.val){ progressDrag.val=val; progressDrag.moved=true; setProgressVisual(progressDrag.el,val); }
});
window.addEventListener("mouseup",()=>{
  if(!progressDrag) return;
  progressDrag.el.classList.remove("dragging");
  if(progressDrag.moved){
    const f=state.followups.find(x=>x.id===progressDrag.id);
    if(f){ f.progress=progressDrag.val; save(); render(); toast("进度已设为 "+f.progress+"%"); }
    progressDragged=true; setTimeout(()=>{ progressDragged=false; },320);
  }
  progressDrag=null;
});
$("#followupList").addEventListener("dblclick",e=>{
  if(progressDragged) return;
  const cell=e.target.closest("[data-edit-field]"),row=e.target.closest("[data-followup-row]");
  if(!cell||!row) return;
  e.preventDefault(); editFollowupField(row.dataset.followupRow,cell.dataset.editField);
});
function renderTodo(){
  const filter=$("#todoFilter").value;
  let list=state.todos.slice();
  if(filter==="open") list=list.filter(t=>!t.done); else if(filter==="done") list=list.filter(t=>t.done);
  list=bizFiltered("todo",list);
  const ui=bizUi.todo,hasF=Object.keys(ui.filter).length>0||!!ui.sort;
  $("#todoCount").textContent=list.length+" 条"+(hasF?"（筛出 "+state.todos.length+" 条中）":"");
  const wrap=$("#todoList");
  if(!list.length){ wrap.innerHTML='<div class="empty">'+(state.todos.length?"没有符合条件的待办":"没有符合条件的待办，点击「新增待办」开始")+"</div>"; return; }
  const order=bizOrder("todo"),by={}; BIZ_COLS.todo.forEach(c=>{ by[c.k]=c; });
  const heads=order.map(k=>{
    const c=by[k],filtered=ui.filter[k]&&ui.filter[k].size,mark=ui.sort.replace("-","")===k?(ui.sort.charAt(0)==="-"?" ↓":" ↑"):"";
    return '<th class="col-filter-th'+(filtered?" filtered":"")+'" data-kind="todo" data-col="'+k+'" title="单击筛选 · 按住表头左右拖动查看">'+esc(c.label)+'<button class="col-filter" title="筛选">▾</button><span class="sort-mark">'+mark+'</span></th>';
  }).join("")+'<th style="width:78px">操作</th>';
  const cell=(k,t)=>{
    if(k==="done") return '<input type="checkbox" data-toggle-todo="'+esc(t.id)+'"'+(t.done?" checked":"")+' title="标记完成">';
    if(k==="title") return '<span class="todo-title editable-cell" data-edit-field="title"><b>'+esc(t.title)+"</b></span>";
    if(k==="priority") return '<span class="prio '+prioCls(t.priority)+'">'+esc(t.priority)+"</span>";
    if(k==="person") return personChip(t.personId,"biz~todo|"+t.id+"|personId");
    if(k==="status") return '<span class="editable-cell" data-edit-field="status"><span class="status '+statusCls(t.status)+'">'+esc(t.status)+"</span></span>";
    if(k==="note") return '<span class="todo-note editable-cell" data-edit-field="note">'+esc(trunc(t.note||"—",26))+"</span>";
    return esc(t.dueDate||"—");
  };
  const tableHtml=rows=>'<table><thead><tr>'+heads+"</tr></thead><tbody>"+
    rows.map(t=>'<tr class="'+(t.done?"todo-done":"")+'" data-todo-row="'+esc(t.id)+'">'+order.map(k=>"<td>"+cell(k,t)+"</td>").join("")+
      '<td><button class="btn-icon" data-edit-todo="'+esc(t.id)+'" title="编辑">✎</button><button class="btn-icon" data-del-todo="'+esc(t.id)+'" title="删除">🗑</button></td></tr>').join("")+"</tbody></table>";
  if(filter==="all"){
    const open=list.filter(t=>!t.done),done=list.filter(t=>t.done);
    const section=(label,rows)=>'<div class="todo-section"><div class="todo-section-title">'+label+'（'+rows.length+'）</div>'+(rows.length?tableHtml(rows):'<div class="todo-section-empty">暂无'+label+'待办</div>')+"</div>";
    wrap.innerHTML=section("未完成",open)+section("已完成",done);
  } else wrap.innerHTML=tableHtml(list);
}
function editTodoField(id,field){
  const t=state.todos.find(x=>x.id===id); if(!t) return;
  if(field==="status"){
    openChoice("设置完成状态","待办「"+trunc(t.title,16)+"」请选择状态：",
      [{label:"未完成",onClick:()=>{t.status="未完成";t.done=false;save();render();toast("已设为未完成");}},
       {label:"进行中",onClick:()=>{t.status="进行中";t.done=false;save();render();toast("已设为进行中");}},
       {label:"已完成",onClick:()=>{t.status="已完成";t.done=true;save();render();toast("已设为已完成");}}]);
    return;
  }
  openFormModal({title:field==="note"?"编辑备注":"编辑事项",fields:[[field,field==="note"?"备注":"待办事项",field==="note"?"textarea":"text"]],values:{[field]:t[field]},onSubmit:v=>{
    const val=String(v[field]).trim(); if(!val){ toast("内容不能为空",true); return false; }
    t[field]=val; save(); render(); toast("已保存");
  }});
}
function editTodo(id){
  const t=id?state.todos.find(x=>x.id===id):null;
  openFormModal({title:t?"编辑待办":"新增待办",
    fields:[["title","待办事项","text"],["priority","优先级","select:高,中,低"],["personId","对接人","select:"],["status","完成状态","select:未完成,进行中,已完成"],["dueDate","截止日期","date"],["note","备注","textarea"]],
    values:t||{priority:"中",status:"未完成"},onSubmit:v=>{
      if(!v.title.trim()){ toast("待办事项不能为空",true); return false; }
      const data={title:v.title.trim(),priority:v.priority,personId:v.personId,status:v.status,done:v.status==="已完成",dueDate:v.dueDate,note:v.note};
      if(t) Object.assign(t,data); else state.todos.push(Object.assign({id:newId("t")},data));
      save(); render(); toast(t?"已保存":"已新增待办");
    },submitText:t?"保存":"新增"});
  setSelOpts($('#modalBody [data-key="personId"]'),Object.values(state.people).map(p=>({v:p.id,l:p.name})),t?t.personId:"");
  enablePersonSearch($('#modalBody [data-key="personId"]'));
}
$("#addTodoBtn").addEventListener("click",()=>editTodo(null));
$("#todoFilter").addEventListener("change",renderTodo);
$("#todoList").addEventListener("click",e=>{
  const pa=e.target.closest("[data-picker-anchor]");
  if(pa){ e.stopPropagation(); openPersonPicker(pa,pa.dataset.pickerAnchor); return; }
  if(e.target.closest("[data-toggle-todo]")) return;
  const b=e.target.closest("button"); if(!b) return;
  if(b.dataset.editTodo) editTodo(b.dataset.editTodo);
  else if(b.dataset.delTodo){
    const t=state.todos.find(x=>x.id===b.dataset.delTodo); if(!t) return;
    openChoice("删除待办",'确定删除「'+t.title+"」？",[{label:"取消"},{label:"确认删除",cls:"btn-danger",onClick:()=>{ state.todos=state.todos.filter(x=>x.id!==t.id); save(); render(); toast("已删除"); }}]);
  }
});
$("#todoList").addEventListener("dblclick",e=>{
  const cell=e.target.closest("[data-edit-field]"),row=e.target.closest("[data-todo-row]");
  if(!cell||!row) return;
  e.preventDefault(); editTodoField(row.dataset.todoRow,cell.dataset.editField);
});
$("#todoList").addEventListener("change",e=>{
  const cb=e.target.closest("[data-toggle-todo]"); if(!cb) return;
  const t=state.todos.find(x=>x.id===cb.dataset.toggleTodo); if(!t) return;
  t.done=cb.checked; t.status=cb.checked?"已完成":"未完成"; save(); render(); toast(t.done?"已标记完成":"已恢复未完成");
});

/* ==================== 6. 导出 / 导入 ==================== */
$("#exportBtn").addEventListener("click",e=>{ e.stopPropagation(); $("#exportMenu").classList.toggle("show"); });
/* 自定义保存位置：优先用文件选择器 API；不可用时走系统下载另存为窗口 */
function wantSaveAs(){ return $("#saveAsChk") ? $("#saveAsChk").checked : true; }
async function pickSaveTarget(filename){
  if(typeof window.showSaveFilePicker!=="function") return {unsupported:true};
  try{ return {handle:await window.showSaveFilePicker({suggestedName:filename})}; }
  catch(err){ return {cancelled:err&&err.name==="AbortError"}; }
}
async function writeToHandle(handle,blob,filename){
  if(!handle){ downloadBlob(blob,filename); return; }
  try{
    const ws=await handle.createWritable(); await ws.write(blob); await ws.close();
    toast("已保存到所选位置");
  }catch(err){ toast("保存失败，已改为下载",true); downloadBlob(blob,filename); }
}
$("#exportMenu").addEventListener("click",async e=>{
  const b=e.target.closest("[data-export]"); if(!b) return;
  const label=b.closest(".saveas-item"); // 点击复选框/文字不应触发导出
  if(label) return;
  $("#exportMenu").classList.remove("show");
  const act=b.dataset.export;
  let handle=null;
  if(wantSaveAs()&&["png","xlsx","json","jsonall"].indexOf(act)>=0){
    const name=act==="png"?"组织架构_"+dateStr()+".png":act==="xlsx"?"客户管理数据_"+dateStr()+".xlsx":act==="jsonall"?"全部套账打包_"+dateStr()+".json":"套账备份_"+bookName(booksMeta.currentId)+"_"+dateStr()+".json";
    const picked=await pickSaveTarget(name);
    if(picked.cancelled) return;
    if(picked.unsupported) toast("已弹出系统另存为窗口，请选择保存位置");
    else handle=picked.handle;
  }
  if(act==="png") exportPNG(handle);
  else if(act==="xlsx") exportXLSX(handle);
  else if(act==="json") await exportJSON(handle);
  else if(act==="jsonall") await exportAllBooks(handle);
  else if(act==="import") $("#importFile").click();
  else if(act==="importall") $("#importAllFile").click();
  else if(act==="clear") clearAll();
});
/* 把一份账数据连同其附件打成可保存对象 */
async function packStateWithAttachments(src){
  const out=JSON.parse(JSON.stringify(src)), map={}, jobs=[];
  eachAttachment(out,(o,k)=>{
    const a=o[k]; if(!a) return;
    if(a.id) jobs.push(idbGet(a.id).then(async blob=>{
      if(blob) map[a.id]={name:a.name||"附件",mime:a.mime||blob.type,size:a.size||blob.size,data:await blobToDataURL(blob)};
    }).catch(()=>{}));
    else if(a.data) map["legacy_"+Math.random().toString(36).slice(2)]={name:a.name||"附件",data:a.data};
  });
  await Promise.all(jobs);
  out._attachments=map;
  return out;
}
async function exportJSON(handle){
  state.meta.lastBackupAt=new Date().toISOString(); save();
  const out=await packStateWithAttachments(state);
  const name="套账备份_"+bookName(booksMeta.currentId)+"_"+dateStr()+".json";
  const blob=new Blob([JSON.stringify(out,null,2)],{type:"application/json;charset=utf-8"});
  if(handle) writeToHandle(handle,blob,name);
  else { downloadBlob(blob,name); toast("当前套账备份已下载（含附件）"); }
}
/* 全部套账打包：每账独立数据 + 附件映射 */
async function exportAllBooks(handle){
  save();
  await flushPersist();
  const books=[];
  for(const b of booksMeta.list){
    const d=booksCache.get(b.id);
    if(!d||!validState(d)) continue;
    const packed=await packStateWithAttachments(d);
    books.push({id:b.id,name:b.name,createdAt:b.createdAt,updatedAt:b.updatedAt,data:packed});
  }
  const dump={_booksDump:true,version:1,exportedAt:new Date().toISOString(),currentId:booksMeta.currentId,books:books};
  const name="全部套账打包_"+dateStr()+".json";
  const blob=new Blob([JSON.stringify(dump,null,2)],{type:"application/json;charset=utf-8"});
  if(handle) writeToHandle(handle,blob,name);
  else { downloadBlob(blob,name); toast("已打包 "+books.length+" 套账（含附件）"); }
}
$("#importFile").addEventListener("change",e=>{
  const f=e.target.files[0]; if(!f) return;
  const rd=new FileReader();
  rd.onload=()=>{
    let d; try{ d=JSON.parse(rd.result); }catch(err){ toast("文件不是有效的 JSON",true); return; }
    if(!validState(d)){ toast("数据结构不符合要求，未导入",true); return; }
    openChoice("恢复数据","将用备份文件覆盖当前全部数据，确定继续？建议先导出当前数据备份。",[
      {label:"取消"},{label:"确认覆盖",cls:"btn-primary",onClick:async ()=>{
        try{
          /* 先补齐残缺结构再规范化，兼容只有部分模块的旧备份 */
          const raw=JSON.parse(JSON.stringify(d));
          raw.meta=raw.meta||{};
          raw.org=raw.org||{};
          raw.org.nodes=raw.org.nodes||{};
          if(typeof raw.org.rootId!=="string") raw.org.rootId=Object.keys(raw.org.nodes)[0]||"";
          raw.people=raw.people||{}; raw.projects=raw.projects||{};
          raw.quotes=Array.isArray(raw.quotes)?raw.quotes:[];
          raw.samples=Array.isArray(raw.samples)?raw.samples:[];
          raw.followups=Array.isArray(raw.followups)?raw.followups:[];
          raw.todos=Array.isArray(raw.todos)?raw.todos:[];
          state=normalize(raw);
          const map=d._attachments||{};
          let attFail=0;
          await Promise.all(Object.keys(map).map(id=>{
            const a=map[id]||{};
            try{ const blob=dataURLToBlob(a.data);
              return idbPut({id:id,name:a.name||"附件",mime:a.mime||blob.type||"application/octet-stream",size:a.size||blob.size,blob:blob}).catch(()=>{ attFail++; });
            }catch(_){ attFail++; return Promise.resolve(); }
          }));
          delete state._attachments;
          save(); closeDrawer(); render(); migrateLegacyAttachments();
          toast("数据已恢复"+(attFail?("（"+attFail+" 个附件未能保存）"):""),attFail>0);
        }catch(err){ toast("恢复失败："+((err&&err.message)||err),true,6000); throw err; }
      }}
    ]);
  };
  rd.readAsText(f); e.target.value="";
});
/* ===== 存储容量工具：localStorage 约 5MB（按字符计），留 2% 余量 ===== */
const LS_LIMIT_CHARS=4900000;
function lsUsageChars(){
  let n=0;
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    const v=localStorage.getItem(k)||"";
    n+=k.length+v.length;
  }
  return n;
}
function fmtSize(chars){
  const b=Math.max(0,chars)*2;
  if(b>=1048576) return (b/1048576).toFixed(2)+" MB";
  if(b>=1024) return (b/1024).toFixed(0)+" KB";
  return b+" B";
}
function fmtBytes(b){
  b=Math.max(0,b||0);
  if(b>=1073741824) return (b/1073741824).toFixed(2)+" GB";
  if(b>=1048576) return (b/1048576).toFixed(1)+" MB";
  if(b>=1024) return (b/1024).toFixed(0)+" KB";
  return Math.round(b)+" B";
}
/* 从套账打包恢复：覆盖全部套账 */
$("#importAllFile").addEventListener("change",e=>{
  const f=e.target.files[0]; if(!f) return;
  const rd=new FileReader();
  rd.onload=async()=>{
    let d; try{ d=JSON.parse(rd.result); }catch(err){ toast("文件不是有效的 JSON",true); return; }
    if(!d._booksDump||!Array.isArray(d.books)||!d.books.length){ toast("不是有效的套账打包文件",true); return; }
    const bad=d.books.find(x=>!x.data||!validState(x.data));
    if(bad){ toast("打包文件中有损坏的套账数据，未导入",true); return; }
    /* ---- 解析全部套账（去掉附件，附件单独进附件库） ---- */
    let parsed=[];
    try{
      parsed=d.books.map(item=>{
        const clone=JSON.parse(JSON.stringify(item.data));
        delete clone._attachments;
        const data=normalize(clone);
        return {src:item,id:item.id||newBookId(),json:JSON.stringify(data),data:data};
      });
    }catch(err){ toast("套账数据解析失败，未导入",true); return; }

    /* ---- 容量预检：IndexedDB 走浏览器统一配额（远大于 localStorage） ---- */
    const needBytes=parsed.reduce((a,p)=>a+p.json.length*2,0);
    let est=null; try{ est=await navigator.storage.estimate(); }catch(e2){}
    if(est&&est.quota&&(est.quota-est.usage)<needBytes*1.3){
      const over=parsed.slice().sort((a,b)=>b.json.length-a.json.length)[0];
      toast("空间不足，未执行恢复：需要 "+fmtBytes(needBytes)+"，当前可用约 "+fmtBytes(est.quota-est.usage)
        +"。其中最大一套「"+(over.src.name||"未命名")+"」占 "+fmtBytes(over.json.length*2)
        +"」。原有数据未被改动。",true,7000);
      return;
    }

    openChoice("恢复全部套账","将用打包文件中的 "+d.books.length+" 套账覆盖浏览器现有全部套账（含各单位数据），不可撤销。确定继续？",[
      {label:"取消"},{label:"确认恢复",cls:"btn-primary",onClick:async()=>{
        /* 现场备份：旧账对象 + 索引，任何一步失败都能完整回滚 */
        let oldMeta=null; const backup=new Map(); const written=[];
        let attFail=0, attTotal=0;
        try{
          save();
          await flushPersist();
          oldMeta=JSON.stringify(booksMeta);
          booksMeta.list.forEach(b=>{ if(booksCache.has(b.id)) backup.set(b.id,booksCache.get(b.id)); });

          /* 附件写附件库，失败只计数不影响主体 */
          const jobs=[];
          d.books.forEach(item=>{
            const map=(item.data&&item.data._attachments)||{};
            Object.keys(map).forEach(aid=>{
              attTotal++;
              const a=map[aid]||{};
              let blob;
              try{ blob=dataURLToBlob(a.data); }catch(e3){ attFail++; return; }
              jobs.push(idbPut({id:aid,name:a.name||"附件",mime:a.mime||blob.type||"application/octet-stream",size:a.size||blob.size,blob:blob}).catch(()=>{ attFail++; }));
            });
          });
          await Promise.all(jobs);

          /* 事务式写入：逐套写库，任一失败整体回滚 */
          const list=[];
          for(const p of parsed){
            await bookPut(p.id,p.data);
            booksCache.set(p.id,p.data);
            written.push(p.id);
            list.push({id:p.id,name:p.src.name||"未命名套账",createdAt:p.src.createdAt||new Date().toISOString(),updatedAt:p.src.updatedAt||new Date().toISOString()});
          }
          /* 清掉不在本次打包里的旧套账 */
          for(const oid of [...backup.keys()]){
            if(parsed.some(p=>p.id===oid)) continue;
            booksCache.delete(oid);
            try{ await bookDel(oid); }catch(e4){}
          }
          booksMeta={list:list,currentId:list.some(b=>b.id===d.currentId)?d.currentId:list[0].id};
          saveBooksMeta();
          state=load(); layoutData=null; closeDrawer(); closeModal(); renderBookSelect(); render();
          if(currentTab==="org") setTimeout(fitGraph,0);
          toast("已恢复 "+list.length+" 套账"+(attTotal?("，附件 "+attTotal+" 个"+(attFail?("（"+attFail+" 个未能保存）"):"")):""),attFail>0);
        }catch(err){
          /* 回滚：清掉新写入的，还原旧账与索引 */
          for(const id of written){ booksCache.delete(id); try{ await bookDel(id); }catch(e5){} }
          for(const [id,v] of backup){ booksCache.set(id,v); try{ await bookPut(id,v); }catch(e6){} }
          try{ if(oldMeta) booksMeta=JSON.parse(oldMeta); }catch(e7){}
          saveBooksMeta();
          state=load(); layoutData=null; renderBookSelect(); render();
          toast("恢复失败，已回滚到恢复前状态："+(err&&err.message||err),true,7000);
        }
      }}
    ]);
  };
  rd.readAsText(f); e.target.value="";
});

/* ==================== 6.5 联系人 Excel 导入 ==================== */
const PERSON_TPL_SHEET="联系人";
const PERSON_FIELD_ALIAS={
  "姓名":"name","名字":"name","name":"name",
  "重要性":"keynote","关键":"keynote","keynote":"keynote",
  "状态":"status","在职状态":"status","status":"status",
  "性别":"gender","gender":"gender",
  "部门":"dept","所属部门":"dept","dept":"dept",
  "职位":"position","岗位":"position","position":"position",
  "籍贯":"hometown","hometown":"hometown",
  "履历":"resume","简历":"resume","resume":"resume",
  "电话":"phone","手机":"phone","手机号":"phone","手机号码":"phone","联系电话":"phone","phone":"phone",
  "邮箱":"email","电子邮箱":"email","邮箱地址":"email","e-mail":"email","email":"email",
  "现住址":"address","住址":"address","地址":"address","address":"address",
  "生日":"birthday","出生日期":"birthday","birthday":"birthday",
  "兴趣爱好":"hobbies","爱好":"hobbies","hobbies":"hobbies",
  "配偶":"spouse","spouse":"spouse",
  "小孩情况":"kids","子女":"kids","kids":"kids",
  "父母情况":"parents","parents":"parents",
  "其它备注":"other","其他备注":"other","备注":"other","other":"other"
};
function normHeader(h){ return String(h==null?"":h).trim().replace(/[\s\u3000:：*]/g,"").replace(/[（(][^）)]*[）)]/g,"").toLowerCase(); }
function dateText(v){
  if(v instanceof Date && !isNaN(v.getTime())) return v.getFullYear()+"-"+String(v.getMonth()+1).padStart(2,"0")+"-"+String(v.getDate()).padStart(2,"0");
  if(typeof v==="number" && v>20000 && v<80000){
    const d=new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000);
    return d.getUTCFullYear()+"-"+String(d.getUTCMonth()+1).padStart(2,"0")+"-"+String(d.getUTCDate()).padStart(2,"0");
  }
  return String(v==null?"":v).trim();
}
function cellText(v,key){ return key==="birthday"||v instanceof Date ? dateText(v) : String(v==null?"":v).trim(); }
function parsePeopleExcel(buf){
  if(typeof XLSX==="undefined") throw new Error("Excel 组件未加载");
  const isAB=Object.prototype.toString.call(buf)==="[object ArrayBuffer]";
  const wb=XLSX.read(isAB?new Uint8Array(buf):buf,{type:"array",cellDates:true});
  const sheetName=wb.SheetNames.find(n=>n===PERSON_TPL_SHEET||/联系人|人员|花名册/i.test(n))||wb.SheetNames[0];
  const ws=wb.Sheets[sheetName]; if(!ws) throw new Error("Excel 中没有可用工作表");
  const arr=XLSX.utils.sheet_to_json(ws,{header:1,defval:"",raw:true});
  if(arr.length<2) throw new Error("Excel 中没有数据行");
  const map={};
  arr[0].map(normHeader).forEach((h,i)=>{ const k=PERSON_FIELD_ALIAS[h]; if(k && map[k]==null) map[k]=i; });
  if(map.name==null) throw new Error("未找到「姓名」列，请使用标准模板或检查表头");
  const keys=Object.keys(map), rows=[], ignored=[];
  arr.slice(1).forEach((r,i)=>{
    if(!r || !r.some(v=>String(v==null?"":v).trim())) return;
    const p={}; keys.forEach(k=>p[k]=cellText(r[map[k]],k));
    if(!p.name || p.name.indexOf("示例")>=0){ ignored.push(i+2); return; }
    p.gender=["男","女"].indexOf(p.gender)>=0?p.gender:"";
    p.dept=migrateDept(p.dept);
    PERSON_FIELDS.forEach(f=>{ if(p[f[0]]==null) p[f[0]]=""; });
    p.keynote=Math.max(0,Math.min(5,Number(String(p.keynote).replace(/[★☆\s]/g,""))||0));
    if(!p.status) p.status="在职";
    rows.push(p);
  });
  return {rows,ignored,sheetName};
}
function findDupPerson(p){
  return Object.values(state.people).find(x=>
    (p.phone && x.phone && String(x.phone).trim()===p.phone) ||
    (!p.phone && p.name===x.name && !x.phone)
  )||null;
}
function downloadPeopleTemplate(){
  if(typeof XLSX==="undefined"){ toast("Excel 组件未加载",true); return; }
  const sample={name:"张三（示例，导入时自动跳过）",keynote:5,gender:"男",dept:"销售部",position:"销售经理",hometown:"广东深圳",resume:"2020-至今 某某科技",phone:"13800138000",email:"zhangsan@example.com",address:"深圳市南山区",birthday:"1990-01-01",hobbies:"篮球",spouse:"",kids:"",parents:"",other:"示例行，正式导入前可删除"};
  const headers=PERSON_FIELDS.map(f=>f[1]);
  const wb=XLSX.utils.book_new();
  const ws=XLSX.utils.aoa_to_sheet([headers,PERSON_FIELDS.map(f=>sample[f[0]]||"")]);
  ws["!cols"]=PERSON_FIELDS.map(f=>({wch:f[2]==="textarea"?24:17}));
  XLSX.utils.book_append_sheet(wb,ws,PERSON_TPL_SHEET);
  const guide=[
    ["联系人导入模板 · 填写说明"],
    ["1. 第 1 行为表头，请勿修改或删除；第 2 行为示例，导入时会自动跳过。"],
    ["2. 从第 2 行开始逐行填写联系人；姓名必填，其余字段可留空。"],
    ["3. 性别填写：男 / 女；部门可填已有部门，也可填新部门。"],
    ["4. 生日建议 YYYY-MM-DD，也可直接使用 Excel 日期格式。"],
    ["5. 重复判定：电话相同即视为同一人；无电话时按姓名判定。导入前可选择跳过、更新或仍然新增。"],
    ["6. 支持 .xlsx / .xls / .csv；表头顺序可调，名称请保持与模板一致。"],
    ["7. 导出 ▾ → Excel 中的「人员花名册」工作表也可直接作为导入文件。"]
  ];
  const ws2=XLSX.utils.aoa_to_sheet(guide); ws2["!cols"]=[{wch:110}];
  XLSX.utils.book_append_sheet(wb,ws2,"填写说明");
  const buf=XLSX.write(wb,{bookType:"xlsx",type:"array"});
  downloadBlob(new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),"联系人导入模板.xlsx");
  toast("标准联系人导入模板已下载");
}
function openPeopleImportPreview(info,fileName){
  const dup=info.rows.filter(findDupPerson).length;
  $("#modalTitle").textContent="导入联系人 · "+trunc(fileName,34);
  $("#modalBody").innerHTML='<div class="import-tip">识别到 <b>'+info.rows.length+"</b> 条有效联系人"+(info.ignored.length?"，已忽略 "+info.ignored.length+" 行（空姓名或示例行）":"")+"，其中 <b>"+dup+"</b> 条与现有人员重复（工作表："+esc(info.sheetName)+"）。</div>"+
    '<div class="form-field" style="margin-bottom:12px"><label>重复数据处理</label><select id="importDupMode"><option value="skip">跳过重复（推荐）</option><option value="update">更新已有人员（仅覆盖非空字段）</option><option value="add">仍然新增</option></select></div>'+
    (info.rows.length?'<div style="overflow:auto;max-height:330px;border:1px solid var(--border);border-radius:8px"><table class="import-preview"><thead><tr><th>姓名</th><th>性别</th><th>部门</th><th>职位</th><th>电话</th><th>邮箱</th><th>生日</th><th>状态</th></tr></thead><tbody>'+
      info.rows.slice(0,20).map(p=>{const d=findDupPerson(p);return "<tr><td>"+esc(p.name)+"</td><td>"+esc(p.gender)+"</td><td>"+esc(p.dept)+"</td><td>"+esc(p.position)+"</td><td>"+esc(p.phone)+"</td><td>"+esc(p.email)+"</td><td>"+esc(p.birthday)+"</td><td>"+(d?'<span style="color:#E5484D">重复</span>':'<span style="color:#333333">新增</span>')+"</td></tr>";}).join("")+"</tbody></table></div>"+(info.rows.length>20?'<div class="import-tip" style="margin-top:8px">仅预览前 20 条，确认后将导入全部 '+info.rows.length+" 条。</div>":""):'<div class="empty" style="padding:24px">没有可导入的联系人，请检查表格内容</div>');
  $("#modalFoot").innerHTML='<button class="btn" id="importTplAgain">下载模板</button><button class="btn" data-modal="cancel">取消</button><button class="btn btn-primary" data-modal="ok"'+(info.rows.length?"":" disabled")+'>确认导入 '+info.rows.length+" 人</button>";
  $("#modalWrap .modal").classList.add("wide");
  $("#modalWrap").classList.add("show");
  $("#importTplAgain").addEventListener("click",downloadPeopleTemplate);
  modalSubmit=()=>{
    const mode=$("#importDupMode").value; let added=0,updated=0,skipped=0;
    info.rows.forEach(p=>{
      const d=findDupPerson(p);
      if(d&&mode==="skip"){ skipped++; return; }
      if(d&&mode==="update"){ Object.keys(p).forEach(k=>{ if(p[k]) d[k]=p[k]; }); updated++; }
      else { const np=Object.assign({id:newId("p")},p); state.people[np.id]=np; added++; }
    });
    save(); render(); toast("导入完成：新增 "+added+" 人，更新 "+updated+" 人，跳过 "+skipped+" 人");
  };
}
$("#peopleTplBtn").addEventListener("click",downloadPeopleTemplate);
$("#peopleImportBtn").addEventListener("click",()=>$("#peopleExcelFile").click());
$("#peopleExcelFile").addEventListener("change",e=>{
  const f=e.target.files[0]; e.target.value="";
  if(!f) return;
  const rd=new FileReader();
  rd.onload=()=>{ try{ openPeopleImportPreview(parsePeopleExcel(rd.result),f.name); }catch(err){ toast("导入失败："+(err.message||err),true); } };
  rd.onerror=()=>toast("文件读取失败",true);
  rd.readAsArrayBuffer(f);
});
function clearAll(){
  openChoice("清空当前套账","将删除套账「"+bookName(booksMeta.currentId)+"」内的全部组织、人员和业务数据（不可撤销），其它套账不受影响。建议先导出备份。确定清空？",[
    {label:"取消"},{label:"确认清空",cls:"btn-danger",onClick:()=>{
      state=emptyState();
      save(); closeDrawer(); layoutData=null; render(); toast("当前套账数据已清空");
    }}
  ]);
}
function exportPNG(handle){
  if(!Object.keys(state.org.nodes).length){ toast("组织架构为空，无法导出",true); return; }
  openFormModal({title:"导出架构图 PNG",fields:[["scale","图片清晰度","select:1 倍（普通）,2 倍（推荐）,3 倍（高清）"]],values:{scale:"2 倍（推荐）"},onSubmit:v=>{
    const scale=v.scale.startsWith("3")?3:(v.scale.startsWith("2")?2:1);
    doExportPNG(scale,handle);
  },submitText:"生成图片"});
  // 修正为单选值
  const sel=$('#modalBody [data-key="scale"]'); if(sel) sel.innerHTML='<option value="1">1 倍（普通）</option><option value="2" selected>2 倍（推荐）</option><option value="3">3 倍（高清）</option>';
}
function doExportPNG(scale,handle){
  layoutData=computeLayout(currentScopeRoot());
  const g=layoutData;
  const xml='<svg xmlns="'+NS+'" width="'+Math.ceil(g.w)+'" height="'+Math.ceil(g.h)+'" viewBox="'+g.x0+" "+g.y0+" "+g.w+" "+g.h+'">'+
    '<rect x="'+g.x0+'" y="'+g.y0+'" width="'+g.w+'" height="'+g.h+'" fill="#ffffff"/>'+buildGraphContent(true)+"</svg>";
  const blob=new Blob([xml],{type:"image/svg+xml;charset=utf-8"});
  const url=URL.createObjectURL(blob);
  const img=new Image();
  img.onload=()=>{
    const c=document.createElement("canvas");
    c.width=Math.ceil(g.w*scale); c.height=Math.ceil(g.h*scale);
    const ctx=c.getContext("2d"); ctx.fillStyle="#fff"; ctx.fillRect(0,0,c.width,c.height);
    ctx.setTransform(scale,0,0,scale,0,0); ctx.drawImage(img,0,0);
    URL.revokeObjectURL(url);
    c.toBlob(b=>{ if(b){
      const name="组织架构_"+dateStr()+".png";
      if(handle) writeToHandle(handle,b,name);
      else { downloadBlob(b,name); toast("已导出 "+c.width+"×"+c.height+" 图片"); }
    } else toast("图片生成失败",true); },"image/png");
  };
  img.onerror=()=>{ URL.revokeObjectURL(url); toast("图片生成失败，请换用 Chrome/Edge 重试",true); };
  img.src=url;
}
function exportXLSX(handle){
  if(typeof XLSX==="undefined"){ toast("Excel 组件未加载",true); return; }
  const wb=XLSX.utils.book_new();
  // Sheet1 人员花名册
  const h1=PERSON_FIELDS.map(f=>f[1]);
  const rows1=Object.values(state.people).map(p=>PERSON_FIELDS.map(f=>f[2]==="star"?(Number(p[f[0]])?starText(p[f[0]]):""):(p[f[0]]||"")));
  const ws1=XLSX.utils.aoa_to_sheet([h1].concat(rows1));
  ws1["!cols"]=[{wch:12},{wch:8},{wch:16},{wch:16},{wch:14},{wch:35},{wch:16},{wch:24},{wch:28},{wch:13},{wch:20},{wch:14},{wch:18},{wch:18},{wch:24}];
  XLSX.utils.book_append_sheet(wb,ws1,"人员花名册");
  // Sheet2 项目-人员对应表
  const h2=["项目名称","项目状态","进度(%)","计划日期","截止日期","产品负责人","产品名称","产品备注","项目经理","采购","硬件工程师","软件工程师"];
  const rows2=[];
  Object.values(state.projects).forEach(pr=>pr.products.forEach(pd=>{
    const owner=pdOwner(pd);
    rows2.push([pr.name,pr.status||"",pr.progress||0,pr.planDate||"",pr.dueDate||"",owner?personName(owner):"",pd.name,pd.note||""].concat(["manager","purchasing","hardware","software"].map(r=>roleIds(pd,r).map(personName).join("、"))));
  }));
  const ws2=XLSX.utils.aoa_to_sheet([h2].concat(rows2));
  ws2["!cols"]=[{wch:24},{wch:12},{wch:10},{wch:13},{wch:13},{wch:14},{wch:24},{wch:18},{wch:14},{wch:12},{wch:14},{wch:14}];
  XLSX.utils.book_append_sheet(wb,ws2,"项目人员对应表");
  // Sheet3 组织架构
  const h3=["层级","节点名称","上级节点","负责人","备注"];
  const rows3=[];
  const walk=(id,depth)=>{ const n=state.org.nodes[id]; if(!n) return; rows3.push([depth,n.name,n.parentId&&state.org.nodes[n.parentId]?state.org.nodes[n.parentId].name:"（根节点）",orgPersonName(n),n.note||""]); (n.children||[]).forEach(c=>walk(c,depth+1)); };
  if(state.org.nodes[state.org.rootId]) walk(state.org.rootId,1);
  const ws3=XLSX.utils.aoa_to_sheet([h3].concat(rows3));
  ws3["!cols"]=[{wch:8},{wch:22},{wch:22},{wch:14},{wch:35}];
  XLSX.utils.book_append_sheet(wb,ws3,"组织架构");
  // Sheet4 跟进进度
  const h4=["事项","关联项目","负责人","状态","进度(%)","计划日期","截止日期","备注"];
  const rows4=(state.followups||[]).map(f=>[f.title,(f.projectIds||[]).map(id=>state.projects[id]?state.projects[id].name:"").filter(Boolean).join("、"),personName(f.personId),f.status,f.progress,f.planDate,f.dueDate,f.note||""]);
  const ws4=XLSX.utils.aoa_to_sheet([h4].concat(rows4));
  ws4["!cols"]=[{wch:28},{wch:22},{wch:12},{wch:12},{wch:10},{wch:13},{wch:13},{wch:30}];
  XLSX.utils.book_append_sheet(wb,ws4,"跟进进度");
  // Sheet5 其它待办
  const h5=["事项","优先级","对接人","截止日期","状态","备注"];
  const rows5=(state.todos||[]).map(t=>[t.title,t.priority,personName(t.personId),t.dueDate,t.status||(t.done?"已完成":"未完成"),t.note||""]);
  const ws5=XLSX.utils.aoa_to_sheet([h5].concat(rows5));
  ws5["!cols"]=[{wch:28},{wch:10},{wch:12},{wch:13},{wch:12},{wch:30}];
  XLSX.utils.book_append_sheet(wb,ws5,"其它待办");
  // Sheet6 产品物料
  const h6=["项目名称","产品名称","品牌","型号","应用","单机用量","备注","附件名称"];
  const rows6=[];
  Object.values(state.projects).forEach(pr=>pr.products.forEach(pd=>(pd.materials||[]).forEach(m=>rows6.push([pr.name,pd.name,m.brand||"",m.model||"",m.application||"",m.usage||"",m.note||"",m.attachment&&m.attachment.name||""]))));
  const ws6=XLSX.utils.aoa_to_sheet([h6].concat(rows6));
  ws6["!cols"]=[{wch:24},{wch:24},{wch:14},{wch:20},{wch:16},{wch:12},{wch:34},{wch:22}];
  XLSX.utils.book_append_sheet(wb,ws6,"产品物料");
  // Sheet7 报价明细
  const prodNameOf=(x)=>{ const pr=x.projectId&&state.projects[x.projectId]; const pd=pr&&(pr.products||[]).find(pd=>pd.id===x.productId); return pd?pd.name:""; };
  const h7=["报价日期","项目","产品","品牌","型号","单机用量","对接人","月用量","单价","总价","状态","附件名称","备注"];
  const rows7=(state.quotes||[]).map(q=>[q.date,q.projectId&&state.projects[q.projectId]?state.projects[q.projectId].name:"",prodNameOf(q),q.brand,q.model,q.usage,q.contact,q.monthlyQty,q.price,q.amount,q.status,q.attachment&&q.attachment.name||"",q.note||""]);
  const ws7=XLSX.utils.aoa_to_sheet([h7].concat(rows7));
  ws7["!cols"]=[{wch:13},{wch:22},{wch:22},{wch:24},{wch:14},{wch:18},{wch:10},{wch:14},{wch:12},{wch:10},{wch:12},{wch:14},{wch:22},{wch:30}];
  XLSX.utils.book_append_sheet(wb,ws7,"报价明细");
  // Sheet8 送样明细
  const h8=["送样日期","项目","产品","型号","单机用量","送样数量","样品接收人","状态","附件名称","备注"];
  const rows8=(state.samples||[]).map(s=>[s.date,s.projectId&&state.projects[s.projectId]?state.projects[s.projectId].name:"",prodNameOf(s),s.material,s.usage,s.qty,personName(s.personId),s.status,s.attachment&&s.attachment.name||"",s.note||""]);
  const ws8=XLSX.utils.aoa_to_sheet([h8].concat(rows8));
  ws8["!cols"]=[{wch:13},{wch:24},{wch:22},{wch:26},{wch:10},{wch:12},{wch:14},{wch:14},{wch:22},{wch:30}];
  XLSX.utils.book_append_sheet(wb,ws8,"送样明细");
  const name="客户管理数据_"+dateStr()+".xlsx";
  if(handle){
    const buf=XLSX.write(wb,{bookType:"xlsx",type:"array"});
    writeToHandle(handle,new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),name);
  } else { XLSX.writeFile(wb,name); toast("Excel 已导出（8 个工作表）"); }
}

/* 顶栏高度同步：顶栏在中等宽度自动换行后，主体高度随之让位，避免整页溢出 */
function syncTopbarHeight(){
  const tb=document.querySelector('.topbar'); if(!tb)return;
  document.documentElement.style.setProperty('--topbar-h',Math.ceil(tb.getBoundingClientRect().height)+'px');
}
try{
  if(window.ResizeObserver) new ResizeObserver(syncTopbarHeight).observe(document.querySelector('.topbar'));
  else window.addEventListener('resize',syncTopbarHeight);
  syncTopbarHeight();
}catch(e){ window.addEventListener('resize',syncTopbarHeight); }

/* ==================== 7. 初始化 ==================== */
(async function boot(){
  try{ await initBooks(); }
  catch(e){ console.error("套账初始化失败",e); toast("套账数据加载失败，已回退到临时数据",true); }
  state=load();
  updateBackupHint();
  renderBookSelect();
  applyTabOrder();
  switchTab(tabFromHash()||"org");
  migrateLegacyAttachments();
  pushAllBooksModelSync();
})();
window.addEventListener("resize",()=>{ if(currentTab==="org") fitGraph(); });
/* hash 变化时同步标签（手动改地址栏，或外部重设 hash） */
window.addEventListener("hashchange",()=>{ const t=tabFromHash(); if(t&&t!==currentTab) switchTab(t); });
/* 切到后台/关闭前尽力落盘，缩小防抖窗口带来的丢失风险 */
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="hidden") flushPersist(); });
window.addEventListener("pagehide",()=>{ flushPersist(); });
