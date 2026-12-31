# Bodeket: update and start the server with the real settings, without typing them in every new window.
# The first run (or -Reset) asks for the settings and keeps them in %APPDATA%\Bodeket\settings.xml,
# encrypted by Windows for this user on this computer (DPAPI). Nothing is written inside the project.
# Then: git pull, and node src/server.js in cloud\backend.
#   start.cmd            update and start
#   start.cmd -Reset     ask for the settings again
#   start.cmd -NoPull    start without updating
param([switch]$Reset, [switch]$NoPull)
$ErrorActionPreference = 'Stop'
$cloud = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Split-Path -Parent $cloud
$store = Join-Path $env:APPDATA 'Bodeket\settings.xml'

function Plain($s) {
  if ($null -eq $s -or $s.Length -eq 0) { return '' }
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

if ($Reset -or -not (Test-Path $store)) {
  Write-Host ''
  Write-Host 'Bodeket setup (once). The values are stored encrypted for this Windows user, outside the project.' -ForegroundColor Cyan
  Write-Host ''
  $s = @{}
  $s.ModelComplex = Read-Host 'BODEKET_MODEL_COMPLEX (model for grading)'
  $s.ModelDefault = Read-Host 'BODEKET_MODEL_DEFAULT (model for the light jobs)'
  $s.ApiKey = Read-Host -AsSecureString 'ANTHROPIC_API_KEY (press Enter if you signed in with: ant auth login)'
  do {
    $s.DataKey = Read-Host -AsSecureString 'BODEKET_DATA_KEY (the same 64-character key as before)'
    $ok = (Plain $s.DataKey) -match '^[0-9a-fA-F]{64}$'
    if (-not $ok) { Write-Host 'Must be exactly 64 hex characters (0-9, a-f). Try again.' -ForegroundColor Yellow }
  } until ($ok)
  do {
    $s.Code = Read-Host -AsSecureString 'Your sign-in code for the site (at least 12 characters)'
    $ok = (Plain $s.Code).Length -ge 12 -and (Plain $s.Code) -notmatch '[:,]'
    if (-not $ok) { Write-Host 'At least 12 characters, no colon or comma. Try again.' -ForegroundColor Yellow }
  } until ($ok)
  $s.Cap = Read-Host 'BODEKET_MONTH_CAP_USD (monthly cost cap in dollars, Enter for 30)'
  if (-not $s.Cap) { $s.Cap = '30' }
  $s.BackupDir = Read-Host 'BODEKET_BACKUP_DIR (daily backup folder on another drive, Enter for none)'
  New-Item -ItemType Directory -Force (Split-Path $store) | Out-Null
  $s | Export-Clixml -Path $store
  Write-Host 'Saved. Next time just run start.cmd.' -ForegroundColor Green
}
$s = Import-Clixml $store

if (-not $NoPull) {
  Write-Host 'Updating (git pull origin cloud)...'
  git -C $repo pull origin cloud
  if ($LASTEXITCODE -ne 0) { Write-Host 'Update failed; starting the version already on this computer.' -ForegroundColor Yellow }
}

Remove-Item Env:BODEKET_DEV -ErrorAction SilentlyContinue
$env:BODEKET_CLAUDE = 'anthropic'
$env:BODEKET_MODEL_COMPLEX = $s.ModelComplex
$env:BODEKET_MODEL_DEFAULT = $s.ModelDefault
$key = Plain $s.ApiKey
if ($key) { $env:ANTHROPIC_API_KEY = $key }
$env:BODEKET_DATA_KEY = Plain $s.DataKey
$env:BODEKET_DEV_TOKENS = (Plain $s.Code) + ':t1:admin'
$env:BODEKET_MONTH_CAP_USD = $s.Cap
if ($s.BackupDir) { $env:BODEKET_BACKUP_DIR = $s.BackupDir }

Write-Host ''
Write-Host 'Starting. Open http://127.0.0.1:8787/v2/ in the browser. Stop with Ctrl+C.' -ForegroundColor Cyan
Set-Location (Join-Path $cloud 'backend')
node src/server.js
Write-Host ''
Write-Host 'The server stopped.'
Write-Host 'If it said "encrypted with another key", the stored BODEKET_DATA_KEY is wrong: run start.cmd -Reset.'
