# BusinessOS - start ngrok and n8n with the correct Telegram webhook environment.
# Safe to re-run: it reuses an existing tunnel and refuses to start a second n8n.
# Never prints secret values.

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $repo 'integrations\n8n\.env'

if (-not (Test-Path $envFile)) { throw "Missing $envFile" }

# Minimal .env reader (KEY=VALUE, no expansion). Values stay in memory.
$cfg = @{}
foreach ($line in Get-Content $envFile) {
  if ($line -match '^\s*#' -or $line -notmatch '=') { continue }
  $k, $v = $line -split '=', 2
  $cfg[$k.Trim()] = $v.Trim()
}

$domain = if ($cfg['NGROK_DOMAIN']) { $cfg['NGROK_DOMAIN'] } else { '' }
$geminiKey = $cfg['GEMINI_API_KEY']
if (-not $geminiKey) { throw 'GEMINI_API_KEY is missing from integrations/n8n/.env' }

function Get-Port5678Tunnel {
  try {
    return (Invoke-RestMethod 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 3).tunnels |
      Where-Object { $_.config.addr -match ':5678$' } | Select-Object -First 1
  } catch { return $null }
}

$tunnel = Get-Port5678Tunnel
if (-not $tunnel) {
  if (-not (Get-Command ngrok -ErrorAction SilentlyContinue)) { throw 'ngrok is not installed or not on PATH' }
  $args = @('http', '5678')
  if ($domain) { $args += "--url=https://$domain" }
  $ngrokLog = Join-Path $env:USERPROFILE '.n8n\ngrok.log'
  Start-Process -FilePath 'ngrok' -ArgumentList $args -WindowStyle Hidden -RedirectStandardOutput $ngrokLog -RedirectStandardError "$ngrokLog.err" | Out-Null
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 500
    $tunnel = Get-Port5678Tunnel
    if ($tunnel) { break }
  }
}
if (-not $tunnel) {
  throw 'No ngrok tunnel exposes port 5678. If another ngrok agent is running, stop it or start "ngrok http 5678" manually.'
}
$publicUrl = $tunnel.public_url.TrimEnd('/')

$listener = Get-NetTCPConnection -State Listen -LocalPort 5678 -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
  try {
    $health = Invoke-RestMethod 'http://localhost:5678/healthz' -TimeoutSec 5
    Write-Host "n8n is already running (PID $($listener.OwningProcess)); leaving it untouched."
    Write-Host "Public URL: $publicUrl"
    exit 0
  } catch {
    throw "Port 5678 is in use by PID $($listener.OwningProcess) but n8n does not answer /healthz. Resolve that process first."
  }
}

# Environment for this n8n process only. N8N_ENCRYPTION_KEY is intentionally NOT set:
# n8n reads the existing key from %USERPROFILE%\.n8n\config, which matches the database.
$env:N8N_WEBHOOK_URL = $publicUrl
$env:N8N_EDITOR_BASE_URL = $publicUrl
$env:N8N_PROXY_HOPS = '1'
$env:N8N_BLOCK_ENV_ACCESS_IN_NODE = 'false'
$env:GEMINI_API_KEY = $geminiKey
$env:GEMINI_MODEL = if ($cfg['GEMINI_MODEL']) { $cfg['GEMINI_MODEL'] } else { 'gemini-3.5-flash-lite' }
$env:MOCK_MODE = if ($cfg['MOCK_MODE']) { $cfg['MOCK_MODE'] } else { 'false' }

$npmRoot = (& npm root -g).Trim()
$n8nBin = Join-Path $npmRoot 'n8n\bin\n8n'
if (-not (Test-Path $n8nBin)) { throw "n8n entry point not found at $n8nBin" }
$node = (Get-Command node).Source
$log = Join-Path $env:USERPROFILE '.n8n\startup.log'
Start-Process -FilePath $node -ArgumentList "`"$n8nBin`"", 'start' -WindowStyle Hidden `
  -RedirectStandardOutput $log -RedirectStandardError (Join-Path $env:USERPROFILE '.n8n\startup.err.log') | Out-Null

$ready = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 1
  try { Invoke-RestMethod 'http://localhost:5678/healthz' -TimeoutSec 3 | Out-Null; $ready = $true; break } catch { }
}
if (-not $ready) { throw "n8n did not become healthy. Check $log and $(Join-Path $env:USERPROFILE '.n8n\startup.err.log')" }

Write-Host "n8n started."
Write-Host "Local editor : http://localhost:5678"
Write-Host "Public HTTPS : $publicUrl"
Write-Host "Gemini mode  : $(if ($env:MOCK_MODE -eq 'false' -and $geminiKey) { 'live' } else { 'mock' }) ($env:GEMINI_MODEL)"
Write-Host "Telegram bot : $($cfg['TELEGRAM_BOT_USERNAME'])"
