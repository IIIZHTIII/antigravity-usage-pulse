$ErrorActionPreference = 'Stop'

$PluginName = 'usage-pulse'
$DisplayName = 'Usage Pulse'
$ReleaseZipUrl = 'https://github.com/IIIZHTIII/usage-pulse/releases/latest/download/usage-pulse-plugin.zip'
$DstRoot = Join-Path $env:USERPROFILE '.gemini\config\plugins'
$DstDir = Join-Path $DstRoot $PluginName

Write-Host ''
Write-Host "================================================" -ForegroundColor Cyan
Write-Host "  Antigravity Plugin Installer: $DisplayName" -ForegroundColor Cyan
Write-Host "================================================" -ForegroundColor Cyan
Write-Host ''

# Check Node.js >= 22.5
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host '[WARN] Node.js not found. Please install Node.js >= 22.5 (Node 24 LTS recommended): https://nodejs.org/' -ForegroundColor Yellow
} else {
  $verRaw = (& node -v).Trim()
  Write-Host "[OK] Detected Node.js $verRaw" -ForegroundColor Green
  if ($verRaw -match '^v(\d+)\.(\d+)') {
    $maj = [int]$Matches[1]
    $min = [int]$Matches[2]
    if ($maj -lt 22 -or ($maj -eq 22 -and $min -lt 5)) {
      Write-Host '[WARN] Node.js >= 22.5 is required for built-in node:sqlite support.' -ForegroundColor Yellow
    }
  }
}

New-Item -ItemType Directory -Path $DstRoot -Force | Out-Null

$scriptPath = $MyInvocation.MyCommand.Path
$scriptDir = if ($scriptPath) { Split-Path -Parent $scriptPath } else { '' }
$zipBundleDir = if ($scriptDir) { Join-Path $scriptDir $PluginName } else { '' }
$repoRoot = if ($scriptDir) { Split-Path -Parent $scriptDir } else { '' }

if ($zipBundleDir -and (Test-Path (Join-Path $zipBundleDir 'plugin.json'))) {
  # Mode 1: Extracted Release ZIP
  if (Test-Path $DstDir) { Remove-Item -Path $DstDir -Recurse -Force }
  Copy-Item -Path $zipBundleDir -Destination $DstDir -Recurse -Force
  Write-Host "[OK] Installed from local release bundle -> $DstDir" -ForegroundColor Green
} elseif ($repoRoot -and (Test-Path (Join-Path $repoRoot 'plugin.json')) -and (Test-Path (Join-Path $repoRoot 'server\index.mjs'))) {
  # Mode 2: Local git clone
  if (Test-Path $DstDir) { Remove-Item -Path $DstDir -Recurse -Force }
  New-Item -ItemType Directory -Path $DstDir -Force | Out-Null
  New-Item -ItemType Directory -Path (Join-Path $DstDir 'server') -Force | Out-Null
  New-Item -ItemType Directory -Path (Join-Path $DstDir 'ui') -Force | Out-Null
  Copy-Item -Path (Join-Path $repoRoot 'plugin.json') -Destination (Join-Path $DstDir 'plugin.json') -Force
  Copy-Item -Path (Join-Path $repoRoot 'mcp_config.json') -Destination (Join-Path $DstDir 'mcp_config.json') -Force
  Copy-Item -Path (Join-Path $repoRoot 'assets') -Destination (Join-Path $DstDir 'assets') -Recurse -Force
  Copy-Item -Path (Join-Path $repoRoot 'skills') -Destination (Join-Path $DstDir 'skills') -Recurse -Force
  Copy-Item -Path (Join-Path $repoRoot 'ui\app.html') -Destination (Join-Path $DstDir 'ui\app.html') -Force
  Copy-Item -Path (Join-Path $repoRoot 'server\index.mjs') -Destination (Join-Path $DstDir 'server\index.mjs') -Force


  Write-Host "[OK] Installed from local repository -> $DstDir" -ForegroundColor Green
} else {
  # Mode 3: Remote one-liner (irm ... | iex)
  $tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("ag-plugin-$PluginName-" + [System.Guid]::NewGuid().ToString('N').Substring(0, 8))
  $zipFile = Join-Path $tmpDir "$PluginName-plugin.zip"
  $extractDir = Join-Path $tmpDir 'extracted'
  try {
    New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null
    Write-Host "[INFO] Downloading latest release: $ReleaseZipUrl" -ForegroundColor DarkGray
    Invoke-WebRequest -Uri $ReleaseZipUrl -OutFile $zipFile -UseBasicParsing
    Expand-Archive -Path $zipFile -DestinationPath $extractDir -Force
    $srcDir = Join-Path $extractDir $PluginName
    if (-not (Test-Path (Join-Path $srcDir 'plugin.json'))) {
      throw "Invalid release archive: missing $PluginName/plugin.json"
    }
    if (Test-Path $DstDir) { Remove-Item -Path $DstDir -Recurse -Force }
    Copy-Item -Path $srcDir -Destination $DstDir -Recurse -Force
    Write-Host "[OK] Installed $DisplayName -> $DstDir" -ForegroundColor Green
  } finally {
    if (Test-Path $tmpDir) { Remove-Item -Path $tmpDir -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

Write-Host ''
Write-Host 'Done! Your personal plugin_data will NOT be overwritten.' -ForegroundColor Cyan
Write-Host 'Next: Open or restart Antigravity, enable the plugin in Plugins / Customizations, and click + in the side pane.' -ForegroundColor White
Write-Host ''
