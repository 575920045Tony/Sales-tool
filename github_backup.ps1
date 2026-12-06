#Requires -Version 5.1
<#
.SYNOPSIS
    佰祥销售工作台 —— 多文件版本备份到 GitHub

.DESCRIPTION
    把工作台页面、版本快照、桌面版工程、文档一次性备份到 GitHub。
    本机代理会拦截 github.com 的 git 协议（CONNECT 502），所以走 GitHub Git Data API。
    对比远程 tree 的 blob sha，只上传真正变化的文件，未变的沿用远程内容。

.PARAMETER Setup
    首次使用，保存加密的 GitHub Token（仅当前 Windows 用户可解密）

.PARAMETER Status
    只显示状态，不上传

.PARAMETER DryRun
    演练：列出将上传/删除的文件，不写文件也不提交

.PARAMETER Force
    即使没检测到变化也强制备份

.PARAMETER Version
    手动指定版本号，如 1.2.0（默认在上一版基础上 +1）

.PARAMETER Message
    版本说明，写入 README 版本记录

.EXAMPLE
    .\github_backup.ps1

.EXAMPLE
    .\github_backup.ps1 -Status

.EXAMPLE
    .\github_backup.ps1 -Force -Message "修复报价表排序"
#>
param(
    [switch]$Setup,
    [string]$Token = '',
    [string]$Version = '',
    [string]$Message = '',
    [switch]$Force,
    [switch]$Status,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# ---------- 配置 ----------
$WorkDir     = $PSScriptRoot
$StatePath   = Join-Path $WorkDir '.github_backup_state.json'
$ReadmePath  = Join-Path $WorkDir 'README.md'
$HtmlPath    = Join-Path $WorkDir 'index.html'
$VersionsDir = Join-Path $WorkDir 'versions'
$TokenDir    = Join-Path $env:LOCALAPPDATA 'OrgToolGitHub'
$TokenPath   = Join-Path $TokenDir 'token.dat'

$Owner   = '575920045Tony'
$Repo    = 'Sales-tool'
$Branch  = 'main'
$ApiBase = 'https://api.github.com'

# 任意层级命中的目录名一律跳过（构建产物、依赖、缓存）
$ExcludeDirs  = @('node_modules', 'dist', 'app', '.git', '.workbuddy', '.tmp', '__pycache__')
# 文件名通配符排除（本地备份、临时脚本、系统文件）
$ExcludeFiles = @('*.bak_*', '*.bak-*', '_tmp_*', '.tmp_*', '*.log', 'Thumbs.db', '.DS_Store', 'desktop.ini', '*.lnk')
# 单文件上限，超过则跳过并提示
$MaxFileMB    = 45

$StateRel = '.github_backup_state.json'

# ---------- 工具函数 ----------

function Get-FileSha256([string]$Path) {
    $alg = [Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [IO.File]::ReadAllBytes($Path)
        return ([BitConverter]::ToString($alg.ComputeHash($bytes))).Replace('-', '').ToLower()
    } finally { $alg.Dispose() }
}

# Git 的 blob 标识算法：sha1("blob " + 字节数 + NUL + 内容)，用于和远程 tree 直接比对
function Get-GitBlobSha([string]$Path) {
    $bytes = [IO.File]::ReadAllBytes($Path)
    $header = [Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)`0")
    $buf = New-Object byte[] ($header.Length + $bytes.Length)
    [Array]::Copy($header, 0, $buf, 0, $header.Length)
    [Array]::Copy($bytes, 0, $buf, $header.Length, $bytes.Length)
    $alg = [Security.Cryptography.SHA1]::Create()
    try {
        return ([BitConverter]::ToString($alg.ComputeHash($buf))).Replace('-', '').ToLower()
    } finally { $alg.Dispose() }
}

function Get-NextVersion([string]$v) {
    if ([string]::IsNullOrWhiteSpace($v)) { return '1.0.1' }
    $p = $v.TrimStart('v') -split '\.'
    if ($p.Count -lt 3) { return '1.0.1' }
    return "$($p[0]).$($p[1]).$([int]$p[2] + 1)"
}

function Read-State {
    if (-not (Test-Path $StatePath)) { return $null }
    try {
        $raw = [IO.File]::ReadAllText($StatePath, [Text.Encoding]::UTF8)
        return ($raw | ConvertFrom-Json)
    } catch { return $null }
}

function Get-TokenFromStore {
    if (-not (Test-Path $TokenPath)) { return $null }
    try {
        Add-Type -AssemblyName System.Security -ErrorAction Stop
        $enc = [IO.File]::ReadAllBytes($TokenPath)
        $plain = [Security.Cryptography.ProtectedData]::Unprotect(
            $enc, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
        return [Text.Encoding]::UTF8.GetString($plain).Trim()
    } catch {
        Write-Host '读取已保存的 Token 失败，请重新运行 -Setup' -ForegroundColor Yellow
        return $null
    }
}

function Save-TokenToStore([string]$t) {
    if (-not (Test-Path $TokenDir)) { New-Item -ItemType Directory -Force -Path $TokenDir | Out-Null }
    Add-Type -AssemblyName System.Security
    $enc = [Security.Cryptography.ProtectedData]::Protect(
        [Text.Encoding]::UTF8.GetBytes($t), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    [IO.File]::WriteAllBytes($TokenPath, $enc)
    Write-Host "Token 已加密保存: $TokenPath" -ForegroundColor Green
    Write-Host '只有当前 Windows 用户能解密，不会被提交。' -ForegroundColor DarkGray
}

# 扫描待备份文件，返回有序表：相对路径(斜杠) -> 绝对路径
function Get-BackupFiles {
    $map = [ordered]@{}
    $items = Get-ChildItem -Path $WorkDir -Recurse -File -Force
    foreach ($f in $items) {
        $rel = $f.FullName.Substring($WorkDir.Length + 1).Replace('\', '/')
        $segs = $rel.Split('/')

        $skip = $false
        if ($segs.Count -gt 1) {
            for ($i = 0; $i -lt ($segs.Count - 1); $i++) {
                $seg = $segs[$i]
                # 打包临时目录 dist_* 也一并排除，避免把 1GB+ 的 EXE 构建产物推到 GitHub
                if ($seg -like 'dist*') { $skip = $true; break }
                if ($ExcludeDirs -contains $seg) { $skip = $true; break }
            }
        }
        if (-not $skip) {
            $leaf = $segs[$segs.Count - 1]
            foreach ($pat in $ExcludeFiles) {
                if ($leaf -like $pat) { $skip = $true; break }
            }
        }
        if ($skip) { continue }

        if ($f.Length -gt ($MaxFileMB * 1MB)) {
            Write-Host ("      跳过（超过 {0}MB）: {1}" -f $MaxFileMB, $rel) -ForegroundColor DarkYellow
            continue
        }
        $map[$rel] = $f.FullName
    }
    return $map
}

# 联合哈希：所有文件路径+内容哈希，排除状态文件自身
function Get-AggHash($Files) {
    $sb = New-Object Text.StringBuilder
    foreach ($k in ($Files.Keys | Sort-Object)) {
        if ($k -eq $StateRel) { continue }
        [void]$sb.Append($k).Append(':').Append((Get-FileSha256 $Files[$k])).Append("`n")
    }
    $alg = [Security.Cryptography.SHA256]::Create()
    try {
        $hash = $alg.ComputeHash([Text.Encoding]::UTF8.GetBytes($sb.ToString()))
        return ([BitConverter]::ToString($hash)).Replace('-', '').ToLower()
    } finally { $alg.Dispose() }
}

function Invoke-GitHubApi {
    param([string]$Method, [string]$Path, $Body = $null)
    $url = "$ApiBase/repos/$Owner/$Repo$Path"
    $headers = @{
        Authorization          = "Bearer $Token"
        Accept                 = 'application/vnd.github+json'
        'X-GitHub-Api-Version' = '2022-11-28'
        'User-Agent'           = 'baixiang-backup'
    }
    $params = @{ Uri = $url; Method = $Method; Headers = $headers; TimeoutSec = 60 }
    if ($null -ne $Body) {
        $params.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 10))
        $params.ContentType = 'application/json; charset=utf-8'
    }

    for ($attempt = 1; $attempt -le 3; $attempt++) {
        try {
            return Invoke-RestMethod @params
        } catch {
            $msg = $_.Exception.Message
            if ($attempt -eq 3) { throw "GitHub API 失败 [$Method $Path]：$msg" }
            Start-Sleep -Seconds (2 * $attempt)
        }
    }
}

# 拉远程 tree，与本地逐个比 blob sha，得出需上传 / 需删除的清单
function Get-RemoteDiff($Files, [string]$HeadSha) {
    $tree = Invoke-GitHubApi -Method GET -Path "/git/trees/$HeadSha`?recursive=1"
    $remote = @{}
    foreach ($e in $tree.tree) {
        if ($e.type -eq 'blob') { $remote[$e.path] = $e.sha }
    }

    $upload = New-Object 'System.Collections.Generic.List[string]'
    foreach ($rel in $Files.Keys) {
        $local = Get-GitBlobSha $Files[$rel]
        if ($Force -or -not $remote.ContainsKey($rel) -or $remote[$rel] -ne $local) {
            $upload.Add($rel)
        }
    }

    $deleted = New-Object 'System.Collections.Generic.List[string]'
    foreach ($rp in $remote.Keys) {
        if (-not $Files.Contains($rp)) { $deleted.Add($rp) }
    }

    return @{ Upload = $upload; Deleted = $deleted }
}

# 在 README 的「版本记录」表格里插入一行（README 有多个表格，不能按"第一个表格"定位）
function Update-ReadmeVersionRow([string]$ver, [string]$date, [string]$msg) {
    $lines = [IO.File]::ReadAllLines($ReadmePath, [Text.Encoding]::UTF8)

    # 幂等：该版本已记录过就跳过，避免失败重试时重复插入
    $existPattern = '^\|\s*v' + [regex]::Escape($ver) + '\s*\|'
    foreach ($l in $lines) { if ($l -match $existPattern) { return $false } }

    $sectionAt = -1
    for ($i = 0; $i -lt $lines.Length; $i++) {
        if ($lines[$i] -match '^##\s*版本记录') { $sectionAt = $i; break }
    }
    if ($sectionAt -lt 0) { throw 'README.md 中找不到「## 版本记录」小节' }

    $sepAt = -1
    for ($i = $sectionAt; $i -lt $lines.Length; $i++) {
        if ($lines[$i] -match '^\|[\s:\-]+\|[\s:\-]+\|[\s:\-]+\|\s*$') { $sepAt = $i; break }
        if ($i -gt $sectionAt -and $lines[$i] -match '^##\s') { break }
    }
    if ($sepAt -lt 0) { throw 'README.md 版本记录里找不到表格分隔行' }

    $safeMsg = $msg -replace '\|', '/'
    $out = New-Object 'System.Collections.Generic.List[string]'
    for ($i = 0; $i -le $sepAt; $i++) { $out.Add($lines[$i]) }
    $out.Add("| v$ver | $date | $safeMsg |")
    for ($i = $sepAt + 1; $i -lt $lines.Length; $i++) { $out.Add($lines[$i]) }
    [IO.File]::WriteAllLines($ReadmePath, $out, (New-Object Text.UTF8Encoding($false)))
    return $true
}

# ---------- 主流程 ----------

if ($Setup) {
    if ([string]::IsNullOrWhiteSpace($Token)) {
        $secure = Read-Host '粘贴 GitHub Personal Access Token（需要 repo 写权限，输入时不显示）' -AsSecureString
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $Token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    Save-TokenToStore $Token
    Write-Host '配置完成。以后双击 github_backup.bat 即可备份。' -ForegroundColor Green
    exit 0
}

if ([string]::IsNullOrWhiteSpace($Token)) { $Token = $env:GITHUB_TOKEN }
if ([string]::IsNullOrWhiteSpace($Token)) { $Token = Get-TokenFromStore }

$state = Read-State
$files = Get-BackupFiles
$aggHash = Get-AggHash $files
$totalBytes = ($files.Keys | ForEach-Object { (Get-Item $files[$_]).Length } | Measure-Object -Sum).Sum
$totalMB = [math]::Round($totalBytes / 1MB, 1)

if ($Status -or [string]::IsNullOrWhiteSpace($Token)) {
    Write-Host ''
    Write-Host "  工作目录   : $WorkDir" -ForegroundColor Cyan
    Write-Host "  Token      : $(if ($Token) { '已配置' } else { '未配置（先运行 -Setup）' })"
    Write-Host "  上次版本   : $(if ($state) { 'v' + $state.lastVersion } else { '无' })"
    Write-Host "  上次备份   : $(if ($state.lastPushAt) { $state.lastPushAt } else { '无' })"
    Write-Host "  待备份文件 : $($files.Count) 个 / $totalMB MB"
    Write-Host "  当前哈希   : $($aggHash.Substring(0,12))"
    Write-Host "  是否变化   : $($aggHash -ne $state.lastAggSha)"
    Write-Host ''
    if ($Status) { exit 0 }
    if ([string]::IsNullOrWhiteSpace($Token)) { exit 1 }
}

if ($aggHash -eq $state.lastAggSha -and -not $Force) {
    Write-Host '文件没有变化，跳过备份。（-Force 可强制备份）' -ForegroundColor Yellow
    exit 0
}

$ver = if ([string]::IsNullOrWhiteSpace($Version)) { Get-NextVersion $state.lastVersion } else { $Version.TrimStart('v') }
$msg = if ([string]::IsNullOrWhiteSpace($Message)) { "版本 v$ver 自动备份" } else { $Message }
$now = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
$today = Get-Date -Format 'yyyy-MM-dd'

Write-Host ''
Write-Host "  备份版本 v$ver" -ForegroundColor Cyan

# 演练：只读远程做对比，不写任何本地文件
if ($DryRun) {
    Write-Host '  —— 演练模式（不写文件、不提交）——' -ForegroundColor Yellow
    $headSha = (Invoke-GitHubApi -Method GET -Path "/git/ref/heads/$Branch").object.sha
    $diff = Get-RemoteDiff $files $headSha
    Write-Host "  远程 HEAD  : $($headSha.Substring(0,8))"
    Write-Host "  将新增快照 : versions/v$ver.html"
    Write-Host "  上传       : $($diff.Upload.Count) 个（另有新的快照文件和 README）"
    foreach ($rel in $diff.Upload) { Write-Host "     上传 $rel" -ForegroundColor DarkGray }
    if ($diff.Deleted.Count -gt 0) {
        Write-Host "  删除       : $($diff.Deleted.Count) 个"
        foreach ($rel in $diff.Deleted) { Write-Host "     删除 $rel" -ForegroundColor DarkYellow }
    }
    Write-Host ''
    exit 0
}

Write-Host ''

# 1) 版本快照
if (-not (Test-Path $VersionsDir)) { New-Item -ItemType Directory -Force -Path $VersionsDir | Out-Null }
$snapRel = "versions/v$ver.html"
Copy-Item $HtmlPath (Join-Path $WorkDir $snapRel) -Force
Write-Host "  [1/6] 版本快照 → $snapRel" -ForegroundColor Gray

# 2) README 版本记录
$readmeBackup = [IO.File]::ReadAllBytes($ReadmePath)
try {
    $inserted = Update-ReadmeVersionRow $ver $today $msg
    if ($inserted) { Write-Host '  [2/6] README 版本记录已追加' -ForegroundColor Gray }
    else { Write-Host "  [2/6] README 已有 v$ver 记录，跳过" -ForegroundColor DarkGray }
} catch {
    [IO.File]::WriteAllBytes($ReadmePath, $readmeBackup)
    throw "更新 README 失败：$($_.Exception.Message)"
}

# 3) 重新扫描（含新快照）
$files = Get-BackupFiles
$finalAgg = Get-AggHash $files

# 4) 取远程 HEAD 并对比
Write-Host '  [3/6] 读取远程 HEAD' -ForegroundColor Gray
$headSha = (Invoke-GitHubApi -Method GET -Path "/git/ref/heads/$Branch").object.sha
$baseTree = (Invoke-GitHubApi -Method GET -Path "/git/commits/$headSha").tree.sha
$diff = Get-RemoteDiff $files $headSha
Write-Host "        HEAD=$($headSha.Substring(0,8))，需上传 $($diff.Upload.Count) 个，删除 $($diff.Deleted.Count) 个" -ForegroundColor DarkGray

if ($diff.Upload.Count -eq 0 -and $diff.Deleted.Count -eq 0) {
    Write-Host '  与远程内容一致，无需提交。' -ForegroundColor Yellow
    exit 0
}

# 5) 上传 blob → 建 tree → 建 commit
Write-Host '  [4/6] 上传文件内容' -ForegroundColor Gray
$treeEntries = New-Object 'System.Collections.Generic.List[object]'
foreach ($rel in $diff.Upload) {
    $bytes = [IO.File]::ReadAllBytes($files[$rel])
    $blob = Invoke-GitHubApi -Method POST -Path '/git/blobs' -Body @{
        content  = [Convert]::ToBase64String($bytes)
        encoding = 'base64'
    }
    $treeEntries.Add(@{ path = $rel; mode = '100644'; type = 'blob'; sha = $blob.sha })
    Write-Host ("        + {0} ({1} KB)" -f $rel, [math]::Round($bytes.Length / 1KB)) -ForegroundColor DarkGray
}
foreach ($rel in $diff.Deleted) {
    $treeEntries.Add(@{ path = $rel; mode = '100644'; type = 'blob'; sha = $null })
    Write-Host "        - $rel" -ForegroundColor DarkYellow
}

Write-Host '  [5/6] 创建提交' -ForegroundColor Gray
$tree = Invoke-GitHubApi -Method POST -Path '/git/trees' -Body @{
    base_tree = $baseTree
    tree      = $treeEntries.ToArray()
}
$commitMsg = "v$ver · $(Get-Date -Format 'yyyy-MM-dd HH:mm')`n`n$msg`n`n变更 $($diff.Upload.Count) 个文件"
$newCommit = Invoke-GitHubApi -Method POST -Path '/git/commits' -Body @{
    message = $commitMsg
    tree    = $tree.sha
    parents = @($headSha)
}

# 6) 更新分支
Write-Host '  [6/6] 更新 main 分支' -ForegroundColor Gray
Invoke-GitHubApi -Method PATCH -Path "/git/refs/heads/$Branch" -Body @{
    sha   = $newCommit.sha
    force = $false
} | Out-Null

# 7) 成功后才落盘状态；失败则下次仍会重试
$stateObj = [ordered]@{
    schema      = 3
    lastVersion = $ver
    lastSha     = (Get-GitBlobSha $HtmlPath)
    lastPushAt  = $now
    lastAggSha  = $finalAgg
}
$stateJson = $stateObj | ConvertTo-Json -Depth 4
[IO.File]::WriteAllText($StatePath, $stateJson, (New-Object Text.UTF8Encoding($false)))

Write-Host ''
Write-Host "  完成：v$ver 已备份（$($diff.Upload.Count) 个文件）" -ForegroundColor Green
Write-Host "  https://github.com/$Owner/$Repo/commit/$($newCommit.sha)" -ForegroundColor Green
Write-Host ''
