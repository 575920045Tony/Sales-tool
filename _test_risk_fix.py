import pathlib, subprocess, json
BASE = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
CHROME = r'C:/Program Files/Google/Chrome/Application/chrome.exe'
MAIN = (BASE / '佰祥销售工作台.html').read_text(encoding='utf-8')
CFG = json.load(open(r'E:/Workbuddy E/个人工作台/file/工作台/config.json', encoding='utf-8'))
S_REAL = json.loads(CFG['bx_sales_wb_v1'])

MOCK = '''<script>
window.confirm=function(){return true};
window.alert=function(){};
window.bxfs={ok:true,
 cfgGet:function(k){return localStorage.getItem(k)},
 cfgSet:function(k,v){localStorage.setItem(k,String(v))},
 docList:function(){return []},docThumb:function(){return ''},
 docRelink:function(b,n){return {name:n,brand:b,changed:false}},
 docPick:function(){return Promise.resolve({name:'x.pdf',size:1})},
 imgPick:function(){return Promise.resolve({dataUrl:''})},
 docOpen:function(){return Promise.resolve({ok:true})}};
localStorage.setItem('bx_sales_wb_v1', JSON.stringify(__S__));
</script>'''.replace('__S__', json.dumps(S_REAL, ensure_ascii=False))

TAIL = """<script>
setTimeout(function(){
 var out={};
 function wb(){return JSON.parse(localStorage.getItem('bx_sales_wb_v1'))}
 function q(s){return document.querySelector(s)}
 function txt(){return document.getElementById('work').textContent}
 function findNext(id){var a=(wb().customers||[]).filter(function(c){return c.id===id});return a.length?a[0].next:'MISSING'}
 out.today=TODAY;
 out.migratedFlag=localStorage.getItem('bx_next_sync_v2');
 out.real_huamei=findNext('c1');
 out.real_ada=findNext('c2');
 out.real_jinhonglin=findNext('kgzwjc9');
 go('stats');
 out.badge=((q('.sb-card .sb-badge')||{}).textContent||'').trim();
 out.hasEvidenceHeader=txt().indexOf('最近跟进')>=0;
 out.riskTableRows=document.querySelectorAll('.sb-table tbody tr').length;
 // 手动完成：旧 next 应推进到未来未完成日程 12-12
 S.customers=[{id:'t1',name:'测试客户',next:'2026-12-01',logs:[]}];
 S.events=[{id:'e1',date:'2026-12-09',done:false,cid:'t1',title:'旧拜访',type:'拜访'},
           {id:'e2',date:'2026-12-12',done:false,cid:'t1',title:'未来拜访',type:'拜访'}];
 save();doneEv('e1');
 out.manualNext=S.customers[0].next;
 out.manualDone=S.events[0].done;
 // 证据列：真实逾期客户 + 已完成日程 + 跟进日志
 S.customers=[{id:'r1',name:'真实客户',next:'2026-12-01',logs:[{t:'2026-12-05',x:'寄样 5pcs'}]}];
 S.events=[{id:'r2',date:'2026-12-09',done:true,cid:'r1',title:'拜访确认',type:'拜访'}];
 save();go('stats');
 out.evidenceHeader=txt().indexOf('最近跟进')>=0;
 var row=q('.sb-table tbody tr');
 out.evidenceCell=row?row.cells[4].textContent.trim():'NO_ROW';
 // 示例客户备注未清：不进预警，并显示提示
 S.customers=[{id:'d1',name:'示例测试',note:'示例数据，可直接删除',next:'2026-12-01',logs:[]}];
 S.events=[];save();go('stats');
 out.demoBadge=((q('.sb-card .sb-badge')||{}).textContent||'').trim();
 out.demoHint=txt().indexOf('个示例客户（备注未清除）未纳入预警')>=0;
 out.demoRows=document.querySelectorAll('.sb-table tbody tr').length;
 document.body.insertAdjacentHTML('beforeend','<pre id=TESTOUT>'+JSON.stringify(out)+'</pre>');
},900)</script>"""

p = BASE / '_wb_risk_fix.html'
p.write_text(MAIN.replace('<script ', MOCK + '<script ', 1).replace('</body>', TAIL + '</body>'), encoding='utf-8')
out = subprocess.run([CHROME, '--headless', '--disable-gpu', '--no-sandbox', '--allow-file-access-from-files',
                      '--virtual-time-budget=7000', '--dump-dom', p.as_uri()],
                     capture_output=True, text=True, encoding='utf-8', errors='replace').stdout
(BASE / '_wb_risk_fix_dom.txt').write_text(out, encoding='utf-8')
i = out.rfind('<pre id="TESTOUT">')
if i < 0:
    i = out.rfind('<pre id=TESTOUT>')
body = out[i + len('<pre id="TESTOUT">'):out.rfind('</pre>')] if i >= 0 else 'NONE'
print('risk_fix', body[:3000])
