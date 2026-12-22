$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host 'Folio - Build Desktop App (Folio.exe)' -ForegroundColor White
Write-Host '--------------------------------------------' -ForegroundColor DarkGray
Write-Host ''

$batPath = $env:SCRIPT_PATH
if (-not $batPath -or -not (Test-Path -LiteralPath $batPath)) {
  throw 'Launcher script path was not provided.'
}

$outDir = $null
try {
  $regPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders'
  $regGuid = '{374DE290-123F-4565-9164-39C4925E467B}'
  $regVal = (Get-ItemProperty -Path $regPath -Name $regGuid -ErrorAction SilentlyContinue).$regGuid
  if (-not [string]::IsNullOrWhiteSpace([string]$regVal)) {
    $outDir = [Environment]::ExpandEnvironmentVariables([string]$regVal).Trim()
  }
} catch {}

if ([string]::IsNullOrWhiteSpace($outDir)) {
  $userProfile = $env:USERPROFILE
  if ([string]::IsNullOrWhiteSpace($userProfile)) {
    $userProfile = [Environment]::GetFolderPath('UserProfile')
  }
  if (-not [string]::IsNullOrWhiteSpace($userProfile)) {
    $outDir = Join-Path $userProfile 'Downloads'
  }
}

if ([string]::IsNullOrWhiteSpace($outDir)) {
  $outDir = Split-Path -Parent $batPath
}
if ([string]::IsNullOrWhiteSpace($outDir)) {
  $outDir = (Get-Location).Path
}
if (-not (Test-Path -LiteralPath $outDir -PathType Container)) {
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}
$exePath = Join-Path $outDir 'Folio.exe'

$cscCandidates = @(
  (Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
  (Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe')
)
$cscPath = $cscCandidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (-not $cscPath) {
  throw 'Built-in Windows .NET Framework 4.x compiler (csc.exe) was not found.'
}

function Extract-Section([string]$text, [string]$name) {
  $startTag = "#__${name}_START__"
  $endTag = "#__${name}_END__"
  $startIdx = $text.IndexOf($startTag, [System.StringComparison]::Ordinal)
  $endIdx = $text.IndexOf($endTag, [System.StringComparison]::Ordinal)
  if ($startIdx -lt 0 -or $endIdx -le $startIdx) {
    throw "Missing embedded section: $name"
  }
  $slice = $text.Substring($startIdx + $startTag.Length, $endIdx - ($startIdx + $startTag.Length))
  return ($slice -replace '\s+', '')
}

$raw = [System.IO.File]::ReadAllText($batPath, [System.Text.Encoding]::UTF8)

$tmpDir = Join-Path $env:TEMP ('folio-build-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null

try {
  Write-Host 'Extracting embedded app bundle ...' -ForegroundColor Gray
  $csPath = Join-Path $tmpDir 'FolioDesktop.cs'
  $zipPath = Join-Path $tmpDir 'app.zip'
  $icoPath = Join-Path $tmpDir 'folio.ico'

  [System.IO.File]::WriteAllBytes($csPath, [Convert]::FromBase64String((Extract-Section $raw 'CS_B64')))
  [System.IO.File]::WriteAllBytes($zipPath, [Convert]::FromBase64String((Extract-Section $raw 'APP_ZIP_B64')))
  [System.IO.File]::WriteAllBytes($icoPath, [Convert]::FromBase64String((Extract-Section $raw 'ICO_B64')))

  $targetExe = $exePath
  $tmpExe = Join-Path $tmpDir 'Folio.exe'

  Write-Host 'Compiling Folio.exe ...' -ForegroundColor Gray
  $compileArgs = @(
    '/nologo',
    '/target:winexe',
    '/optimize+',
    "/out:$tmpExe",
    "/win32icon:$icoPath",
    "/resource:$zipPath,Folio.app.zip",
    '/reference:System.dll',
    '/reference:System.Core.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.Windows.Forms.dll',
    '/reference:System.IO.Compression.dll',
    '/reference:System.IO.Compression.FileSystem.dll',
    $csPath
  )

  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $output = & $cscPath @compileArgs 2>&1
  $compileExit = $LASTEXITCODE
  $ErrorActionPreference = $prevPref
  if ($compileExit -ne 0) {
    Write-Host ($output -join "`r`n") -ForegroundColor Red
    throw "csc.exe failed with exit code $compileExit"
  }

  $copied = $false
  try {
    Copy-Item -LiteralPath $tmpExe -Destination $targetExe -Force
    $copied = $true
  } catch {
    for ($n = 1; $n -le 20; $n++) {
      $suffix = if ($n -eq 1) { 'Folio-new.exe' } else { "Folio-new-$n.exe" }
      $fallbackExe = Join-Path $outDir $suffix
      try {
        Copy-Item -LiteralPath $tmpExe -Destination $fallbackExe -Force
        $targetExe = $fallbackExe
        $copied = $true
        Write-Host "Folio.exe is currently running — saved updated build to $suffix." -ForegroundColor Yellow
        break
      } catch {}
    }
  }
  if (-not $copied) {
    throw "Could not write Folio.exe to $outDir"
  }

  try { Start-Process -FilePath 'ie4uinit.exe' -ArgumentList '-show' -WindowStyle Hidden -ErrorAction SilentlyContinue } catch {}
  Write-Host ''
  Write-Host "Built: $targetExe" -ForegroundColor Green
  Write-Host 'Launching Folio ...' -ForegroundColor Gray
  Start-Process -FilePath $targetExe -WorkingDirectory $outDir
} finally {
  Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
}
