import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
MAIN = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.confirm=function(){return true};
window.bxfs={ok:true,
 cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},
 docList:function(b){return []},docThumb:function(b,n){return ''},
 docRelink:function(b,n){return n==='CUST_OLD.pdf'?{name:'CUST_NEW.pdf',brand:b,changed:true}:{name:n,brand:b,changed:false}},
 docPick:function(b){return Promise.resolve({name:'C1_REPLACED.pdf',size:999})},imgPick:function(){return Promise.resolve(null)},
 docOpen:function(b,n){return Promise.resolve({ok:true,name:'C1_OPENED.pdf'})}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({
 profile:{},parts:{},events:[],
 customers:[
  {id:'c1',name:'测试客户A',ind:'充电类',contact:'张工',phone:'',lines:['南芯'],phase:'送样中',est:20,next:'',note:'',
   introSite:'www.test-a.com',introText:'主营快充产品',projects:[],logs:[],
   custDocs:[{id:'d1',name:'C1规格书',cat:'规格书',spec:'65W',pkg:'SOP-8',note:'',attName:'C1规格书',url:'C1.pdf',src:'客户资料',size:100}]},
  {id:'c2',name:'测试客户B',ind:'小家电',contact:'',phone:'',lines:[],phase:'初步接触',est:0,next:'',note:'',
   introSite:'',introText:'',projects:[],logs:[],
   custDocs:[{id:'d2',name:'B资料',cat:'方案',spec:'',pkg:'',note:'',attName:'B资料',url:'CUST_OLD.pdf',src:'客户资料',size:100}]}
 ],
 brandPages:{southchip:{specs:[{id:'s1',model:'SC8101',name:'SPEC.pdf',attName:'SPEC',url:'SPEC.pdf',src:'南芯'}]}}
}));
localStorage.setItem('bx_model_link_v1',JSON.stringify({items:{
 'southchip|SC8101':{brandKey:'southchip',brandName:'南芯',model:'SC8101',attachment:{url:'SPEC.pdf',name:'SPEC',src:'南芯'}}
}}));
</script>
'''
TAIL = """<script>
setTimeout(function(){
 var out={};
 function wb(){return JSON.parse(localStorage.getItem('bx_sales_wb_v1'))}
 function lk(){return JSON.parse(localStorage.getItem('bx_model_link_v1'))}
 function cust(id){return wb().customers.find(function(c){return c.id===id})}
 function docs(id){return cust(id).custDocs||[]}
 function submit(){var f=document.getElementById('df');if(f)f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))}
 function setv(n,v){var e=document.querySelector('[name="'+n+'"]');if(e)e.value=v}
 out.relinked = docs('c2')[0].url;
 out.brandBefore = JSON.stringify(wb().brandPages.southchip.specs[0]);
 out.modelBefore = JSON.stringify(lk().items['southchip|SC8101'].attachment);
 go('customers');
 var html=document.getElementById('work').innerHTML;
 out.pageHasIntro = html.indexOf('官网链接')>=0 && html.indexOf('文字介绍')>=0;
 out.pageHasDoc = html.indexOf('C1规格书')>=0 && html.indexOf('客户资料')>=0;
 out.pageIndependentHint = html.indexOf('不与产品线规格书')>=0;
 openCustDocDetail('c1',0);
 var att=document.querySelector('.spec-detail-att');
 out.detailBtns={open:att && att.textContent.indexOf('打开')>=0, replace:att && att.textContent.indexOf('替换')>=0, del:att && att.textContent.indexOf('删除')>=0};

 setTimeout(function(){
  setv('name','C1规格书改');setv('spec','100W');setv('pkg','QFN-32');setv('attName','C1附件改');submit();
  out.savedRow = docs('c1')[0];
  openCustDocDetail('c1',0);
  setTimeout(function(){
   openCustDocAtt();
   setTimeout(function(){
    out.openedUrl = docs('c1')[0].url;
    openCustDocDetail('c1',0);
    setTimeout(function(){
     replaceCustDocAtt();
     setTimeout(function(){
      out.replacedUrl = docs('c1')[0].url;
      out.replacedAtt = docs('c1')[0].attName;
      openCustDocDetail('c1',0);
      setTimeout(function(){
       deleteCustDocAtt();
       setTimeout(function(){
        out.deletedUrl = docs('c1')[0].url || '';
        editCustIntro('c1');
        setTimeout(function(){
         setv('introSite','https://new.test-a.com');setv('introText','新版文字介绍');submit();
         out.introSite = cust('c1').introSite;
         out.introText = cust('c1').introText;
         var before=docs('c1').length; addCustDoc('c1');
         out.added=docs('c1').length===before+1;
         delCustDoc('c1',docs('c1').length-1);
         out.deleted=docs('c1').length===before;
         out.brandAfter = JSON.stringify(wb().brandPages.southchip.specs[0]);
         out.modelAfter = JSON.stringify(lk().items['southchip|SC8101'].attachment);
         out.brandUnchanged = out.brandBefore===out.brandAfter;
         out.modelUnchanged = out.modelBefore===out.modelAfter;
         document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
        },80);
       },80);
      },80);
     },80);
    },80);
   },80);
  },80);
 },80);
},900)</script>"""
p = BASE/'_wb_customer_module.html'
p.write_text(MAIN.replace('<script ', MOCK+'<script ',1).replace('</body>', TAIL+'</body>'), encoding='utf-8')
out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files',
                      '--virtual-time-budget=5000','--dump-dom',p.as_uri()],
                     capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
(BASE/'_wb_customer_module_dom.txt').write_text(out,encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0: i = out.rfind('<pre id=TESTOUT>')
body = out[i+len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i>=0 else 'NONE'
print('customer_module', body[:3000])
