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
 var out={};
 function q(s){return document.querySelector(s)}
 function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
 go('stats');
 setTimeout(function(){
  out.cards=qa('.sb .sb-card').length;
  out.cardAnim=qa('.sb .sb-card').map(function(c){return c.style.animationDelay}).slice(0,4).join(',');
  out.kpis=qa('.sb .sb-kpi-value').map(function(e){return e.textContent.trim()});
  out.bars=qa('.sb-bar-fill').length;
  out.barAnim=qa('.sb-bar-fill').every(function(b){return getComputedStyle(b).animationName==='sbBarIn'});
  out.trendBars=qa('.tr-bar').length;
  out.trendTips=qa('.tr-bar').map(function(b){return b.getAttribute('data-tip')}).slice(0,2);
  out.trendAnim=qa('.tr-bar').length?getComputedStyle(q('.tr-bar')).animationName:'';
  out.segs=qa('.dd-seg').length;
  // 光斑跟随
  var c0=q('.sb .sb-card');
  c0.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:400,clientY:200}));
  out.glow=!!c0.style.getPropertyValue('--mx');
  // 圆环联动
  if(out.segs){ddHover(0,1);out.ddHoverFont=q('.dd-num').getAttribute('font-size');out.ddHoverFilter=!!q('.dd-seg').style.filter;ddHover(0,0);out.ddResetFont=q('.dd-num').getAttribute('font-size')}
  // 趋势柱提示
  if(out.trendBars){var b=q('.tr-bar');b.dispatchEvent(new MouseEvent('mouseenter',{bubbles:true,clientX:500,clientY:300}));
   out.tipOn=!!q('#sbTip.on');out.tipText=(q('#sbTip')||{}).textContent||'';
   b.dispatchEvent(new MouseEvent('mouseleave',{bubbles:true}));out.tipOff=!q('#sbTip.on')}
  // 筛选切换后数字动画是否重复触发且归位
  dashSet('range','6');
  setTimeout(function(){out.afterFilter=qa('.sb .sb-kpi-value').map(function(e){return e.textContent.trim()});
   document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>')},1200);
 },1200);
},700)</script>"""

p = BASE / '_wb_stats_motion.html'
p.write_text(MAIN.replace('<script ', MOCK + '<script ', 1).replace('</body>', TAIL + '</body>'), encoding='utf-8')
out = subprocess.run([CHROME, '--headless', '--disable-gpu', '--no-sandbox', '--allow-file-access-from-files',
                      '--virtual-time-budget=9000', '--dump-dom', p.as_uri()],
                     capture_output=True, text=True, encoding='utf-8', errors='replace').stdout
(BASE / '_wb_stats_motion_dom.txt').write_text(out, encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0:
    i = out.rfind('<pre id=TESTOUT>')
body = out[i + len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i >= 0 else 'NONE'
print('stats_motion', body[:3000])
