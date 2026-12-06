import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
MAIN = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.__errs=[];window.onerror=function(m,s,l,c,e){window.__errs.push(m+' @'+l+':'+c+' STACK:'+(e&&e.stack||''));return false};
window.confirm=function(){return true};
window.bxfs={ok:true,cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},docList:function(b){return []},docThumb:function(b,n){return ''},docPick:function(b){return Promise.resolve({name:'SC8102_NEW.pdf',size:22222})},imgPick:function(){return Promise.resolve(null)},docOpen:function(a,b){return Promise.resolve(true)}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({profile:{},parts:{},customers:[],events:[],brandPages:{
 southchip:{specs:[{id:'t1',model:'SC8101',name:'SC8101.pdf',attName:'SC8101.pdf',spec:'同步降压',pkg:'SOP-8',cat:'DC-DC',mpq:'3000 pcs/盘',desc:'高效',url:'SC8101.pdf',type:'file',src:'南芯',size:12345}]}
}}));
</script>
'''
TAIL = """<script>setTimeout(function(){
 var out={};
 function btns(){return Array.from(document.querySelectorAll('.spec-detail-att button')).map(function(x){return x.textContent.trim()})}
 go('line:southchip');
 setTimeout(function(){
  openSpecDetail('southchip',0);
  out.initial=btns();out.ctx=JSON.stringify(specDetailCtx);out.fn=typeof deleteSpecDetailAtt;out.confirm=window.confirm('x');out.cur=cur;
  try{deleteSpecDetailAtt()}catch(e){out.thrown=e.message+' | '+e.stack}
  setTimeout(function(){
   out.after=btns();out.errs=window.__errs;out.curAfter=cur;out.mask=document.getElementById('mask').className;out.attHTML=document.querySelector('.spec-detail-att')?document.querySelector('.spec-detail-att').innerHTML.slice(0,500):'NOATT';out.rowurl=specRowAt('southchip',0).url;out.ctxAfter=JSON.stringify(specDetailCtx);
   out.row=JSON.parse(localStorage.getItem('bx_sales_wb_v1')).brandPages.southchip.specs[0];
   document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
  },300);
 },160);
},40)</script>"""
p = BASE/'_wb_del_debug.html'
p.write_text(MAIN.replace('<script ', MOCK+'<script ',1).replace('</body>', TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=4000','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_del_debug_dom.txt').write_text(out,encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0: i = out.rfind('<pre id=TESTOUT>')
body = out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i>=0 else 'NONE'
print('del_debug', body[:2000])
