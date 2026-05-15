<#
Start the FleetGuard live dashboard backend on Windows.
#>

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$python = Join-Path $root 'venv\Scripts\python.exe'
if (-not (Test-Path $python)) {
  Write-Host "venv was not found. Run .\setup_windows.cmd first." -ForegroundColor Red
  exit 1
}

$env:PYTHONUTF8 = '1'
& $python live_backend.py
