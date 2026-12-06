import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
MAIN = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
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
 function linkAtt(){try{return JSON.parse(localStorage.getItem('bx_model_link_v1')).items['southchip|SC8101'].attachment||null}catch(e){return 'ERR:'+e.message}}
 function row(){try{var x=JSON.parse(localStorage.getItem('bx_sales_wb_v1')).brandPages.southchip.specs[0];return {url:x.url,attName:x.attName}}catch(e){return 'ERR:'+e.message}}
 go('line:southchip');
 setTimeout(function(){
  openSpecDetail('southchip',0);
  out.initial=btns();out.linkInitial=linkAtt();
  replaceSpecDetailAtt();
  setTimeout(function(){
   out.afterReplace=btns();out.rowReplace=row();out.linkReplace=linkAtt();
   deleteSpecDetailAtt();
   setTimeout(function(){
    out.afterDelete=btns();out.rowDelete=row();out.linkDelete=linkAtt();
    document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
   },260);
  },260);
 },160);
},40)</script>"""
p = BASE/'_wb_spec_attops.html'
p.write_text(MAIN.replace('<script ', MOCK+'<script ',1).replace('</body>', TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=5000','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_spec_attops_dom.txt').write_text(out,encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0: i = out.rfind('<pre id=TESTOUT>')
body = out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i>=0 else 'NONE'
print('spec_attops', body[:1200])
