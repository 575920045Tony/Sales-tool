import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
SRC = (BASE/'index.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.__state={meta:{version:2,updatedAt:new Date().toISOString(),idCounter:200,tabOrder:['people','org','project','quote','sample','followup','todo']},org:{rootId:'',nodes:{}},people:{},projects:{pr1:{id:'pr1',name:'测试项目',status:'进行中',progress:0,planDate:'',dueDate:'',members:[],products:[{id:'pd1',name:'测试产品',roles:{manager:[],purchasing:[],hardware:[],software:[]},materials:[{brand:'南芯',model:'SC8101',application:'',usage:'1',note:'',attachment:null}]}]}},quotes:[{id:'q1',date:'2026-12-06',projectId:'pr1',productId:'pd1',brand:'南芯',model:'SC8101',usage:'1',contactId:'',contact:'',monthlyQty:'1k',price:'2',amount:'2000',status:'已报价',note:''}],samples:[{id:'s1',date:'2026-12-06',projectId:'pr1',productId:'pd1',brand:'南芯',material:'SC8101',usage:'1',qty:'5',personId:'',status:'已送样',note:''}],followups:[],todos:[]};
window.bxfs={ok:true,metaGet:function(){return {list:[{id:'bk1',name:'测试账'}],currentId:'bk1'}},metaSet:function(){},bookList:function(){return ['bk1']},bookGet:function(){return window.__state},bookSet:function(){return true},bookDel:function(){return true},attGet:function(){return null},attPut:function(){return true},attClear:function(){},cfgGet:function(){return null},cfgSet:function(){},docList:function(){return []},docPick:function(){return null},docOpen:function(){return Promise.resolve(true)},docThumb:function(){return ''},imgPick:function(){return null}};
</script>'''
TAIL = '''<script>document.title='JUMPTEST';window.onerror=function(m){document.title='ERR:'+m};
setTimeout(function(){
 try{
  Object.defineProperty(window,'parent',{value:{postMessage:function(m){window.__msg=m}},configurable:true});
  state=window.__state;
  var out={};
  ['project','quote','sample'].forEach(function(t){
    switchTab(t);
    out[t]=Array.from(document.querySelectorAll('#view-'+t+' .model-jump')).map(function(a){return a.dataset.model+'@'+a.dataset.brandKey});
  });
  switchTab('quote');
  openBizDrawer('quote','q1');
  out.drawerLink=document.querySelector('#drawerBody .model-jump')?document.querySelector('#drawerBody .model-jump').dataset.model:'';
  closeDrawer();
  var a=document.querySelector('#view-quote .model-jump');
  a.click();
  out.msg=window.__msg;
  out.drawer=document.querySelector('#drawerMask')&&document.querySelector('#drawerMask').classList.contains('show');
  out.step='done';
  document.body.insertAdjacentHTML('beforeend','<pre id="TESTOUT">'+JSON.stringify(out)+'</pre>');
 }catch(e){document.body.insertAdjacentHTML('beforeend','<pre id="TESTOUT">'+JSON.stringify({step:'ERR:'+e.message})+'</pre>')}
},900)</script>'''
path = BASE/'_wb_model_jump.html'
pos = SRC.rfind('</body>')
path.write_text(MOCK+SRC[:pos]+TAIL+SRC[pos:], encoding='utf-8')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files','--virtual-time-budget=3200','--dump-dom',path.as_uri()],capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_model_jump_dom.txt').write_text(out, encoding='utf-8')
print('dom', len(out), 'has pre', '<pre id="TESTOUT">' in out)
