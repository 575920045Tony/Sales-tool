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
 customers:[{id:'c1',name:'测试客户A',ind:'充电类',contact:'张三',phone:'13800000000',phase:'送样中',est:20,next:'',note:'',
  lines:['南芯'],projects:[],logs:[],introSite:'www.example.com',introText:'原介绍',
  custDocs:[{id:'d1',name:'资料A',cat:'规格书',spec:'',pkg:'',note:'',attName:'资料A',url:'A.pdf',type:'file',src:'客户资料',size:1}]}],
 brandPages:{}}));
</script>
'''
TAIL = """<script>
setTimeout(function(){
 var out={},errs=[];
 window.onerror=function(m,s,l,c){errs.push(m+' @'+l);return false};
 function cust(){return JSON.parse(localStorage.getItem('bx_sales_wb_v1')).customers[0]}
 function q(s){return document.querySelector(s)}
 function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
 go('customers');
 out.cardButtons=qa('.cust-module .cm-h .btn').map(function(b){return b.textContent});
 out.introHint=q('.cust-intro')?q('.cust-intro').textContent:'';
 out.hintGone=!q('.cust-doc-hint');
 editCust('c1');
 var f=document.getElementById('df');
 out.formLabels=f.textContent.indexOf('官网链接')>=0&&f.textContent.indexOf('文字介绍')>=0;
 var site=q('[name="introSite"]'),txt=q('[name="introText"]');
 out.formValues=site?[site.value,txt.value]:[];
 if(site)site.value='https://www.new.com';
 if(txt)txt.value='新介绍内容';
 f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
 out.saved=[cust().introSite,cust().introText];
 out.cardSite=q('.cust-intro a')?q('.cust-intro a').textContent:'';
 closeDlg();
 var grid=q('.cust-doc-grid');
 grid.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));
 out.gridBlankOpened=!!q('.dlg');
 out.detailButtons=qa('.dlg-f .btn').map(function(b){return b.textContent});
 out.detailTitle=q('.dlg-h')?q('.dlg-h h3').textContent:'';
 closeDlg();
 var card=q('.cust-doc-grid .ee-card');
 if(card)card.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));
 out.cardDblNoDetail=!q('.dlg');
 out.errs=errs;
 document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
},900)</script>"""
p = BASE/'_wb_cust_entry.html'
p.write_text(MAIN.replace('<script ', MOCK+'<script ',1).replace('</body>', TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=4000','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_cust_entry_dom.txt').write_text(out,encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0: i = out.rfind('<pre id=TESTOUT>')
body = out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i>=0 else 'NONE'
print('cust_entry', body[:4000])
