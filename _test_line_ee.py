import pathlib, subprocess
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
MAIN = (BASE / '佰祥销售工作台.html').read_text(encoding='utf-8')
MOCK = '''<script>
window.confirm=function(){return true};window.alert=function(){};
window.bxfs={ok:true,cfgGet:function(k){return localStorage.getItem(k)},cfgSet:function(k,v){localStorage.setItem(k,String(v))},
 docList:function(){return []},docThumb:function(){return ''},docRelink:function(b,n){return {name:n,brand:b,changed:false}},
 docPick:function(){return Promise.resolve({name:'x.pdf',size:1})},imgPick:function(){return Promise.resolve({dataUrl:''})},
 docOpen:function(){return Promise.resolve({ok:true})}};
</script>'''
TAIL = """<script>
setTimeout(function(){
 var out={},k='crmicro';
 function q(s){return document.querySelector(s)}
 function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
 S.brandPages=S.brandPages||{};S.brandPages[k]=S.brandPages[k]||{};
 S.brandPages[k].blocks=[{id:'b1',name:'同步降压框图',url:'a.pdf',type:'file'},{id:'b2',name:'升降压框图',url:'b.pdf',type:'file'},{id:'b3',name:'充电管理框图',url:'c.pdf',type:'file'}];
 go('line:'+k);
 setTimeout(function(){
  out.eeCards=qa('.ee-grid .ee-card').length;
  out.eeDelay=qa('.ee-grid .ee-card').map(function(c){return c.style.animationDelay}).join(',');
  out.eeAnim=qa('.ee-grid .ee-card').length?getComputedStyle(q('.ee-grid .ee-card')).animationName:'';
  out.thumbTrans=getComputedStyle(q('.ee-thumb img')||document.body).transitionProperty;
  document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
 },1100);
},700)</script>"""
p = BASE / '_wb_line_motion2.html'
p.write_text(MAIN.replace('<script ', MOCK + '<script ', 1).replace('</body>', TAIL + '</body>'), encoding='utf-8')
out = subprocess.run([CHROME, '--headless', '--disable-gpu', '--no-sandbox', '--allow-file-access-from-files',
                      '--virtual-time-budget=8000', '--dump-dom', p.as_uri()],
                     capture_output=True, text=True, encoding='utf-8', errors='replace').stdout
i = out.rfind('<pre id="TESTOUT">')
body = out[i + len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i >= 0 else 'NONE'
print('line_motion2', body[:2000])
