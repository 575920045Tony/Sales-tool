#Requires -Version 3.0
<#
Org/People tool - GitHub auto version backup

Usage:
  .\github_backup.ps1 -Setup                          Configure token on first use (encrypted)
  .\github_backup.ps1                                 Detect change and push a new version
  .\github_backup.ps1 -Status                         Show status only (no push)
  .\github_backup.ps1 -Version 1.2.0 -Message "msg"   Specify version and message manually
  .\github_backup.ps1 -Force                          Push even if no change
#>
param(
    [switch]$Setup,
    [string]$Token = '',
    [string]$Version = '',
    [string]$Message = 'Feature update',
    [switch]$Force,
    [switch]$Status
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$WorkDir    = $PSScriptRoot
$HtmlPath   = Join-Path $WorkDir 'index.html'
$VersionsDir= Join-Path $WorkDir 'versions'
$ReadmePath = Join-Path $WorkDir 'README.md'
$StatePath  = Join-Path $WorkDir '.github_backup_state.json'
$TokenDir   = Join-Path $env:LOCALAPPDATA 'OrgToolGitHub'
$TokenPath  = Join-Path $TokenDir 'token.dat'

$Owner = '575920045Tony'
$Repo  = 'Sales-tool'
$Branch = 'main'
$ApiBase = 'https://api.github.com'

# ---------- helpers ----------

function Get-TokenFromStore {
    if (-not (Test-Path $TokenPath)) { return $null }
    Add-Type -AssemblyName System.Security
    $enc = [IO.File]::ReadAllBytes($TokenPath)
    $plain = [Security.Cryptography.ProtectedData]::Unprotect(
        $enc, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    return [Text.Encoding]::UTF8.GetString($plain)
}

function Save-TokenToStore([string]$t) {
    if (-not (Test-Path $TokenDir)) { New-Item -ItemType Directory -Force -Path $TokenDir | Out-Null }
    Add-Type -AssemblyName System.Security
    $plain = [Text.Encoding]::UTF8.GetBytes($t)
    $enc = [Security.Cryptography.ProtectedData]::Protect(
        $plain, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    [IO.File]::WriteAllBytes($TokenPath, $enc)
    Write-Host "Token encrypted and saved to: $TokenPath" -ForegroundColor Green
    Write-Host "Only the current Windows user can decrypt it. Never committed." -ForegroundColor DarkGray
}

function Get-FileSha256([string]$path) {
    $alg = [Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [IO.File]::ReadAllBytes($path)
        return ([BitConverter]::ToString($alg.ComputeHash($bytes))).Replace('-', '').ToLower()
    } finally { $alg.Dispose() }
}

function Get-NextVersion([string]$v) {
    if ([string]::IsNullOrWhiteSpace($v)) { return '1.0.1' }
    $p = $v -split '\.'
    if ($p.Count -lt 3) { return '1.0.1' }
    $patch = [int]$p[2] + 1
    return "$($p[0]).$($p[1]).$patch"
}

function Read-State {
    if (Test-Path $StatePath) {
        try { return (Get-Content $StatePath -Raw -Encoding UTF8 | ConvertFrom-Json) } catch { return $null }
    }
    return $null
}

function Write-State([string]$ver, [string]$sha) {
    $obj = @{
        lastVersion = $ver
        lastSha     = $sha
        lastPushAt  = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    }
    $obj | ConvertTo-Json | Set-Content $StatePath -Encoding UTF8
}

function Push-GitHubFile([string]$apiPath, [string]$localPath, [string]$commitMsg, [string]$token) {
    $url = "$ApiBase/repos/$Owner/$Repo/contents/$apiPath"
    $headers = @{
        Authorization           = "Bearer $token"
        Accept                  = 'application/vnd.github+json'
        'X-GitHub-Api-Version'  = '2022-11-28'
        'User-Agent'            = 'workbuddy-backup'
    }
    $existingSha = $null
    try {
        $old = Invoke-RestMethod -Uri "$($url)?ref=$Branch" -Headers $headers -Method Get
        $existingSha = $old.sha
    } catch { }

    $content = [Convert]::ToBase64String([IO.File]::ReadAllBytes($localPath))
    $bodyObj = @{ message = $commitMsg; content = $content; branch = $Branch }
    if ($existingSha) { $bodyObj.sha = $existingSha }
    $json = $bodyObj | ConvertTo-Json -Depth 5
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    return Invoke-RestMethod -Uri $url -Headers $headers -Method Put -Body $bytes -ContentType 'application/json'
}

function Update-ReadmeVersionRow([string]$ver, [string]$date, [string]$msg) {
    $utf8NoBom = New-Object Text.UTF8Encoding($false)
    $lines = [IO.File]::ReadAllLines($ReadmePath, [Text.Encoding]::UTF8)
    $insertAt = -1
    for ($i = 0; $i -lt $lines.Length; $i++) {
        if ($lines[$i] -match '^\|[\s:\-]+\|[\s:\-]+\|[\s:\-]+\|$') { $insertAt = $i + 1; break }
    }
    if ($insertAt -lt 0) { throw 'Version table not found in README.md' }
    $out = New-Object 'System.Collections.Generic.List[string]'
    for ($i = 0; $i -lt $insertAt; $i++) { $out.Add($lines[$i]) }
    $out.Add("| v$ver | $date | $msg |")
    for ($i = $insertAt; $i -lt $lines.Length; $i++) { $out.Add($lines[$i]) }
    [IO.File]::WriteAllLines($ReadmePath, $out, $utf8NoBom)
}

# ---------- main ----------

if ($Setup) {
    if ([string]::IsNullOrWhiteSpace($Token)) {
        $secure = Read-Host 'Enter GitHub Personal Access Token' -AsSecureString
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $Token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    Save-TokenToStore $Token
    Write-Host 'Setup done. Double-click github_backup.bat to back up from now on.' -ForegroundColor Green
    exit 0
}

$token = Get-TokenFromStore
$state = Read-State
$curSha = if (Test-Path $HtmlPath) { Get-FileSha256 $HtmlPath } else { '' }
$lastSha = if ($state) { $state.lastSha } else { '' }

if ($Status -or [string]::IsNullOrWhiteSpace($token)) {
    Write-Host "Work dir    : $WorkDir"
    Write-Host "Token       : $(if ($token) { 'configured' } else { 'NOT configured (run -Setup first)' })"
    Write-Host "Last version: $(if ($state) { 'v' + $state.lastVersion } else { 'none' })"
    Write-Host "Last sha    : $lastSha"
    Write-Host "Current sha : $curSha"
    Write-Host "Has change  : $($curSha -ne $lastSha)"
    if (-not $token -or $Status) { exit 0 }
}

if (-not (Test-Path $HtmlPath)) { throw "Not found: $HtmlPath" }
if ($curSha -eq $lastSha -and -not $Force) {
    Write-Host 'No change in index.html since last backup. Skipped.' -ForegroundColor Yellow
    exit 0
}

if (-not (Test-Path $VersionsDir)) { New-Item -ItemType Directory -Force -Path $VersionsDir | Out-Null }

$ver = if ([string]::IsNullOrWhiteSpace($Version)) { Get-NextVersion $state.lastVersion } else { $Version.TrimStart('v') }
$snapshotName = "v$ver.html"
$snapshotPath = Join-Path $VersionsDir $snapshotName
Copy-Item $HtmlPath $snapshotPath -Force
Write-Host "New version : v$ver -> versions/$snapshotName" -ForegroundColor Cyan

$readmeBackup = [IO.File]::ReadAllBytes($ReadmePath)
try {
    Update-ReadmeVersionRow $ver (Get-Date -Format 'yyyy-MM-dd') $Message

    Write-Host 'Pushing to GitHub ...' -ForegroundColor Cyan
    Push-GitHubFile 'index.html' $HtmlPath "backup: latest version (v$ver)" $token | Out-Null
    Write-Host '  [OK] index.html' -ForegroundColor Green
    Push-GitHubFile "versions/$snapshotName" $snapshotPath "backup: snapshot v$ver" $token | Out-Null
    Write-Host "  [OK] versions/$snapshotName" -ForegroundColor Green
    Push-GitHubFile 'README.md' $ReadmePath "docs: update version log v$ver" $token | Out-Null
    Write-Host '  [OK] README.md' -ForegroundColor Green

    Write-State $ver $curSha
    Write-Host "Done: v$ver backed up to https://github.com/$Owner/$Repo" -ForegroundColor Green
} catch {
    [IO.File]::WriteAllBytes($ReadmePath, $readmeBackup)
    Write-Error "Push failed, README rolled back: $($_.Exception.Message)"
    exit 1
}
