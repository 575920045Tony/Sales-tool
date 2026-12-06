import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
MAIN = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.bxfs={ok:true,
 cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},
 docList:function(b){return []},docThumb:function(b,n){return ''},
 docRelink:function(b,n){return n==='OLD.pdf'?{name:'NEW.pdf',brand:b,changed:true}:{name:n,brand:b,changed:false}},
 docPick:function(b){return Promise.resolve(null)},imgPick:function(){return Promise.resolve(null)},
 docOpen:function(b,n){return Promise.resolve({ok:true,name:'OPENED.pdf'})}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({profile:{},parts:{},customers:[],events:[],brandPages:{
 southchip:{specs:[{id:'s1',model:'SC8101',name:'OLD.pdf',attName:'OLD',url:'OLD.pdf',src:'南芯'}],
  blocks:[{id:'b1',name:'框图',url:'OLD.pdf',src:'南芯'}],
  introDocs:[{id:'i1',name:'简介',url:'OLD.pdf',src:'南芯'}]}
}}));
localStorage.setItem('bx_model_link_v1',JSON.stringify({items:{
 'southchip|SC8101':{brandKey:'southchip',brandName:'南芯',model:'SC8101',attachment:{url:'OLD.pdf',name:'OLD',src:'南芯'}}
}}));
</script>
'''
TAIL = """<script>setTimeout(function(){
 var out={};
 function st(){return JSON.parse(localStorage.getItem('bx_sales_wb_v1')).brandPages.southchip}
 function lk(){return JSON.parse(localStorage.getItem('bx_model_link_v1')).items['southchip|SC8101'].attachment}
 out.spec=st().specs[0];out.block=st().blocks[0];out.intro=st().introDocs[0];out.link=lk();
 var got=null;
 openDocResolved('南芯','OLD.pdf',function(n){got=n});
 setTimeout(function(){
  out.openChanged=got;
  document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
 },120);
},900)</script>"""
p = BASE/'_wb_heal_links.html'
p.write_text(MAIN.replace('<script ', MOCK+'<script ',1).replace('</body>', TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=3500','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_heal_links_dom.txt').write_text(out,encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0: i = out.rfind('<pre id=TESTOUT>')
body = out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i>=0 else 'NONE'
print('heal_links', body[:1500])
