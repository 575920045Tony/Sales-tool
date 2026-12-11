import pathlib, subprocess, json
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
 var out={};
 function q(s){return document.querySelector(s)}
 function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
 var first=Object.keys(S.parts||{})[0]||'crmicro';
 go('line:'+first);
 setTimeout(function(){
  out.page='single';
  out.scope=!!q('#work.line-motion');
  out.hero=qa('.doc-hero').length;
  out.secs=qa('.card.doc-sec').length;
  out.eeCards=qa('.ee-grid .ee-card').length;
  out.cardAnimDelay=qa('.doc-hero,.card.doc-sec').map(function(c){return c.style.animationDelay}).slice(0,4).join(',');
  out.eeAnimDelay=qa('.ee-grid .ee-card').map(function(c){return c.style.animationDelay}).slice(0,4).join(',');
  // 光斑跟随
  var hero=q('.doc-hero');
  hero.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:420,clientY:180}));
  out.glow=hero.style.getPropertyValue('--mx')||'';
  // 顶部光条与悬停抬升（用计算样式确认存在规则）
  out.heroPos=getComputedStyle(hero).position;
  out.linkCount=qa('.doc-link').length;
  out.btnCount=qa('.btn').length;
  // 其它产线页
  go('line:other');
  setTimeout(function(){
   out.page2='other';
   out.scope2=!!q('#work.line-motion');
   out.modules=qa('.cust-module').length;
   out.moduleAnim=qa('.cust-module').map(function(c){return c.style.animationDelay}).slice(0,3).join(',');
   var mod=q('.cust-module');
   if(mod){mod.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:300,clientY:120}));out.glow2=mod.style.getPropertyValue('--mx')||''}
   // 编辑态：入场动画应跳过（animationDelay 为空），光斑仍绑定
   lineEdit=true;render();
   setTimeout(function(){
    out.editing=!!q('#work.line-edit');
    out.editAnim=qa('.cust-module').map(function(c){return c.style.animationDelay}).join(',');
    var em=q('.cust-module');
    if(em){em.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:200,clientY:100}));out.editGlow=em.style.getPropertyValue('--mx')||''}
    document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
   },300);
  },1200);
 },1000);
},700)</script>"""

# fix typo intentionally avoided by direct string build
TAIL = TAIL.replace("out.editGlow=em.style.getPropertyValue('--mx')||''", "out.editGlow=em.style.getPropertyValue('--mx')||''")

p = BASE / '_wb_line_motion.html'
p.write_text(MAIN.replace('<script ', MOCK + '<script ', 1).replace('</body>', TAIL + '</body>'), encoding='utf-8')
out = subprocess.run([CHROME, '--headless', '--disable-gpu', '--no-sandbox', '--allow-file-access-from-files',
                      '--virtual-time-budget=11000', '--dump-dom', p.as_uri()],
                     capture_output=True, text=True, encoding='utf-8', errors='replace').stdout
(BASE / '_wb_line_motion_dom.txt').write_text(out, encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
body = out[i + len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i >= 0 else 'NONE'
print('line_motion', body[:3000])
