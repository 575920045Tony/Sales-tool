import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
SRC = (BASE/'index.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.__state={meta:{version:2,updatedAt:new Date().toISOString(),idCounter:200,tabOrder:['people','org','project','quote','sample','followup','todo']},org:{rootId:'',nodes:{}},people:{},projects:{pr1:{id:'pr1',name:'测试项目',status:'进行中',progress:0,planDate:'',dueDate:'',members:[],products:[{id:'pd1',name:'测试产品',roles:{manager:[],purchasing:[],hardware:[],software:[]},materials:[{brand:'南芯',model:'SC8101',application:'',usage:'1',note:'',attachment:null}]}]}},quotes:[],samples:[],followups:[],todos:[]};
window.bxfs={ok:true,metaGet:function(){return {list:[{id:'bk1',name:'测试账'}],currentId:'bk1'}},metaSet:function(){},bookList:function(){return ['bk1']},bookGet:function(){return window.__state},bookSet:function(){return true},bookDel:function(){return true},attGet:function(){return null},attPut:function(){return true},attClear:function(){},cfgGet:function(){return null},cfgSet:function(){},docList:function(){return []},docPick:function(){return null},docOpen:function(){return Promise.resolve(true)},docThumb:function(){return ''},imgPick:function(){return null}};
localStorage.setItem('bx_model_link_v1',JSON.stringify({v:1,items:{'southchip|SC8101':{brandKey:'southchip',brandName:'南芯',model:'SC8101',spec:'同步降压',pkg:'SOP-8',attachment:{name:'SC8101规格书.pdf',url:'SC8101规格书.pdf',size:12345,src:'南芯'}}}}));
</script>
'''
TAIL = '''<script>document.title='BOOTTEST';window.onerror=function(m){document.title='ERR:'+m};setTimeout(function(){var out={step:'tick',state:typeof state,fn:typeof attCellHTML};try{state=window.__state;state.projects.pr1.products[0].materials[0].model='SC8101';render();out.pending=localStorage.getItem('bx_model_pending_v1');out.att=attCellHTML(null,'南芯','SC8101');applyModelRename({oldModel:'SC8101',newModel:'SC8101-NEW'});out.after=state.projects.pr1.products[0].materials[0].model;out.pending2=localStorage.getItem('bx_model_pending_v1');out.step='done'}catch(e){out.step='ERR:'+e.message}document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>')},900)</script>'''
path = BASE/'_wb_index_bridge.html'
pos = SRC.rfind('</body>')
path.write_text(MOCK+SRC[:pos]+TAIL+SRC[pos:],encoding='utf-8')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files','--virtual-time-budget=3000','--dump-dom',path.as_uri()],capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_index_bridge_dom.txt').write_text(out,encoding='utf-8')
print('dom',len(out),'has pre','<pre id="TESTOUT">' in out)
