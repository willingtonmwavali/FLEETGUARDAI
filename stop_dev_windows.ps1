<#
Stop FleetGuard dev servers running on ports 3000 and 8001.
#>

$ErrorActionPreference = 'Stop'

$ports = @(3000, 8001)
$pids = @()

foreach ($line in netstat -ano -p TCP) {
  foreach ($port in $ports) {
    if ($line -match "^\s*TCP\s+\S+:$port\s+\S+\s+LISTENING\s+(\d+)$") {
      $pids += [int]$matches[1]
    }
  }
}

$pids = $pids | Sort-Object -Unique

if (-not $pids) {
  Write-Host "No FleetGuard dev server listeners found on ports 3000 or 8001."
  exit 0
}

foreach ($processId in $pids) {
  Write-Host "Stopping process $processId"
  Stop-Process -Id $processId -Force
}
