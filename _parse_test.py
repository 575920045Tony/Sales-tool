import json, pathlib
p = pathlib.Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06/_wb_spec_save_dom.txt')
s = p.read_text(encoding='utf-8')
needle = '<pre id="TESTOUT">'
starts = []
pos = 0
while True:
    i = s.find(needle, pos)
    if i < 0: break
    starts.append(i); pos = i + 1
print('starts', starts)
for i in starts:
    print('---', repr(s[i:i+80]))
if len(starts) >= 1:
    i = starts[-1] + len(needle)
    j = s.rfind('</pre>')
    raw = s[i:j].strip()
    print('rawlen', len(raw), repr(raw[:80]))
    d = json.loads(raw)
    print('DIAG', d['d'])
    link = json.loads(d['link'])
    print('LINKKEYS', list(link['items'].keys()))
    print('SOUTH', json.dumps(link['items'].get('southchip|SY8205C'), ensure_ascii=False)[:700])
    st = json.loads(d['S'])
    print('SPECS', json.dumps(st['brandPages']['southchip']['specs'], ensure_ascii=False)[:500])
