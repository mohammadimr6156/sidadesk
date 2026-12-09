<#
.SYNOPSIS
  Builds clean production ZIP packages for SidaDesk:
  1. release\SidaDesk-<version>-Windows.zip        (for GitHub Releases — includes Install-SidaDesk.bat)
  2. release\SidaDesk-<version>-ChromeWebStore.zip (for Chrome Web Store — strict *.medu.ir scope only)
#>
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$version = (Get-Content (Join-Path $root "VERSION") -Raw -Encoding UTF8).Trim()
$releaseDir = Join-Path $root "release"
$stageBase = Join-Path $releaseDir "_stage"
$storeStage = Join-Path $stageBase "store"
$winStage = Join-Path $stageBase "windows"

if (Test-Path $stageBase) { Remove-Item $stageBase -Recurse -Force }
New-Item -ItemType Directory -Path $storeStage -Force | Out-Null
New-Item -ItemType Directory -Path $winStage -Force | Out-Null

$runtimeFiles = @(
    "background.js",
    "popup.html",
    "styles.css",
    "popup.js",
    "manage-ui.js",
    "audit-ui.js",
    "teacher-ui.js",
    "score-engine.js",
    "score-bridge.js",
    "unit-bridge.js",
    "file-parser.js",
    "selectors.js",
    "scanner.js",
    "write-guard.js",
    "content.js",
    "LICENSE",
    "PRIVACY.md"
)

# Copy runtime files & icons to both stages
foreach ($stage in @($storeStage, $winStage)) {
    foreach ($f in $runtimeFiles) {
        Copy-Item (Join-Path $root $f) (Join-Path $stage $f) -Force
    }
    Copy-Item (Join-Path $root "icons") (Join-Path $stage "icons") -Recurse -Force
}

# Build production manifest.json (strictly *.medu.ir — removes localhost & 127.0.0.1 test origins)
$manifestObj = Get-Content (Join-Path $root "manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$manifestObj.host_permissions = @("*://*.medu.ir/*")
foreach ($cs in $manifestObj.content_scripts) {
    $cs.matches = @("*://*.medu.ir/*")
}
$prodManifestJson = $manifestObj | ConvertTo-Json -Depth 10
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $storeStage "manifest.json"), $prodManifestJson, $utf8NoBom)
[System.IO.File]::WriteAllText((Join-Path $winStage "manifest.json"), $prodManifestJson, $utf8NoBom)

# Add quick Windows installer helper to the GitHub Releases package
Copy-Item (Join-Path $root "Install-SidaDesk.bat") (Join-Path $winStage "Install-SidaDesk.bat") -Force

$storeZip = Join-Path $releaseDir "SidaDesk-$version-ChromeWebStore.zip"
$winZip = Join-Path $releaseDir "SidaDesk-$version-Windows.zip"
if (Test-Path $storeZip) { Remove-Item $storeZip -Force }
if (Test-Path $winZip) { Remove-Item $winZip -Force }

Compress-Archive -Path (Join-Path $storeStage "*") -DestinationPath $storeZip -CompressionLevel Optimal
Compress-Archive -Path (Join-Path $winStage "*") -DestinationPath $winZip -CompressionLevel Optimal

Remove-Item $stageBase -Recurse -Force

Write-Host "Built release packages successfully:" -ForegroundColor Green
Write-Host " - $winZip"
Write-Host " - $storeZip"
