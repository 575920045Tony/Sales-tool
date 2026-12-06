import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
SRC = (BASE/'index.html').read_text(encoding='utf-8')
STATE = '''window.__state={meta:{version:2,updatedAt:new Date().toISOString(),idCounter:300,tabOrder:['people','org','project','quote','sample','followup','todo']},org:{rootId:'',nodes:{}},people:{},
 projects:{pr1:{id:'pr1',name:'测试项目',status:'进行中',progress:0,planDate:'',dueDate:'',members:[],products:[{id:'pd1',name:'测试产品',roles:{manager:[],purchasing:[],hardware:[],software:[]},materials:[{brand:'南芯',model:'SC8101',application:'',usage:'1',note:'',attachment:null}]}]}},
 quotes:[{id:'q1',date:'2026-12-01',customer:'客户甲',projectId:'pr1',productId:'pd1',brand:'南芯',model:'SC8101',usage:'1',contact:'',monthlyQty:'100',price:'1',amount:'100',status:'已报价',note:'',attachment:null}],
 samples:[{id:'s1',date:'2026-12-02',customer:'客户乙',projectId:'pr1',material:'南芯 / SC8101',brand:'南芯',model:'SC8101',usage:'1',qty:'5',status:'测试中',note:'',attachment:null}],followups:[],todos:[]};'''
MOCK = '''<script>
window.onerror=function(m){document.title='ERR:'+m};
'''+STATE+'''
window.bxfs={ok:true,metaGet:function(){return {list:[{id:'bk1',name:'测试账'}],currentId:'bk1'}},metaSet:function(){},bookList:function(){return ['bk1']},bookGet:function(){return window.__state},bookSet:function(){return true},bookDel:function(){return true},attGet:function(){return null},attPut:function(){return true},attClear:function(){},cfgGet:function(){return null},cfgSet:function(){},docList:function(){return []},docPick:function(){return null},docOpen:function(){return Promise.resolve(true)},docThumb:function(){return ''},imgPick:function(){return null}};
localStorage.setItem('bx_model_link_v1',JSON.stringify({v:1,items:{}}));
</script>
'''
TAIL = '''<script>setTimeout(function(){
 var out={};
 try{
  booksMeta={list:[{id:'bk1',name:'测试账'}],currentId:'bk1'};
  booksCache.set('bk1',window.__state);state=window.__state;
  var refs=collectBookRefs();out.refCount=refs.length;
  var mat=refs.filter(function(x){return x.type==='物料'})[0]||{};
  var quote=refs.filter(function(x){return x.type==='报价'})[0]||{};
  var sample=refs.filter(function(x){return x.type==='送样'})[0]||{};
  out.mat={projectId:mat.projectId,productId:mat.productId,bizKind:mat.bizKind};
  out.quote={projectId:quote.projectId,productId:quote.productId,bizKind:quote.bizKind,bizId:quote.bizId};
  out.sample={projectId:sample.projectId,productId:sample.productId,bizKind:sample.bizKind};
  gotoProjectFromParent({bookId:'bk1',projectId:'pr1',productId:'pd1',bizKind:'project',bizId:'pd1'});
  out.tabProject=currentTab;out.focusProduct=focusProductId;
  out.productFlash=!!document.querySelector('#product-pd1.flash');
  gotoProjectFromParent({bookId:'bk1',projectId:'pr1',productId:'pd1',bizKind:'quote',bizId:'q1'});
  out.tabQuote=currentTab;out.focusBiz=JSON.stringify(focusBiz);
  out.quoteFlash=!!document.querySelector('tr[data-biz-row="q1"]');
 }catch(e){out.error=e.message+' '+e.stack}
 document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
},1100)</script>'''
p = BASE/'_wb_rel_jump.html'
p.write_text(MOCK+SRC.replace('</body>',TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([r'C:/Program Files/Google/Chrome/Application/chrome.exe','--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=4000','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_rel_jump_dom.txt').write_text(out,encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
print('rel_jump', out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')][:1600] if i>=0 else 'NONE')
