$ErrorActionPreference = 'Stop'

Write-Host '== Windows Node 22 + pi-web install helper =='

function Test-IsAdmin {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Invoke-Logged {
  param(
    [Parameter(Mandatory=$true)][string]$FilePath,
    [Parameter(Mandatory=$true)][string[]]$ArgumentList
  )

  Write-Host ('> ' + $FilePath + ' ' + ($ArgumentList -join ' '))
  $p = Start-Process -FilePath $FilePath -ArgumentList $ArgumentList -NoNewWindow -Wait -PassThru
  if ($p.ExitCode -ne 0) {
    throw "$FilePath failed with exit code $($p.ExitCode)"
  }
}

$nodeVersion = '22.19.0'
$msi = Join-Path $env:TEMP "node-v$nodeVersion-x64.msi"
$log = Join-Path $env:TEMP "node-v$nodeVersion-install.log"
$url = "https://nodejs.org/dist/v$nodeVersion/node-v$nodeVersion-x64.msi"

Write-Host "Administrator: $(Test-IsAdmin)"
if (-not (Test-IsAdmin)) {
  Write-Host 'This MSI install normally requires Administrator PowerShell.' -ForegroundColor Yellow
  Write-Host 'If install fails with 1603, rerun this script from an elevated PowerShell.' -ForegroundColor Yellow
}

if (-not (Test-Path $msi)) {
  Write-Host "Downloading Node.js v$nodeVersion MSI..."
  Invoke-WebRequest -Uri $url -OutFile $msi
} else {
  Write-Host "Using existing MSI: $msi"
}

Write-Host "Installing Node.js MSI. Log: $log"
$arguments = @('/i', $msi, '/passive', '/norestart', '/L*V', $log)
$p = Start-Process -FilePath 'msiexec.exe' -ArgumentList $arguments -Wait -PassThru
if ($p.ExitCode -ne 0) {
  Write-Host "msiexec failed with exit code $($p.ExitCode). Log: $log" -ForegroundColor Red
  Write-Host 'Last MSI log lines:' -ForegroundColor Yellow
  if (Test-Path $log) { Get-Content $log -Tail 80 }
  throw "msiexec.exe failed with exit code $($p.ExitCode)"
}

$machinePath = [System.Environment]::GetEnvironmentVariable('Path','Machine')
$userPath = [System.Environment]::GetEnvironmentVariable('Path','User')
$env:Path = "$machinePath;$userPath"

Write-Host 'Node version:'
node -v
Write-Host 'npm version:'
npm -v

Write-Host 'Installing pi-web globally...'
npm install -g @jmfederico/pi-web

Write-Host 'pi-web help:'
pi-web --help

Write-Host 'Done. Next manual check:'
Write-Host '  pi-web doctor'
Write-Host '  pi-web install'
Write-Host '  pi-web start'
Write-Host '  pi-web status'
