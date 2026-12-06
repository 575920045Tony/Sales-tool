import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
MAIN = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.bxfs={ok:true,cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},docList:function(b){return []},docThumb:function(b,n){return ''},docRelink:function(){return false},docPick:function(){return Promise.resolve(null)},imgPick:function(){return Promise.resolve(null)},docOpen:function(){return Promise.resolve(false)}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({profile:{},parts:{},customers:[],events:[],brandPages:{southchip:{specs:[{id:'s1',model:'SC8101',name:'SC8101.pdf',attName:'SC8101',url:'SC8101.pdf',src:'南芯'}]}}}));
localStorage.setItem('bx_model_refs_v1',JSON.stringify({items:[{brand:'南芯',model:'SC8101',type:'物料',owner:'测试项目 · 测试产品',date:'',note:'',extra:'',bookId:'bk1',bookName:'测试账',projectId:'pr1',productId:'pd1',bizKind:'project',bizId:'pd1'}]}));
</script>
'''
TAIL = '''<script>setTimeout(function(){
 var out={};
 go('calendar');
 var btns=Array.from(document.querySelectorAll('.ph-act .cal-act'));
 out.btnTexts=btns.map(function(b){return b.textContent.trim()});
 out.btnWidths=btns.map(function(b){return Math.round(b.getBoundingClientRect().width)});
 out.btnClasses=btns.map(function(b){return b.className});
 go('line:southchip');
 openSpecDetail('southchip',0);
 var item=document.querySelector('.rel-item');
 out.hasRelItem=!!item;out.relTitle=document.querySelector('.spec-detail-rel .rel-h').textContent.replace(/\\s+/g,' ').trim();
 var fake={addEventListener:function(){},contentWindow:{postMessage:function(d){window.__sent=d}}};
 var orig=document.getElementById.bind(document);
 document.getElementById=function(id){return id==='custFrame'?fake:orig(id)};
 go=function(){};
 if(item)gotoSpecRel(item);
 setTimeout(function(){
  out.sent=window.__sent||null;
  document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
 },900);
},300)</script>'''
p = BASE/'_wb_rel_parent.html'
p.write_text(MAIN.replace('<script ',MOCK+'<script ',1).replace('</body>',TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([r'C:/Program Files/Google/Chrome/Application/chrome.exe','--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=4000','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_rel_parent_dom.txt').write_text(out,encoding='utf-8')
i=out.rfind('<pre id="TESTOUT">')
print('rel_parent', out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')][:1400] if i>=0 else 'NONE')
