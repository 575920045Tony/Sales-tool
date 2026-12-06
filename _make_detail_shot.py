from pathlib import Path
b = Path(r'D:/Program Files (x86)/Tencent/workbuddy/spaces/2026_11_29_00-14-06')
s = (b/'_wb_spec_detail.html').read_text(encoding='utf-8')
t = s.rfind('<script>setTimeout(function(){')
e = s.rfind('</script>')
tail = '''<script>setTimeout(function(){
 S.brandPages.southchip={specs:[{id:'t1',model:'SC8101',name:'SC8101规格书.pdf',attName:'SC8101规格书.pdf',spec:'同步降压 4.5-36V',pkg:'SOP-8',cat:'DC-DC',mpq:'3000 pcs/盘',desc:'高效同步降压应用',url:'SC8101.pdf',type:'file',src:'南芯',size:12345}]};
 save();go('line:southchip');setTimeout(function(){openSpecDetail('southchip',0)},140)},40)</script>'''
(b/'_wb_spec_detail_shot.html').write_text(s[:t]+tail+s[e+9:], encoding='utf-8')
print('SHOT_SRC_OK')
