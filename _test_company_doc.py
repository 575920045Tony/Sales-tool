import pathlib, subprocess, json
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
MAIN = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
DOCS = [{'name':'公司简介_%02d.pdf'%i,'size':100} for i in range(13)]
COVER = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
MOCK = '''<script>
window.confirm=function(){return true};
window.bxfs={ok:true,
 cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},
 docList:function(b){return __DOCS__},
 docThumb:function(b,n){return ''},
 docRelink:function(b,n){return {name:n,brand:b,changed:false}},
 docPick:function(b){return Promise.resolve({name:'NEW_COMPANY.pdf',size:777,cover:'__COVER__'})},
 imgPick:function(){return Promise.resolve({dataUrl:'__COVER__'})},
 docOpen:function(b,n){return Promise.resolve({ok:true,name:n})}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({profile:{},parts:{},events:[],customers:[],brandPages:{}}));
</script>'''.replace('__DOCS__', json.dumps(DOCS, ensure_ascii=False)).replace('__COVER__', COVER)
TAIL = """<script>
setTimeout(function(){
 var out={};
 function wb(){return JSON.parse(localStorage.getItem('bx_sales_wb_v1'))}
 function docs(){return wb().profile.introDocs||[]}
 function q(s){return document.querySelector(s)}
 function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
 out.seeded=docs().length;
 out.hasCard=!!q('.company-doc-grid');
 out.hasSubHeader=!!q('.company-doc-sub');
 out.subText=(document.getElementById('work').textContent.indexOf('附件 · 封面 · 排序')>=0);
 out.headerDocBtn=!!q('.card>h3 .company-doc-actions .btn');
 out.hasStats=!!q('.stats');
 out.statText=(document.getElementById('work').textContent.match(/在跟客户|量产客户|本月日程|预估月需求合计/g)||[]).length;
 var gridCard=q('.company-doc-grid')&&q('.company-doc-grid').closest('.card');
 out.merged=!!gridCard&&!!gridCard.querySelector('.kv')&&((gridCard.querySelector('h3')||{}).textContent||'').indexOf('企业档案')>=0;
 out.separateDocCard=qa('.card').filter(function(c){return ((c.querySelector('h3')||{}).textContent||'').trim()==='公司简介'}).length;
 out.browseCards=qa('.company-doc-grid .ee-card').length;
 out.moreCard=!!q('.company-doc-grid .ee-more-card');
 out.gridCols=getComputedStyle(q('.company-doc-grid')).gridTemplateColumns.split(' ').length;
 openCompanyDocEdit();
 out.editCards=qa('.company-doc-grid .ee-card').length;
 out.editBtns={att:!!q('.ee-att-btn'),cover:!!q('.ee-cover-btn'),del:!!q('.ee-del')};
 out.editHeaderText=(q('.card>h3 .company-doc-actions')||{}).textContent||'';
 out.dragCards=qa('.company-doc-grid .ee-card[draggable="true"]').length;
 out.nameInputs=qa('[name^="companyDoc_name_"]').length;
 companyUploadDoc(-1);
 setTimeout(function(){
  out.addedDraft=companyDocDraft.length;
  out.autoCover=!!companyDocDraft[companyDocDraft.length-1].cover;
  var inp=q('[name="companyDoc_name_0"]');if(inp)inp.value='公司简介改名';
  commitCompanyDocEdit();
  out.savedCount=docs().length;
  out.savedLastName=docs()[docs().length-1].name;
  out.savedFirst=docs()[0].name;
  out.savedCover=!!docs()[docs().length-1].cover;
  openCompanyDocEdit();
  companyPickDocCover(0);
  setTimeout(function(){
   out.coverSet=!!companyDocDraft[0].cover;
   var fake={preventDefault:function(){},target:{closest:function(){return null}},
    currentTarget:{classList:{add:function(){},remove:function(){}}},
    dataTransfer:{effectAllowed:'',dropEffect:'',setData:function(){}}};
   var before=companyDocDraft[0].name;
   companyDocDragStart(fake,0);companyDocDrop(fake,2);
   out.draggedTo2=companyDocDraft[2].name===before;
   commitCompanyDocEdit();
   out.savedAfterDrag=docs()[2].name===before;
   openCompanyDocEdit();companyRemoveDoc(0);
   out.removedDraft=companyDocDraft.length;
   cancelCompanyDocEdit();
   out.cancelled=docs().length===out.savedCount;
   showMoreCompanyDocs();
   out.moreDlg=(document.querySelector('.dlg-h')||{}).textContent||'';
   closeDlg();
   document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
  },260);
 },200);
},900)</script>"""
p = BASE/'_wb_company_doc.html'
p.write_text(MAIN.replace('<script ', MOCK+'<script ',1).replace('</body>', TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=7000','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_company_doc_dom.txt').write_text(out,encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0: i = out.rfind('<pre id=TESTOUT>')
body = out[i+len('<pre id=TESTOUT">'):out.rfind('</pre>')] if i>=0 else 'NONE'
print('company_doc', body[:3000])
