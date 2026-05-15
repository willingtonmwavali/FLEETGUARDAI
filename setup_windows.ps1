<#
setup_windows.ps1 - Windows setup helper for FleetGuard AI.

Default mode installs the lightweight dependencies needed for the live dashboard.
Use -Full when you have Python 3.11 installed and want the full ML/API stack.

Examples:
  PS> .\setup_windows.ps1
  PS> .\setup_windows.ps1 -Full
#>

param(
  [switch]$Full,
  [switch]$SkipNode,
  [switch]$UpgradePip
)

$ErrorActionPreference = 'Stop'

function Write-Step($Message) {
  Write-Host ""
  Write-Host $Message -ForegroundColor Cyan
}

function Find-Python {
  if ($Full -and (Get-Command py -ErrorAction SilentlyContinue)) {
    try {
      $candidate = (& py -3.11 -c "import sys; print(sys.executable)" 2>$null).Trim()
      if ($candidate) { return $candidate }
    } catch {}
  }

  if (Get-Command python -ErrorAction SilentlyContinue) {
    return (Get-Command python).Source
  }

  if (Get-Command py -ErrorAction SilentlyContinue) {
    return 'py'
  }

  return $null
}

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root
$localTemp = Join-Path $root '.tmp'
New-Item -ItemType Directory -Force -Path $localTemp | Out-Null
$env:TEMP = $localTemp
$env:TMP = $localTemp

Write-Host "FleetGuard AI - Windows setup" -ForegroundColor Green

$pythonCommand = Find-Python
if (-not $pythonCommand) {
  Write-Host "Python was not found. Install Python 3.11 for the full stack, or Python 3.12+ for dashboard-only development." -ForegroundColor Red
  exit 1
}

$versionText = (& $pythonCommand -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}')").Trim()
Write-Host "Using Python $versionText at $pythonCommand"

if ($Full -and -not $versionText.StartsWith('3.11.')) {
  Write-Host "Full setup requires Python 3.11 because requirements.txt pins older ML/scientific packages." -ForegroundColor Red
  Write-Host "Install Python 3.11, then rerun: .\setup_windows.ps1 -Full" -ForegroundColor Yellow
  exit 1
}

$venvPath = Join-Path $root 'venv'
$venvPython = Join-Path $venvPath 'Scripts\python.exe'

Write-Step "Preparing Python virtual environment"
if (-not (Test-Path $venvPython)) {
  & $pythonCommand -m venv $venvPath
} else {
  Write-Host "Using existing venv at $venvPath"
}

$venvVersion = (& $venvPython -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}')").Trim()
Write-Host "Virtual environment Python: $venvVersion"

if ($Full -and -not $venvVersion.StartsWith('3.11.')) {
  Write-Host "The existing venv is not Python 3.11. Create a fresh Python 3.11 venv before using -Full." -ForegroundColor Red
  exit 1
}

$requirementsFile = if ($Full) { 'requirements.txt' } else { 'requirements-dev.txt' }
if (-not (Test-Path $requirementsFile)) {
  Write-Host "Missing $requirementsFile" -ForegroundColor Red
  exit 1
}

Write-Step "Installing Python dependencies from $requirementsFile"
if ($UpgradePip) {
  & $venvPython -m pip install --upgrade pip
}
& $venvPython -m pip install -r $requirementsFile

Write-Step "Preparing environment file"
if (-not (Test-Path '.env')) {
  if (Test-Path '.env.example') {
    Copy-Item '.env.example' '.env'
    $secret = (& $venvPython -c "import secrets; print(secrets.token_urlsafe(32))").Trim()
    (Get-Content '.env') -replace 'change-me-for-local-development', $secret | Set-Content '.env' -Encoding ASCII
    Write-Host "Created .env from .env.example and generated SECRET_KEY"
  } else {
    Write-Host ".env.example was not found; skipping .env creation." -ForegroundColor Yellow
  }
} else {
  Write-Host ".env already exists; leaving it unchanged."
}

if (-not $SkipNode) {
  Write-Step "Installing frontend dependencies"
  if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    Write-Host "npm.cmd was not found. Install Node.js 18.17+ and rerun this script." -ForegroundColor Yellow
  } else {
    Push-Location (Join-Path $root 'frontend')
    try {
      & npm.cmd install
    } finally {
      Pop-Location
    }
  }
}

Write-Step "Setup complete"
Write-Host "Start backend:  .\start_backend_windows.cmd"
Write-Host "Start frontend: .\start_frontend_windows.cmd"
Write-Host "Dashboard URL:  http://localhost:3000"
