import os, subprocess, re, json, pathlib
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
SRC = (BASE/'佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.bxfs={ok:true,cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,v)},docList:function(b){return []},docThumb:function(b,n){return ''},docPick:function(b){return Promise.resolve({name:'SY8205C datasheet.pdf',size:12345})},imgPick:function(){return Promise.resolve(null)},docOpen:function(a,b){window.__opened=[a,b];return Promise.resolve(true)}};
localStorage.setItem('bx_sales_wb_v1',JSON.stringify({profile:{},parts:{},brandPages:{}}));
</script>
'''
TAIL = {
'view': "<script>setTimeout(function(){go('line:nationz')},50)</script>",
'sync': """<script>setTimeout(function(){window.dispatchEvent(new MessageEvent('message',{data:{__bx:'model-sync',items:[{brandKey:'crmicro',brandName:'华润微',model:'CRSS025N10',spec:'100V 25mΩ',pkg:'TO-252'},{brandKey:'southchip',brandName:'南芯',model:'SC8101',spec:'同步降压',pkg:'SOP-8'}]}}));setTimeout(function(){go('line:crmicro')},80)},30)</script>""",
'save': """<script>window.__d=[];window.onerror=function(m){window.__d.push('ERR:'+m)};setTimeout(function(){window.__d.push('A');go('line:southchip');setTimeout(function(){window.__d.push('B');openLineEdit('southchip');setTimeout(function(){window.__d.push('C');addSpecRow('southchip');uploadSpec('southchip',0);setTimeout(function(){window.__d.push('D');var f=document.getElementById('linePageForm');window.__d.push('modelAfterUpload='+(specDraft[0]&&specDraft[0].model));if(f&&f.querySelector('[name=specs_model_0]'))f.querySelector('[name=specs_model_0]').value='SC8101';if(f&&f.querySelector('[name=specs_attname_0]'))f.querySelector('[name=specs_attname_0]').value='SC8101规格书.pdf';commitLinePage('southchip');window.__d.push('E');setTimeout(function(){openLineEdit('southchip');setTimeout(function(){var f2=document.getElementById('linePageForm');if(f2&&f2.querySelector('[name=specs_model_0]'))f2.querySelector('[name=specs_model_0]').value='SC8101-NEW';if(f2&&f2.querySelector('[name=specs_attname_0]'))f2.querySelector('[name=specs_attname_0]').value='SC8101新版规格书.pdf';confirmSpecRow('southchip',0);window.__d.push('F')},80)},80)},300)},80)},50)},20);setTimeout(function(){document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify({d:window.__d,link:localStorage.getItem('bx_model_link_v1'),renamed:localStorage.getItem('bx_model_renamed_v1'),S:localStorage.getItem('bx_sales_wb_v1')})+'</pre>')},2400)</script>""",
}
TAIL['detail'] = """<script>setTimeout(function(){
 S.brandPages.southchip={specs:[{id:'t1',model:'SC8101',name:'SC8101规格书.pdf',attName:'SC8101规格书.pdf',spec:'同步降压 4.5-36V',pkg:'SOP-8',cat:'DC-DC',mpq:'3000 pcs/盘',desc:'高效同步降压',url:'SC8101.pdf',type:'file',src:'南芯',size:12345}]};
 save();go('line:southchip');
 setTimeout(function(){
  var tr=document.querySelector('.spec-row');tr.querySelector('td').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
  var dlg=document.querySelector('.dlg.wide'),out={opened:!!dlg};
  if(dlg){
   out.labels=Array.from(dlg.querySelectorAll('.fd span')).map(function(x){return x.textContent});
   out.heads=Array.from(document.querySelectorAll('.spec-table th')).map(function(x){return x.textContent.trim()});
   out.tools=document.querySelectorAll('.spec-tools button').length;
   out.att=dlg.querySelector('.spec-detail-att').textContent;
   dlg.querySelector('[name=model]').value='SC8101-NEW';dlg.querySelector('[name=mpq]').value='2500 pcs/盘';
   dlg.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
   out.saved=S.brandPages.southchip.specs[0];out.link=modelLink.items['southchip|SC8101-NEW'];
  }
  document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
 },100)},30)</script>"""
TAIL['del'] = """<script>setTimeout(function(){
 S.brandPages.southchip={specs:[{id:'t1',model:'SC8101',name:'SC8101规格书.pdf',attName:'SC8101规格书.pdf',url:'SC8101.pdf',type:'file',src:'南芯',size:12345}]};
 upsertModelLink({brandKey:'southchip',brandName:'南芯',model:'SC8101',attName:'SC8101规格书.pdf',attachment:{name:'SC8101规格书.pdf',url:'SC8101.pdf',src:'南芯'}});
 save();writeModelLink();go('line:southchip');
 setTimeout(function(){window.confirm=function(){return true};delSpecRow('southchip',0);
  document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify({n:S.brandPages.southchip.specs.length,link:!!modelLink.items['southchip|SC8101']})+'</pre>');
 },100)},30)</script>"""
TAIL['editdetail'] = """<script>setTimeout(function(){
 S.brandPages.southchip={specs:[{id:'t1',model:'SC8101',spec:'同步降压',pkg:'SOP-8',url:'SC8101.pdf',src:'南芯'}]};
 save();go('line:southchip');openLineEdit('southchip');
 setTimeout(function(){
  var heads=Array.from(document.querySelectorAll('.spec-table th')).map(function(x){return x.textContent.trim()});
  var tr=document.querySelector('.spec-row');tr.querySelector('td').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
  document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify({heads:heads,opened:!!document.querySelector('.dlg'),tools:document.querySelectorAll('.spec-tools button').length})+'</pre>');
 },120)},40)</script>"""
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
for name, tail in TAIL.items():
    path = BASE/('_wb_spec_'+name+'.html')
    html = SRC.replace('<script ', MOCK+'<script ', 1).replace('</body>', tail+'</body>')
    path.write_text(html, encoding='utf-8')
    out = subprocess.run([CHROME,'--headless','--disable-gpu','--no-sandbox','--allow-file-access-from-files','--virtual-time-budget=3500','--dump-dom',path.as_uri()],capture_output=True,text=True,encoding='utf-8',errors='replace').stdout
    (BASE/('_wb_spec_'+name+'_dom.txt')).write_text(out,encoding='utf-8')
    print(name, 'chars', len(out), 'NationFound', 'Nation' in out, 'SpecHeaders', out.count('主要参数'), 'TESTOUT', 'TESTOUT' in out)
