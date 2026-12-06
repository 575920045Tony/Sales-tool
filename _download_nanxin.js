const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const listing = JSON.parse(fs.readFileSync(path.join(__dirname, '_wd_app_files.json'), 'utf8'));
const files = (listing.files || []).filter(f => f.path && f.path.indexOf('应用框图/南芯/') === 0 && f.type === 'file');
const targetDir = 'E:/Workbuddy E/个人工作台/file/产品线资料/南芯';
fs.mkdirSync(targetDir, { recursive: true });

const results = [];
for (let i = 0; i < files.length; i++) {
  const f = files[i];
  const target = path.join(targetDir, f.file_name);
  if (fs.existsSync(target) && fs.statSync(target).size === f.file_size) {
    console.log(`[${i + 1}/${files.length}] 已存在，跳过：${f.file_name}`);
    results.push({ name: f.file_name, size: f.file_size, target });
    continue;
  }
  try {
    const raw = cp.execFileSync('wecom-cli.cmd', ['disk', 'files', 'download', '--json', JSON.stringify({ file_id: f.id })], {
      encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, shell: true, windowsHide: true
    });
    const out = JSON.parse(raw);
    const src = String(out.file_path || '').replace(/^\\\\\?\\/, '');
    if (!src || !fs.existsSync(src)) throw new Error('下载未返回有效本地路径');
    fs.copyFileSync(src, target);
    const st = fs.statSync(target);
    console.log(`[${i + 1}/${files.length}] 已下载：${f.file_name} (${st.size} 字节)`);
    results.push({ name: f.file_name, size: st.size, target });
  } catch (e) {
    console.error(`[${i + 1}/${files.length}] 失败：${f.file_name} - ${e.message}`);
    process.exitCode = 1;
  }
}
fs.writeFileSync(path.join(__dirname, '_wd_download_results.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('完成，成功', results.length, '/', files.length);
