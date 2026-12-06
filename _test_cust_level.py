import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
MAIN = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.confirm=function(){return true};
window.bxfs={ok:true,cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},
 docList:function(){return []},docThumb:function(){return ''},docRelink:function(b,n){return {name:n,changed:false}},
 docPick:function(){return Promise.resolve({name:'X.pdf',size:1})},imgPick:function(){return Promise.resolve(null)},
 docOpen:function(){return Promise.resolve(true)}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({profile:{},parts:{},events:[],
 customers:[{id:'c1',name:'测试客户A',ind:'充电类',contact:'',phone:'',phase:'送样中',est:20,next:'',note:'',
  lines:['南芯'],projects:[],logs:[],custDocs:[]}],
 brandPages:{}}));
</script>
'''
TAIL = """<script>
setTimeout(function(){
 var out={};
 function wb(){return JSON.parse(localStorage.getItem('bx_sales_wb_v1'))}
 function cust(){return wb().customers[0]}
 function q(s){return document.querySelector(s)}
 function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
 go('customers');
 out.cardBadge=q('.cust-module .bd')?q('.cust-module .bd').textContent:'';
 out.oldPhase=cust().phase;
 editCust('c1');
 var f=document.getElementById('df');
 out.formHasOldLabel=f.textContent.indexOf('当前阶段')>=0;
 out.formHasNewLabel=f.textContent.indexOf('客户等级')>=0;
 var sel=q('[name="level"]');
 out.options=sel?qa('[name="level"] option').map(function(o){return o.textContent}):[];
 out.selected=sel?sel.value:'';
 if(sel)sel.value='核心客户';
 f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
 out.savedLevel=cust().level;
 out.phaseUntouched=cust().phase;
 out.cardBadgeAfter=q('.cust-module .bd')?q('.cust-module .bd').textContent:'';
 openCust('c1');
 out.detailHasLevel=(document.querySelector('.dlg-b')||{}).textContent?document.querySelector('.dlg-b').textContent.indexOf('核心客户')>=0:false;
 out.detailBtn=qa('.dlg-f .btn').map(function(b){return b.textContent}).indexOf('改等级')>=0;
 closeDlg();
 chgPhase('c1');
 out.chgTitle=q('.dlg-h')?q('.dlg-h').textContent:'';
 out.chgOptions=qa('[name="level"] option').map(function(o){return o.textContent});
 var sel2=q('[name="level"]');if(sel2)sel2.value='潜力客户';
 document.getElementById('df').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
 out.changedLevel=cust().level;
 go('stats');
 out.statsTitle=qa('.card h3').map(function(h){return h.textContent}).join('|');
 document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
},900)</script>"""
p = BASE/'_wb_cust_level.html'
p.write_text(MAIN.replace('<script ', MOCK+'<script ',1).replace('</body>', TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=4000','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_cust_level_dom.txt').write_text(out,encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0: i = out.rfind('<pre id=TESTOUT>')
body = out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i>=0 else 'NONE'
print('cust_level', body[:3000])
