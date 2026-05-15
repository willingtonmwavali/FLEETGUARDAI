<#
Start the FleetGuard Next.js frontend on Windows.
#>

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$frontend = Join-Path $root 'frontend'

if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
  Write-Host "npm.cmd was not found. Install Node.js 18.17+ and rerun setup." -ForegroundColor Red
  exit 1
}

Push-Location $frontend
try {
  & npm.cmd run dev
} finally {
  Pop-Location
}
