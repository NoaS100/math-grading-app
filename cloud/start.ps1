# בודקת: לעדכן ולהפעיל את השרת עם ההגדרות האמיתיות, בלי להקליד אותן כל פעם.
# בפעם הראשונה (או עם ‎-Reset) הוא שואל עליהן ושומר אותן ב־%APPDATA%\Bodeket\settings.xml,
# מוצפנות על ידי Windows למשתמשת הזו במחשב הזה (DPAPI). שום דבר לא נכתב בתיקיית הפרויקט.
# Asks once, keeps the settings encrypted for this Windows user, then: git pull, and node src/server.js in cloud\backend.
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
  Write-Host 'פעם ראשונה: כמה פרטים, ואחר כך לא צריך יותר להקליד אותם.' -ForegroundColor Cyan
  Write-Host 'הם נשמרים מוצפנים במחשב הזה, רק למשתמשת הזו. שום דבר לא נשמר בפרויקט.'
  Write-Host ''
  $s = @{}
  $s.ModelComplex = Read-Host 'המודל לבדיקה (BODEKET_MODEL_COMPLEX)'
  $s.ModelDefault = Read-Host 'המודל לעבודות הקלות (BODEKET_MODEL_DEFAULT)'
  $s.ApiKey = Read-Host -AsSecureString 'המפתח של Anthropic (ANTHROPIC_API_KEY). אם נכנסת עם ant auth login: Enter'
  do {
    $s.DataKey = Read-Host -AsSecureString 'מפתח ההצפנה (BODEKET_DATA_KEY): אותו מפתח של 64 תווים כמו קודם'
    $ok = (Plain $s.DataKey) -match '^[0-9a-fA-F]{64}$'
    if (-not $ok) { Write-Host 'צריך בדיוק 64 תווים: ספרות ואותיות a עד f. שוב:' -ForegroundColor Yellow }
  } until ($ok)
  do {
    $s.Code = Read-Host -AsSecureString 'קוד הכניסה שלך לאתר (12 תווים לפחות)'
    $ok = (Plain $s.Code).Length -ge 12 -and (Plain $s.Code) -notmatch '[:,]'
    if (-not $ok) { Write-Host 'לפחות 12 תווים, בלי נקודתיים ובלי פסיק. שוב:' -ForegroundColor Yellow }
  } until ($ok)
  $s.Cap = Read-Host 'תקרת עלות לחודש, בדולרים (Enter: 30)'
  if (-not $s.Cap) { $s.Cap = '30' }
  $s.BackupDir = Read-Host 'תיקייה לגיבוי יומי, בכונן אחר (Enter: בלי גיבוי)'
  New-Item -ItemType Directory -Force (Split-Path $store) | Out-Null
  $s | Export-Clixml -Path $store
  Write-Host 'נשמר. בפעם הבאה מספיק להפעיל, בלי שאלות.' -ForegroundColor Green
}
$s = Import-Clixml $store

if (-not $NoPull) {
  Write-Host 'מעדכנת מ־git...'
  git -C $repo pull origin cloud
  if ($LASTEXITCODE -ne 0) { Write-Host 'העדכון לא הצליח. ממשיכה עם הגרסה שכבר במחשב.' -ForegroundColor Yellow }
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
Write-Host 'השרת עולה. לפתוח בדפדפן: http://127.0.0.1:8787/v2/   לעצור: Ctrl+C' -ForegroundColor Cyan
Set-Location (Join-Path $cloud 'backend')
node src/server.js
Write-Host ''
Write-Host 'השרת נעצר.'
Write-Host 'אם כתוב "encrypted with another key": מפתח ההצפנה שנשמר לא נכון. להפעיל שוב עם ‎-Reset ולהקליד את המפתח הנכון.'
