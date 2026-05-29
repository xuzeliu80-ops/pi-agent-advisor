$ErrorActionPreference = 'Stop'

Write-Host '== Portable Node 22 + pi-web install helper (no admin required) =='

$nodeVersion = '22.19.0'
$installRoot = Join-Path $env:LOCALAPPDATA 'Programs\nodejs-portable'
$nodeDir = Join-Path $installRoot "node-v$nodeVersion-win-x64"
$zip = Join-Path $env:TEMP "node-v$nodeVersion-win-x64.zip"
$url = "https://nodejs.org/dist/v$nodeVersion/node-v$nodeVersion-win-x64.zip"
$userNpmPrefix = Join-Path $env:LOCALAPPDATA 'npm-global'

if (-not (Test-Path $nodeDir)) {
  New-Item -ItemType Directory -Force -Path $installRoot | Out-Null
  if (-not (Test-Path $zip)) {
    Write-Host "Downloading Node.js v$nodeVersion zip..."
    Invoke-WebRequest -Uri $url -OutFile $zip
  } else {
    Write-Host "Using existing zip: $zip"
  }

  Write-Host "Extracting to: $installRoot"
  Expand-Archive -Path $zip -DestinationPath $installRoot -Force
} else {
  Write-Host "Using existing portable Node: $nodeDir"
}

$env:Path = "$nodeDir;$userNpmPrefix;$env:Path"

Write-Host 'Node version:'
& "$nodeDir\node.exe" -v
Write-Host 'npm version:'
& "$nodeDir\npm.cmd" -v

Write-Host "Configuring npm user prefix: $userNpmPrefix"
New-Item -ItemType Directory -Force -Path $userNpmPrefix | Out-Null
& "$nodeDir\npm.cmd" config set prefix $userNpmPrefix

Write-Host 'Installing pi-web globally under user prefix...'
& "$nodeDir\npm.cmd" install -g @jmfederico/pi-web

Write-Host 'pi-web location:'
Get-Command pi-web -ErrorAction SilentlyContinue | Format-List Source

Write-Host 'pi-web help:'
& (Join-Path $userNpmPrefix 'pi-web.cmd') --help

# Persist user PATH so new PowerShell windows can find node/npm/pi-web.
$userPath = [System.Environment]::GetEnvironmentVariable('Path','User')
$pathsToAdd = @($nodeDir, $userNpmPrefix)
$newUserPath = $userPath
foreach ($p in $pathsToAdd) {
  if (-not (($newUserPath -split ';') -contains $p)) {
    if ([string]::IsNullOrWhiteSpace($newUserPath)) { $newUserPath = $p } else { $newUserPath = "$p;$newUserPath" }
  }
}
[System.Environment]::SetEnvironmentVariable('Path', $newUserPath, 'User')

Write-Host ''
Write-Host 'Done. Open a NEW PowerShell, then run:'
Write-Host '  node -v'
Write-Host '  npm -v'
Write-Host '  pi-web doctor'
Write-Host ''
Write-Host 'For this current PowerShell session, you can also run:'
Write-Host "  `$env:Path = '$nodeDir;$userNpmPrefix;' + `$env:Path"
Write-Host '  pi-web doctor'
