import pathlib, subprocess, json
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
MAIN = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
DOCS = [{'id':'d%02d'%i,'name':'客户资料项目'+str(i),'url':'CUST_%02d.pdf'%i,'src':'客户资料','size':100,'type':'file'} for i in range(13)]
MOCK = '''<script>
window.confirm=function(){return true};
window.bxfs={ok:true,
 cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},
 docList:function(b){return []},
 docThumb:function(b,n){return ''},
 docRelink:function(b,n){return {name:n,brand:b,changed:false}},
 docPick:function(b){return Promise.resolve({name:'NEW_DOC.pdf',size:12345})},
 imgPick:function(){return Promise.resolve({dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='})},
 docOpen:function(b,n){return Promise.resolve({ok:true,name:n})}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({
 profile:{},parts:{},events:[],
 customers:[
  {id:'c1',name:'测试客户A',ind:'充电类',contact:'张工',phone:'',lines:['南芯'],phase:'送样中',est:20,next:'',note:'',
   introSite:'https://www.example.com/very/long/path/that/should/wrap/inside/the/card/and/not/overflow/the/screen',
   introText:'这是一段很长的客户文字介绍，'.repeat(20),projects:[],logs:[],
   custDocs:[{id:'d1',name:'C1规格书',cat:'规格书',spec:'65W',pkg:'SOP-8',note:'',attName:'C1规格书',url:'C1.pdf',src:'客户资料',size:100}]},
  {id:'c2',name:'测试客户B',ind:'小家电',contact:'',phone:'',lines:[],phase:'初步接触',est:0,next:'',note:'',introSite:'',introText:'',projects:[],logs:[],
   custDocs:__DOCS__}
 ],
 brandPages:{southchip:{specs:[{id:'s1',model:'SC8101',name:'SPEC.pdf',attName:'SPEC',url:'SPEC.pdf',src:'南芯'}]}}
}));
localStorage.setItem('bx_model_link_v1',JSON.stringify({items:{
 'southchip|SC8101':{brandKey:'southchip',brandName:'南芯',model:'SC8101',attachment:{url:'SPEC.pdf',name:'SPEC',src:'南芯'}}
}}));
</script>
'''.replace('__DOCS__', json.dumps(DOCS, ensure_ascii=False))
TAIL = """<script>
setTimeout(function(){
 var out={};
 function wb(){return JSON.parse(localStorage.getItem('bx_sales_wb_v1'))}
 function lk(){return JSON.parse(localStorage.getItem('bx_model_link_v1'))}
 function cust(id){return wb().customers.find(function(c){return c.id===id})}
 function docs(id){return cust(id).custDocs||[]}
 function q(s){return document.querySelector(s)}
 function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
 out.brandBefore=JSON.stringify(wb().brandPages.southchip.specs[0]);
 out.modelBefore=JSON.stringify(lk().items['southchip|SC8101'].attachment);
 go('customers');
 out.hasGrid=!!q('.cust-doc-grid');
 out.cards=qa('.cust-doc-grid .ee-card').length;
 out.gridCols=getComputedStyle(q('.cust-doc-grid')).gridTemplateColumns.split(' ').length;
 out.hasOldTable=!!q('.cust-doc-table');
 out.introLink=q('.cust-intro-box a')?q('.cust-intro-box a').textContent:'';
 out.overflow={module:q('.cust-module').scrollWidth-q('.cust-module').clientWidth,
               intro:q('.cust-intro-box').scrollWidth-q('.cust-intro-box').clientWidth,
               docWrap:q('.cust-doc-wrap').scrollWidth-q('.cust-doc-wrap').clientWidth};
 out.moreCard=qa('.ee-more-card').length;
 openCustDocEdit('c1');
 out.editBtns={att:!!q('.ee-att-btn'),cover:!!q('.ee-cover-btn'),del:!!q('.ee-del'),save:q('.cust-doc-h .btn.pri')&&q('.cust-doc-h .btn.pri').textContent};
 out.nameInputs=qa('[name^="custDoc_name_"]').length;
 custUploadDoc('c1',0);
 setTimeout(function(){
  out.replacedDraft=docs('c1')[0].url;
  out.notSavedYet=docs('c1')[0].url==='C1.pdf';
  var inp=q('[name="custDoc_name_0"]');if(inp)inp.value='C1规格书改名';
  commitCustDocEdit('c1');
  out.savedName=docs('c1')[0].name;
  out.savedUrl=docs('c1')[0].url;
  out.brandAfter=JSON.stringify(wb().brandPages.southchip.specs[0]);
  out.modelAfter=JSON.stringify(lk().items['southchip|SC8101'].attachment);
  out.independent=out.brandBefore===out.brandAfter&&out.modelBefore===out.modelAfter;
  openCustDocEdit('c2');
  custUploadDoc('c2',-1);
  setTimeout(function(){
   out.addedDraft=custDocDraft.length;
   custPickDocCover('c2',0);
   setTimeout(function(){
    out.coverSet=!!(custDocDraft&&custDocDraft[0].cover);
    custRemoveDocRow(0);
    out.removedDraft=custDocDraft.length;
    cancelCustDocEdit();
    out.cancelled=docs('c2').length===13;
    showMoreCustDocs('c2');
    out.moreDlg=document.querySelector('.dlg-h')&&document.querySelector('.dlg-h').textContent.indexOf('全部客户资料')>=0;
    closeDlg();
    document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
   },260);
  },180);
 },180);
},900)</script>"""
p = BASE/'_wb_cust_introdoc.html'
p.write_text(MAIN.replace('<script ', MOCK+'<script ',1).replace('</body>', TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=6000','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_cust_introdoc_dom.txt').write_text(out,encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0: i = out.rfind('<pre id=TESTOUT>')
body = out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i>=0 else 'NONE'
print('cust_introdoc', body[:3000])
