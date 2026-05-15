# check_wmic.ps1
# Quick diagnostic: check if WMIC is available and show PowerShell replacements

$wmic = Get-Command wmic -ErrorAction SilentlyContinue
if ($null -ne $wmic) {
  Write-Host "wmic found at: $($wmic.Path)" -ForegroundColor Green
  exit 0
}

Write-Host "wmic not found on this system." -ForegroundColor Yellow
Write-Host "On modern Windows, WMIC may be deprecated. Many tools should use PowerShell CIM instead. Example replacements:" -ForegroundColor Cyan
Write-Host "  WMIC:  wmic bios get serialnumber" -ForegroundColor Gray
Write-Host "  PowerShell: (Get-CimInstance Win32_BIOS).SerialNumber" -ForegroundColor Gray
Write-Host "  WMIC:  wmic cpu get name" -ForegroundColor Gray
Write-Host "  PowerShell: (Get-CimInstance Win32_Processor).Name" -ForegroundColor Gray

Write-Host "If an editor/extension is reporting 'wmic not found', try disabling extensions that show system info or check their settings." -ForegroundColor Yellow
