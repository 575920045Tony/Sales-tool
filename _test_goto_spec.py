import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
SRC = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.bxfs={ok:true,cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},docList:function(b){return []},docThumb:function(b,n){return ''},docPick:function(b){return Promise.resolve(null)},imgPick:function(){return Promise.resolve(null)},docOpen:function(a,b){return Promise.resolve(true)}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({profile:{},parts:{},brandPages:{}}));
</script>'''
TAIL = '''<script>document.title='GOTOTEST';setTimeout(function(){
 S.brandPages.southchip={specs:[{id:'t1',model:'SC8101',name:'SC8101规格书.pdf',attName:'SC8101规格书.pdf',spec:'同步降压',pkg:'SOP-8',url:'SC8101.pdf',type:'file',src:'南芯'}]};
 save();
 window.dispatchEvent(new MessageEvent('message',{data:{__bx:'goto-spec',brandKey:'southchip',brand:'南芯',model:'SC8101'}}));
 setTimeout(function(){
  var out={cur:cur,title:document.querySelector('.ph h2')&&document.querySelector('.ph h2').textContent.trim(),flash:!!document.querySelector('.spec-jump-flash'),rows:Array.from(document.querySelectorAll('.spec-row td b')).map(function(x){return x.textContent})};
  document.body.insertAdjacentHTML('beforeend','<pre id="TESTOUT">'+JSON.stringify(out)+'</pre>');
 },240)},50)</script>'''
path = BASE/'_wb_goto_spec.html'
path.write_text(SRC.replace('<script ', MOCK+'<script ', 1).replace('</body>', TAIL+'</body>'), encoding='utf-8')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files','--virtual-time-budget=2600','--dump-dom',path.as_uri()],capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_goto_spec_dom.txt').write_text(out, encoding='utf-8')
print('dom', len(out))
