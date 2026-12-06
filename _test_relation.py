import pathlib, subprocess, json
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'

MAIN = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.bxfs={ok:true,cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},docList:function(b){return []},docThumb:function(b,n){return ''},docPick:function(b){return Promise.resolve({name:'SC8101.pdf',size:12345})},imgPick:function(){return Promise.resolve(null)},docOpen:function(a,b){return Promise.resolve(true)}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({profile:{},parts:{},brandPages:{
 southchip:{specs:[{id:'t1',model:'SC8101',name:'SC8101.pdf',attName:'SC8101.pdf',spec:'同步降压',pkg:'SOP-8',cat:'DC-DC',mpq:'3000 pcs/盘',desc:'高效',url:'SC8101.pdf',type:'file',src:'南芯',size:12345}]}
}}));
localStorage.setItem('bx_model_refs_v1',JSON.stringify({items:[
 {brand:'南芯',model:'SC8101',type:'物料',owner:'智能充电器 · 主控板',date:'2026-12-20',note:'BOM 备用',extra:'用量 2',bookId:'b1',bookName:'套账A'},
 {brand:'南芯',model:'SC8101',type:'报价',owner:'华南电子',date:'2026-11-20',note:'单价 1.85',extra:'金额 5550',bookId:'b1',bookName:'套账A'},
 {brand:'南芯',model:'SC8101',type:'送样',owner:'华南电子',date:'2026-11-22',note:'测试中',extra:'数量 20',bookId:'b2',bookName:'套账B'},
 {brand:'华润微',model:'CRSS025N10',type:'物料',owner:'其它项目',date:'',note:'',extra:'',bookId:'b1',bookName:'套账A'}
]}));
</script>
'''

REL_TAIL = """<script>setTimeout(function(){
 go('line:southchip');
 setTimeout(function(){
  var out={};
  out.heads=Array.from(document.querySelectorAll('.spec-table th')).map(function(x){return x.textContent.trim()});
  out.relCell=document.querySelector('.spec-rel').textContent.trim();
  out.cols=document.querySelectorAll('.spec-table col').length;
  out.tableWidth=document.querySelector('.spec-table').getBoundingClientRect().width;
  var tr=document.querySelector('.spec-row');tr.querySelector('td').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
  var dlg=document.querySelector('.dlg.wide');out.opened=!!dlg;
  if(dlg){out.relTitle=dlg.querySelector('.spec-detail-rel .rel-h').textContent.replace(/\\s+/g,' ').trim();
   out.relItems=Array.from(dlg.querySelectorAll('.rel-item')).map(function(x){return x.textContent.replace(/\\s+/g,' ').trim()});
  }
  document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
 },140)},40)</script>"""

SIDE_TAIL = """<script>setTimeout(function(){
 var out={};
 var before=document.getElementById('side').className;
 hideSideWithFloat();
 setTimeout(function(){
  out.before=before;
  out.after=document.getElementById('side').className;
  out.floatClass=document.getElementById('sideFloat').className;
  out.floatLeft=document.getElementById('sideFloat').style.left;
  out.floatTop=document.getElementById('sideFloat').style.top;
  out.mainLeft=document.querySelector('.main').getBoundingClientRect().left;
  out.sideWidth=document.getElementById('side').getBoundingClientRect().width;
  restoreSide();
  setTimeout(function(){
   out.restored=document.getElementById('side').className;
   out.floatAfter=document.getElementById('sideFloat').className;
   document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
  },500);
 },420)},40)</script>"""

IDX = (BASE/'index.html').read_text(encoding='utf-8')
IDX_MOCK = '''<script>
window.bxfs={ok:true,cfgGet:function(k){return null},cfgSet:function(k,v){},bookGet:function(id){return Promise.resolve(null)},bookPut:function(){return Promise.resolve(true)},bookList:function(){return Promise.resolve([])},metaGet:function(){return null},metaSet:function(){},cfgList:function(){return []}};
</script>
'''
IDX_TAIL = """<script>setTimeout(function(){
 try{
  booksMeta={list:[{id:'b1',name:'套账A'},{id:'b2',name:'套账B'}],currentId:'b1'};
  booksCache.set('b1',{projects:{pr:{id:'pr',name:'项目甲',products:[{id:'pd',name:'主控板',materials:[{brand:'南芯',model:'SC8101',note:'BOM'}]}]}},quotes:[{id:'q',brand:'南芯',model:'SC8101',customer:'客户甲',date:'2026-11-20'}],samples:[]});
  booksCache.set('b2',{projects:{},quotes:[],samples:[{id:'s',brand:'南芯',material:'南芯 / SC8101',customer:'客户乙',date:'2026-11-22'}]});
  var refs=collectBookRefs();
  localStorage.setItem('bx_model_refs_v1',JSON.stringify({items:refs}));
  document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify({count:refs.length,types:refs.map(function(x){return x.type}),books:refs.map(function(x){return x.bookName})})+'</pre>');
 }catch(e){document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>ERR:'+e.message+'</pre>')}
},600)</script>"""

def run(name, html, tail):
    p = BASE/('_wb_'+name+'.html')
    p.write_text(html.replace('</body>', tail+'</body>'), encoding='utf-8')
    out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                          '--virtual-time-budget=3500','--dump-dom',p.as_uri()],
                         capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
    (BASE/('_wb_'+name+'_dom.txt')).write_text(out,encoding='utf-8')
    i = out.rfind('<pre id="TESTOUT">')
    if i < 0:
        i = out.rfind('<pre id=TESTOUT>')
    body = out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i>=0 else 'NONE'
    print(name, body[:900])

run('rel', MAIN.replace('<script ', MOCK+'<script ',1), REL_TAIL)
run('side', MAIN.replace('<script ', MOCK+'<script ',1), SIDE_TAIL)
run('idxrefs', IDX.replace('<script ', IDX_MOCK+'<script ',1), IDX_TAIL)
