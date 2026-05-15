<#
rename_workspace.ps1
Sanitize the current workspace folder name by replacing disallowed characters with underscores.
Run from project root (PowerShell):
  PS> .\rename_workspace.ps1
This will rename the folder containing the script. After running, re-open the folder in your editor.
#>

$ErrorActionPreference = 'Stop'

$current = (Get-Location).Path
$parent = Split-Path $current -Parent
$folderName = Split-Path $current -Leaf
# Replace any character that is not alphanumeric, dot, underscore or dash
$newName = ($folderName -replace '[^A-Za-z0-9._-]','_')

if ($newName -eq $folderName) {
  Write-Host "Folder name already safe: $folderName" -ForegroundColor Green
  exit 0
}

Write-Host "Renaming folder:\n  From: $folderName\n  To:   $newName" -ForegroundColor Cyan

# Move to parent so we can rename the folder while not inside it
Set-Location $parent
try {
  Rename-Item -LiteralPath $folderName -NewName $newName -ErrorAction Stop
  Write-Host "Renamed successfully. Please re-open the project from:\n  $parent\\$newName" -ForegroundColor Green
} catch {
  Write-Host "Failed to rename folder: $_" -ForegroundColor Red
  Write-Host "You may need to close editors or terminals that are using the folder and try again." -ForegroundColor Yellow
  exit 1
}
