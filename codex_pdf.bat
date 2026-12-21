@echo off
setlocal
title Folio - Codex CLI to PDF
set "SCRIPT_PATH=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$c=[IO.File]::ReadAllText($env:SCRIPT_PATH,[Text.Encoding]::UTF8);$p=($c -split ('#__'+'PS__'),2)[1];Invoke-Expression $p"
if errorlevel 1 pause
exit /b
REM ================== EMBEDDED PAYLOAD ==================
#__PS__
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Write-Header {
  Clear-Host
  Write-Host 'Folio - Codex CLI to PDF' -ForegroundColor White
  Write-Host '--------------------------------------------' -ForegroundColor DarkGray
  Write-Host ''
}

function Find-PdfBrowser {
  $pf = $env:ProgramFiles
  $pf86 = ${env:ProgramFiles(x86)}
  $la = $env:LOCALAPPDATA
  $roam = $env:APPDATA
  $pd = $env:ProgramData
  $up = $env:USERPROFILE

  $candidates = @(
    @{ Name = 'Microsoft Edge'; Paths = @("$pf86\Microsoft\Edge\Application\msedge.exe", "$pf\Microsoft\Edge\Application\msedge.exe", "$la\Microsoft\Edge\Application\msedge.exe") },
    @{ Name = 'Microsoft Edge Beta'; Paths = @("$pf86\Microsoft\Edge Beta\Application\msedge.exe", "$pf\Microsoft\Edge Beta\Application\msedge.exe", "$la\Microsoft\Edge Beta\Application\msedge.exe") },
    @{ Name = 'Microsoft Edge Dev'; Paths = @("$pf86\Microsoft\Edge Dev\Application\msedge.exe", "$pf\Microsoft\Edge Dev\Application\msedge.exe", "$la\Microsoft\Edge Dev\Application\msedge.exe") },
    @{ Name = 'Microsoft Edge Canary'; Paths = @("$la\Microsoft\Edge SxS\Application\msedge.exe") },
    @{ Name = 'Google Chrome'; Paths = @("$pf\Google\Chrome\Application\chrome.exe", "$pf86\Google\Chrome\Application\chrome.exe", "$la\Google\Chrome\Application\chrome.exe") },
    @{ Name = 'Google Chrome Beta'; Paths = @("$pf\Google\Chrome Beta\Application\chrome.exe", "$pf86\Google\Chrome Beta\Application\chrome.exe", "$la\Google\Chrome Beta\Application\chrome.exe") },
    @{ Name = 'Google Chrome Dev'; Paths = @("$pf\Google\Chrome Dev\Application\chrome.exe", "$pf86\Google\Chrome Dev\Application\chrome.exe", "$la\Google\Chrome Dev\Application\chrome.exe") },
    @{ Name = 'Google Chrome Canary'; Paths = @("$la\Google\Chrome SxS\Application\chrome.exe") },
    @{ Name = 'Brave'; Paths = @("$pf\BraveSoftware\Brave-Browser\Application\brave.exe", "$pf86\BraveSoftware\Brave-Browser\Application\brave.exe", "$la\BraveSoftware\Brave-Browser\Application\brave.exe") },
    @{ Name = 'Brave Beta'; Paths = @("$pf\BraveSoftware\Brave-Browser-Beta\Application\brave.exe", "$pf86\BraveSoftware\Brave-Browser-Beta\Application\brave.exe", "$la\BraveSoftware\Brave-Browser-Beta\Application\brave.exe") },
    @{ Name = 'Brave Nightly'; Paths = @("$pf\BraveSoftware\Brave-Browser-Nightly\Application\brave.exe", "$pf86\BraveSoftware\Brave-Browser-Nightly\Application\brave.exe", "$la\BraveSoftware\Brave-Browser-Nightly\Application\brave.exe") },
    @{ Name = 'Vivaldi'; Paths = @("$la\Vivaldi\Application\vivaldi.exe", "$pf\Vivaldi\Application\vivaldi.exe", "$pf86\Vivaldi\Application\vivaldi.exe") },
    @{ Name = 'Vivaldi Snapshot'; Paths = @("$la\Vivaldi Snapshot\Application\vivaldi.exe", "$pf\Vivaldi Snapshot\Application\vivaldi.exe") },
    @{ Name = 'Opera'; Paths = @("$la\Programs\Opera\opera.exe", "$pf\Opera\opera.exe", "$pf86\Opera\opera.exe", "$la\Programs\Opera\launcher.exe") },
    @{ Name = 'Opera GX'; Paths = @("$la\Programs\Opera GX\opera.exe", "$pf\Opera GX\opera.exe", "$pf86\Opera GX\opera.exe", "$la\Programs\Opera GX\launcher.exe") },
    @{ Name = 'Opera Beta'; Paths = @("$la\Programs\Opera beta\opera.exe", "$pf\Opera beta\opera.exe") },
    @{ Name = 'Opera Developer'; Paths = @("$la\Programs\Opera developer\opera.exe", "$pf\Opera developer\opera.exe") },
    @{ Name = 'Opera Air'; Paths = @("$la\Programs\Opera Air\opera.exe", "$pf\Opera Air\opera.exe") },
    @{ Name = 'Opera Neon'; Paths = @("$la\Programs\Opera Neon\opera.exe", "$pf\Opera Neon\opera.exe") },
    @{ Name = 'Chromium'; Paths = @("$pf\Chromium\Application\chrome.exe", "$pf86\Chromium\Application\chrome.exe", "$la\Chromium\Application\chrome.exe", "$pf\Chromium\chrome.exe", "$la\Chromium\chrome.exe") },
    @{ Name = 'Ungoogled Chromium'; Paths = @("$pf\Ungoogled Chromium\chrome.exe", "$la\Ungoogled Chromium\chrome.exe", "$pf\ungoogled-chromium\chrome.exe", "$la\ungoogled-chromium\chrome.exe", "$pf\Chromium\Application\chrome.exe") },
    @{ Name = 'Thorium'; Paths = @("$la\Thorium\Application\thorium.exe", "$pf\Thorium\Application\thorium.exe", "$pf86\Thorium\Application\thorium.exe", "$la\Programs\Thorium\thorium.exe") },
    @{ Name = 'Supermium'; Paths = @("$pf\Supermium\chrome.exe", "$pf86\Supermium\chrome.exe", "$la\Supermium\chrome.exe") },
    @{ Name = 'Cromite'; Paths = @("$pf\Cromite\chrome.exe", "$la\Cromite\chrome.exe", "$la\Programs\Cromite\chrome.exe") },
    @{ Name = 'Helium'; Paths = @("$la\imput\Helium\Application\chrome.exe", "$pf\imput\Helium\Application\chrome.exe", "$la\Programs\Helium\helium.exe", "$pf\Helium\helium.exe", "$la\Helium\Application\helium.exe") },
    @{ Name = 'Iridium'; Paths = @("$pf\Iridium\iridium.exe", "$pf86\Iridium\iridium.exe", "$la\Iridium\iridium.exe") },
    @{ Name = 'SRWare Iron'; Paths = @("$pf\SRWare Iron (64-Bit)\chrome.exe", "$pf\SRWare Iron\chrome.exe", "$pf86\SRWare Iron\chrome.exe", "$la\SRWare Iron\chrome.exe") },
    @{ Name = 'Yandex Browser'; Paths = @("$la\Yandex\YandexBrowser\Application\browser.exe", "$pf\Yandex\YandexBrowser\Application\browser.exe", "$pf86\Yandex\YandexBrowser\Application\browser.exe") },
    @{ Name = 'Yandex Browser Beta'; Paths = @("$la\Yandex\YandexBrowser Beta\Application\browser.exe", "$pf\Yandex\YandexBrowser Beta\Application\browser.exe") },
    @{ Name = 'Naver Whale'; Paths = @("$pf\Naver\Naver Whale\Application\whale.exe", "$pf86\Naver\Naver Whale\Application\whale.exe", "$la\Naver\Naver Whale\Application\whale.exe") },
    @{ Name = 'Samsung Internet'; Paths = @("$pf\Samsung\Samsung Internet\Application\samsunginternet.exe", "$la\Samsung\Samsung Internet\Application\samsunginternet.exe") },
    @{ Name = 'Cent Browser'; Paths = @("$la\CentBrowser\Application\chrome.exe", "$pf\CentBrowser\Application\chrome.exe", "$pf86\CentBrowser\Application\chrome.exe") },
    @{ Name = 'Slimjet'; Paths = @("$pf\Slimjet\slimjet.exe", "$pf86\Slimjet\slimjet.exe", "$la\Slimjet\slimjet.exe") },
    @{ Name = 'Coc Coc'; Paths = @("$pf\CocCoc\Browser\Application\browser.exe", "$pf86\CocCoc\Browser\Application\browser.exe", "$la\CocCoc\Browser\Application\browser.exe") },
    @{ Name = 'Avast Secure Browser'; Paths = @("$pf\AVAST Software\Browser\Application\AvastBrowser.exe", "$pf86\AVAST Software\Browser\Application\AvastBrowser.exe", "$la\AVAST Software\Browser\Application\AvastBrowser.exe") },
    @{ Name = 'AVG Secure Browser'; Paths = @("$pf\AVG\Browser\Application\AVGBrowser.exe", "$pf86\AVG\Browser\Application\AVGBrowser.exe", "$la\AVG\Browser\Application\AVGBrowser.exe") },
    @{ Name = 'CCleaner Browser'; Paths = @("$pf\CCleaner Browser\Application\CCleanerBrowser.exe", "$pf86\CCleaner Browser\Application\CCleanerBrowser.exe") },
    @{ Name = 'Norton Private Browser'; Paths = @("$pf\Norton\Browser\Application\NortonBrowser.exe", "$pf86\Norton\Browser\Application\NortonBrowser.exe", "$la\Norton\Browser\Application\NortonBrowser.exe") },
    @{ Name = 'Comodo Dragon'; Paths = @("$pf\Comodo\Dragon\dragon.exe", "$pf86\Comodo\Dragon\dragon.exe") },
    @{ Name = 'Epic Privacy Browser'; Paths = @("$la\Epic Privacy Browser\Installer\epic.exe", "$la\Epic Privacy Browser\epic.exe", "$pf\Epic Privacy Browser\epic.exe") },
    @{ Name = 'Ghost Browser'; Paths = @("$la\GhostBrowser\Application\ghost.exe", "$pf\GhostBrowser\Application\ghost.exe") },
    @{ Name = 'Zoho Ulaa'; Paths = @("$la\Zoho\Ulaa\Application\ulaa.exe", "$pf\Zoho\Ulaa\Application\ulaa.exe", "$pf86\Zoho\Ulaa\Application\ulaa.exe") },
    @{ Name = 'Sidekick'; Paths = @("$la\Sidekick\Application\sidekick.exe", "$pf\Sidekick\Application\sidekick.exe", "$la\Programs\Sidekick\sidekick.exe") },
    @{ Name = 'Wavebox'; Paths = @("$la\WaveboxApp\Application\wavebox.exe", "$pf\WaveboxApp\Application\wavebox.exe", "$pf\Wavebox\wavebox.exe", "$la\Programs\Wavebox\wavebox.exe") },
    @{ Name = 'Shift'; Paths = @("$la\Programs\shift\Shift.exe", "$pf\Shift\Shift.exe") },
    @{ Name = 'Blisk'; Paths = @("$la\Blisk\Application\blisk.exe", "$pf\Blisk\Application\blisk.exe", "$pf86\Blisk\Application\blisk.exe") },
    @{ Name = 'Polypane'; Paths = @("$la\Programs\Polypane\Polypane.exe", "$pf\Polypane\Polypane.exe") },
    @{ Name = 'Island'; Paths = @("$pf\Island\Island\Application\island.exe", "$la\Island\Island\Application\island.exe") },
    @{ Name = 'Perplexity Comet'; Paths = @("$la\Perplexity\Comet\Application\comet.exe", "$pf\Perplexity\Comet\Application\comet.exe") },
    @{ Name = 'Dia'; Paths = @("$la\Dia\Application\Dia.exe", "$pf\Dia\Application\Dia.exe", "$la\Microsoft\WindowsApps\Dia.exe") },
    @{ Name = 'Arc'; Paths = @("$la\Arc\Application\Arc.exe", "$pf\Arc\Application\Arc.exe", "$la\Microsoft\WindowsApps\Arc.exe") },
    @{ Name = 'Tempest Browser'; Paths = @("$la\Tempest\Browser\Application\tempest.exe", "$pf\Tempest\Browser\Application\tempest.exe") },
    @{ Name = 'Aloha Browser'; Paths = @("$pf\Aloha Mobile\Aloha\aloha.exe", "$la\Aloha Mobile\Aloha\aloha.exe", "$pf86\Aloha Mobile\Aloha\aloha.exe") },
    @{ Name = 'Viasat Browser'; Paths = @("$pf\Viasat\Viasat Browser\Application\viasatbrowser.exe", "$la\Viasat\Viasat Browser\Application\viasatbrowser.exe") },
    @{ Name = 'Colibri'; Paths = @("$pf\Colibri\colibri.exe", "$la\Colibri\colibri.exe") },
    @{ Name = 'Catsxp'; Paths = @("$pf\CatsxpSoftware\Catsxp-Browser\Application\catsxp.exe", "$la\CatsxpSoftware\Catsxp-Browser\Application\catsxp.exe") },
    @{ Name = 'Twinkstar'; Paths = @("$pf\Twinkstar\twinkstar.exe", "$la\Twinkstar\twinkstar.exe", "$pf86\Twinkstar\twinkstar.exe") },
    @{ Name = 'Kinza'; Paths = @("$la\Kinza\Application\kinza.exe", "$pf\Kinza\Application\kinza.exe", "$pf86\Kinza\Application\kinza.exe") },
    @{ Name = 'Sleipnir'; Paths = @("$pf\Fenrir Inc\Sleipnir5\bin\sleipnir.exe", "$pf86\Fenrir Inc\Sleipnir5\bin\sleipnir.exe") },
    @{ Name = 'Maxthon'; Paths = @("$la\Maxthon\Application\Maxthon.exe", "$pf\Maxthon\Application\Maxthon.exe", "$pf86\Maxthon\Application\Maxthon.exe") },
    @{ Name = 'QQ Browser'; Paths = @("$pf\Tencent\QQBrowser\QQBrowser.exe", "$pf86\Tencent\QQBrowser\QQBrowser.exe", "$la\Tencent\QQBrowser\QQBrowser.exe") },
    @{ Name = '360 Secure Browser'; Paths = @("$roam\360se6\Application\360se.exe", "$la\360\360se6\Application\360se.exe", "$pf86\360\360se6\Application\360se.exe") },
    @{ Name = '360 Extreme Browser'; Paths = @("$la\360Chrome\Chrome\Application\360chrome.exe", "$pf86\360\360Chrome\Chrome\Application\360chrome.exe", "$la\360ChromeX\Chrome\Application\360ChromeX.exe") },
    @{ Name = 'Sogou Explorer'; Paths = @("$pf86\Sogou\SogouExplorer\SogouExplorer.exe", "$la\Sogou\SogouExplorer\SogouExplorer.exe") },
    @{ Name = 'UC Browser'; Paths = @("$pf86\UCBrowser\Application\UCBrowser.exe", "$la\UCBrowser\Application\UCBrowser.exe") },
    @{ Name = 'Baidu Browser'; Paths = @("$pf86\baidubrowser\baidubrowser.exe", "$la\baidubrowser\baidubrowser.exe") },
    @{ Name = '2345 Explorer'; Paths = @("$pf86\2345Soft\2345Explorer\2345Explorer.exe", "$la\2345Soft\2345Explorer\2345Explorer.exe") },
    @{ Name = 'Liebao'; Paths = @("$pf86\liebao\liebao.exe", "$la\liebao\liebao.exe") },
    @{ Name = 'Mail.Ru Atom'; Paths = @("$la\Mail.Ru\Atom\Application\atom.exe", "$pf\Mail.Ru\Atom\Application\atom.exe") },
    @{ Name = 'Torch'; Paths = @("$la\Torch\Application\torch.exe", "$pf86\Torch\Application\torch.exe") },
    @{ Name = 'Orbitum'; Paths = @("$la\Orbitum\Application\orbitum.exe", "$pf86\Orbitum\Application\orbitum.exe") },
    @{ Name = 'Qianxin Browser'; Paths = @("$pf\Qianxin\SafeBrowser\Application\qaxbrowser.exe", "$pf86\Qianxin\SafeBrowser\Application\qaxbrowser.exe") },
    @{ Name = 'CryptoTab Browser'; Paths = @("$la\CryptoTab Browser\Application\browser.exe", "$pf\CryptoTab Browser\Application\browser.exe", "$pf86\CryptoTab Browser\Application\browser.exe") },
    @{ Name = 'Herond'; Paths = @("$la\HerondLabs\Herond-Browser\Application\herond.exe", "$pf\HerondLabs\Herond-Browser\Application\herond.exe") },
    @{ Name = 'Mises Browser'; Paths = @("$la\Mises\Application\mises.exe", "$pf\Mises\Application\mises.exe") },
    @{ Name = 'Chedot'; Paths = @("$la\Chedot\Application\chedot.exe", "$pf86\Chedot\Application\chedot.exe") },
    @{ Name = 'Coowon'; Paths = @("$la\Coowon\Coowon\Application\coowon.exe", "$pf86\Coowon\Coowon\Application\coowon.exe") },
    @{ Name = 'DCBrowser'; Paths = @("$la\DCBrowser\Application\DCBrowser.exe", "$pf86\DCBrowser\Application\DCBrowser.exe") },
    @{ Name = 'Chrome (ProgramData)'; Paths = @("$pd\Google\Chrome\Application\chrome.exe") }
  )

  foreach ($entry in $candidates) {
    foreach ($path in $entry.Paths) {
      if ($path -and $path -notmatch '^\\' -and (Test-Path -LiteralPath $path -PathType Leaf)) {
        return [PSCustomObject]@{ Name = $entry.Name; Path = $path }
      }
    }
  }

  $regExes = @(
    @{ Name = 'Microsoft Edge'; Exe = 'msedge.exe' },
    @{ Name = 'Google Chrome'; Exe = 'chrome.exe' },
    @{ Name = 'Brave'; Exe = 'brave.exe' },
    @{ Name = 'Vivaldi'; Exe = 'vivaldi.exe' },
    @{ Name = 'Opera'; Exe = 'opera.exe' },
    @{ Name = 'Thorium'; Exe = 'thorium.exe' },
    @{ Name = 'Helium'; Exe = 'helium.exe' },
    @{ Name = 'Iridium'; Exe = 'iridium.exe' },
    @{ Name = 'Yandex / Coc Coc'; Exe = 'browser.exe' },
    @{ Name = 'Naver Whale'; Exe = 'whale.exe' },
    @{ Name = 'Samsung Internet'; Exe = 'samsunginternet.exe' },
    @{ Name = 'Slimjet'; Exe = 'slimjet.exe' },
    @{ Name = 'Avast Secure Browser'; Exe = 'AvastBrowser.exe' },
    @{ Name = 'AVG Secure Browser'; Exe = 'AVGBrowser.exe' },
    @{ Name = 'CCleaner Browser'; Exe = 'CCleanerBrowser.exe' },
    @{ Name = 'Norton Private Browser'; Exe = 'NortonBrowser.exe' },
    @{ Name = 'Comodo Dragon'; Exe = 'dragon.exe' },
    @{ Name = 'Epic Privacy Browser'; Exe = 'epic.exe' },
    @{ Name = 'Ghost Browser'; Exe = 'ghost.exe' },
    @{ Name = 'Zoho Ulaa'; Exe = 'ulaa.exe' },
    @{ Name = 'Sidekick'; Exe = 'sidekick.exe' },
    @{ Name = 'Wavebox'; Exe = 'wavebox.exe' },
    @{ Name = 'Shift'; Exe = 'Shift.exe' },
    @{ Name = 'Blisk'; Exe = 'blisk.exe' },
    @{ Name = 'Polypane'; Exe = 'Polypane.exe' },
    @{ Name = 'Island'; Exe = 'island.exe' },
    @{ Name = 'Perplexity Comet'; Exe = 'comet.exe' },
    @{ Name = 'Dia'; Exe = 'Dia.exe' },
    @{ Name = 'Arc'; Exe = 'Arc.exe' },
    @{ Name = 'Tempest Browser'; Exe = 'tempest.exe' },
    @{ Name = 'Aloha Browser'; Exe = 'aloha.exe' },
    @{ Name = 'Viasat Browser'; Exe = 'viasatbrowser.exe' },
    @{ Name = 'Colibri'; Exe = 'colibri.exe' },
    @{ Name = 'Catsxp'; Exe = 'catsxp.exe' },
    @{ Name = 'Twinkstar'; Exe = 'twinkstar.exe' },
    @{ Name = 'Kinza'; Exe = 'kinza.exe' },
    @{ Name = 'Sleipnir'; Exe = 'sleipnir.exe' },
    @{ Name = 'Maxthon'; Exe = 'Maxthon.exe' },
    @{ Name = 'QQ Browser'; Exe = 'QQBrowser.exe' },
    @{ Name = '360 Secure Browser'; Exe = '360se.exe' },
    @{ Name = '360 Extreme Browser'; Exe = '360chrome.exe' },
    @{ Name = '360 Extreme Browser X'; Exe = '360ChromeX.exe' },
    @{ Name = 'Sogou Explorer'; Exe = 'SogouExplorer.exe' },
    @{ Name = 'UC Browser'; Exe = 'UCBrowser.exe' },
    @{ Name = 'Baidu Browser'; Exe = 'baidubrowser.exe' },
    @{ Name = '2345 Explorer'; Exe = '2345Explorer.exe' },
    @{ Name = 'Liebao'; Exe = 'liebao.exe' },
    @{ Name = 'Mail.Ru Atom'; Exe = 'atom.exe' },
    @{ Name = 'Torch'; Exe = 'torch.exe' },
    @{ Name = 'Orbitum'; Exe = 'orbitum.exe' },
    @{ Name = 'Qianxin Browser'; Exe = 'qaxbrowser.exe' },
    @{ Name = 'CryptoTab Browser'; Exe = 'cryptotabbrowser.exe' },
    @{ Name = 'Herond'; Exe = 'herond.exe' },
    @{ Name = 'Mises Browser'; Exe = 'mises.exe' },
    @{ Name = 'Chedot'; Exe = 'chedot.exe' },
    @{ Name = 'Coowon'; Exe = 'coowon.exe' },
    @{ Name = 'DCBrowser'; Exe = 'DCBrowser.exe' },
    @{ Name = 'Baidu Spark'; Exe = 'spark.exe' },
    @{ Name = 'Prisma Access Browser'; Exe = 'pab.exe' }
  )

  $exeLookup = @{}
  foreach ($rk in $regExes) {
    $exeLookup[$rk.Exe.ToLowerInvariant()] = $rk.Name
  }

  foreach ($rk in $regExes) {
    foreach ($root in @('HKLM:', 'HKCU:')) {
      $key = "$root\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$($rk.Exe)"
      if (Test-Path -LiteralPath $key) {
        try {
          $val = [string](Get-ItemProperty -LiteralPath $key).'(default)'
          $val = $val.Trim().Trim('"')
          if ($val -and (Test-Path -LiteralPath $val -PathType Leaf)) {
            return [PSCustomObject]@{ Name = $rk.Name; Path = $val }
          }
        } catch {}
      }
    }
  }

  foreach ($root in @('HKLM:', 'HKCU:')) {
    $smiRoot = "$root\SOFTWARE\Clients\StartMenuInternet"
    if (-not (Test-Path -LiteralPath $smiRoot)) { continue }
    $items = Get-ChildItem -LiteralPath $smiRoot -ErrorAction SilentlyContinue
    foreach ($item in $items) {
      $cmdKey = Join-Path $item.PSPath 'shell\open\command'
      if (-not (Test-Path -LiteralPath $cmdKey)) { continue }
      try {
        $rawCmd = [string](Get-ItemProperty -LiteralPath $cmdKey).'(default)'
        $exePath = ''
        if ($rawCmd -match '^\s*"([^"]+\.exe)"') { $exePath = $matches[1] }
        elseif ($rawCmd -match '^\s*([^\s]+\.exe)') { $exePath = $matches[1] }
        if ($exePath -and (Test-Path -LiteralPath $exePath -PathType Leaf)) {
          $leaf = [System.IO.Path]::GetFileName($exePath).ToLowerInvariant()
          if ($exeLookup.ContainsKey($leaf)) {
            return [PSCustomObject]@{ Name = $exeLookup[$leaf]; Path = $exePath }
          }
        }
      } catch {}
    }
  }

  foreach ($rk in $regExes) {
    $cmd = Get-Command $rk.Exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd -and $cmd.Source -and (Test-Path -LiteralPath $cmd.Source -PathType Leaf)) {
      return [PSCustomObject]@{ Name = $rk.Name; Path = $cmd.Source }
    }
  }

  $globPatterns = @(
    @{ Name = 'Chromium (Scoop)'; Pattern = "$up\scoop\apps\*\current\chrome.exe" },
    @{ Name = 'Brave (Scoop)'; Pattern = "$up\scoop\apps\brave*\current\brave.exe" },
    @{ Name = 'Vivaldi (Scoop)'; Pattern = "$up\scoop\apps\vivaldi*\current\vivaldi.exe" },
    @{ Name = 'Thorium (Scoop)'; Pattern = "$up\scoop\apps\thorium*\current\thorium.exe" },
    @{ Name = 'Helium (Scoop)'; Pattern = "$up\scoop\apps\helium*\current\*.exe" },
    @{ Name = 'Opera (Scoop)'; Pattern = "$up\scoop\apps\opera*\current\opera.exe" },
    @{ Name = 'Chromium (Playwright)'; Pattern = "$la\ms-playwright\chromium*\chrome-win*\chrome.exe" },
    @{ Name = 'Chrome (Puppeteer)'; Pattern = "$up\.cache\puppeteer\chrome\*\*\chrome.exe" },
    @{ Name = 'Arc (WindowsApps)'; Pattern = "$pf\WindowsApps\TheBrowserCompany.Arc*\Arc.exe" },
    @{ Name = 'Chromium (Local)'; Pattern = "$la\chromium*\chrome-win*\chrome.exe" }
  )
  foreach ($gp in $globPatterns) {
    if (-not $gp.Pattern -or $gp.Pattern -match '^\\') { continue }
    try {
      $found = Get-Item -Path $gp.Pattern -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($found -and $found.FullName -and $exeLookup.ContainsKey($found.Name.ToLowerInvariant())) {
        return [PSCustomObject]@{ Name = $gp.Name; Path = $found.FullName }
      }
    } catch {}
  }

  return $null
}

function Html-Encode([string]$s) {
  if ([string]::IsNullOrEmpty($s)) { return '' }
  return [System.Net.WebUtility]::HtmlEncode($s)
}

function Format-TimestampOffset([string]$raw) {
  if ([string]::IsNullOrWhiteSpace($raw)) { return '' }
  $dto = [DateTimeOffset]::MinValue
  if ([DateTimeOffset]::TryParse($raw, [ref]$dto)) {
    $local = $dto.ToLocalTime()
    $off = $local.Offset
    $sign = if ($off.TotalMinutes -ge 0) { '+' } else { '-' }
    $absH = [Math]::Abs($off.Hours).ToString('00')
    $absM = [Math]::Abs($off.Minutes).ToString('00')
    return $local.ToString('yyyy-MM-dd HH:mm:ss') + " $sign$absH$absM"
  }
  return $raw
}

function Format-Inline([string]$raw) {
  $enc = Html-Encode $raw
  $enc = [regex]::Replace($enc, '``([^`]+(?:`[^`]+)*)``', '<code>$1</code>')
  $enc = [regex]::Replace($enc, '`([^`]+)`', '<code>$1</code>')
  $enc = [regex]::Replace($enc, '\*\*([^*]+)\*\*', '<strong>$1</strong>')
  $enc = [regex]::Replace($enc, '(?<!\*)\*([^*]+)\*(?!\*)', '<em>$1</em>')
  return $enc
}

function Convert-SimpleMarkdown([string]$text) {
  if ([string]::IsNullOrEmpty($text)) { return '' }
  $lines = $text -replace "`r`n", "`n" -split "`n"
  $sb = New-Object System.Text.StringBuilder
  $inCode = $false
  $codeLang = ''
  $codeBuf = New-Object System.Collections.Generic.List[string]
  $inList = $false
  $listTag = 'ul'
  $inTable = $false

  foreach ($line in $lines) {
    if ($line.Trim() -match '^```(.*)$') {
      if ($inCode) {
        [void]$sb.AppendLine('<div class="code-wrap">')
        if ($codeLang) { [void]$sb.AppendLine('<div class="code-lang">' + (Html-Encode $codeLang) + '</div>') }
        [void]$sb.AppendLine('<pre><code>' + (Html-Encode ($codeBuf -join "`n")) + '</code></pre></div>')
        $codeBuf.Clear()
        $codeLang = ''
        $inCode = $false
      } else {
        if ($inList) { [void]$sb.AppendLine("</$listTag>"); $inList = $false }
        if ($inTable) { [void]$sb.AppendLine('</tbody></table></div>'); $inTable = $false }
        $codeLang = $matches[1].Trim()
        $inCode = $true
      }
      continue
    }
    if ($inCode) {
      $codeBuf.Add($line)
      continue
    }
    $t = $line.Trim()
    if ([string]::IsNullOrEmpty($t)) {
      if ($inList) { [void]$sb.AppendLine("</$listTag>"); $inList = $false }
      if ($inTable) { [void]$sb.AppendLine('</tbody></table></div>'); $inTable = $false }
      continue
    }
    if ($t -match '^(\*{3,}|-{3,}|_{3,})$') {
      if ($inList) { [void]$sb.AppendLine("</$listTag>"); $inList = $false }
      if ($inTable) { [void]$sb.AppendLine('</tbody></table></div>'); $inTable = $false }
      [void]$sb.AppendLine('<hr />')
      continue
    }
    if ($t -match '^\|.*\|$') {
      if ($t -match '^\|[\s:-]+\|$') { continue }
      $cells = $t.Trim('|') -split '\|'
      if (-not $inTable) {
        if ($inList) { [void]$sb.AppendLine("</$listTag>"); $inList = $false }
        [void]$sb.AppendLine('<div class="table-wrap"><table><thead><tr>')
        foreach ($c in $cells) { [void]$sb.Append('<th>' + (Format-Inline $c.Trim()) + '</th>') }
        [void]$sb.AppendLine('</tr></thead><tbody>')
        $inTable = $true
      } else {
        [void]$sb.Append('<tr>')
        foreach ($c in $cells) { [void]$sb.Append('<td>' + (Format-Inline $c.Trim()) + '</td>') }
        [void]$sb.AppendLine('</tr>')
      }
      continue
    }
    if ($t -match '^(#{1,6})\s+(.*)$') {
      if ($inList) { [void]$sb.AppendLine("</$listTag>"); $inList = $false }
      if ($inTable) { [void]$sb.AppendLine('</tbody></table></div>'); $inTable = $false }
      $lvl = $matches[1].Length
      [void]$sb.AppendLine("<h$lvl>" + (Format-Inline $matches[2]) + "</h$lvl>")
      continue
    }
    if ($t -match '^[-*+]\s+(.*)$') {
      if ($inTable) { [void]$sb.AppendLine('</tbody></table></div>'); $inTable = $false }
      if (-not $inList -or $listTag -ne 'ul') {
        if ($inList) { [void]$sb.AppendLine("</$listTag>") }
        [void]$sb.AppendLine('<ul>')
        $inList = $true
        $listTag = 'ul'
      }
      [void]$sb.AppendLine('<li>' + (Format-Inline $matches[1]) + '</li>')
      continue
    }
    if ($t -match '^\d+\.\s+(.*)$') {
      if ($inTable) { [void]$sb.AppendLine('</tbody></table></div>'); $inTable = $false }
      if (-not $inList -or $listTag -ne 'ol') {
        if ($inList) { [void]$sb.AppendLine("</$listTag>") }
        [void]$sb.AppendLine('<ol>')
        $inList = $true
        $listTag = 'ol'
      }
      [void]$sb.AppendLine('<li>' + (Format-Inline $matches[1]) + '</li>')
      continue
    }
    if ($t -match '^>\s?(.*)$') {
      if ($inList) { [void]$sb.AppendLine("</$listTag>"); $inList = $false }
      if ($inTable) { [void]$sb.AppendLine('</tbody></table></div>'); $inTable = $false }
      [void]$sb.AppendLine('<blockquote>' + (Format-Inline $matches[1]) + '</blockquote>')
      continue
    }
    if ($inList) { [void]$sb.AppendLine("</$listTag>"); $inList = $false }
    if ($inTable) { [void]$sb.AppendLine('</tbody></table></div>'); $inTable = $false }
    [void]$sb.AppendLine('<p>' + (Format-Inline $line) + '</p>')
  }

  if ($inCode -and $codeBuf.Count -gt 0) {
    [void]$sb.AppendLine('<div class="code-wrap">')
    if ($codeLang) { [void]$sb.AppendLine('<div class="code-lang">' + (Html-Encode $codeLang) + '</div>') }
    [void]$sb.AppendLine('<pre><code>' + (Html-Encode ($codeBuf -join "`n")) + '</code></pre></div>')
  }
  if ($inList) { [void]$sb.AppendLine("</$listTag>") }
  if ($inTable) { [void]$sb.AppendLine('</tbody></table></div>') }
  return $sb.ToString()
}

function Sanitize-Name([string]$name) {
  $clean = $name -replace '[<>:"/\\|?*]', '' -replace '\s+', '-' -replace '-+', '-'
  $clean = $clean.Trim('-', '.')
  if ([string]::IsNullOrWhiteSpace($clean)) { return 'codex-transcript' }
  if ($clean.Length -gt 80) { return $clean.Substring(0, 80) }
  return $clean
}

$codexRoot = Join-Path $env:USERPROFILE '.codex'
$sessionsRoot = Join-Path $codexRoot 'sessions'
$indexPath = Join-Path $codexRoot 'session_index.jsonl'

Write-Header

if (-not (Test-Path -LiteralPath $sessionsRoot)) {
  Write-Host "No Codex sessions folder found at: $sessionsRoot" -ForegroundColor Yellow
  Read-Host 'Press Enter to exit'
  exit 1
}

$pdfBrowser = Find-PdfBrowser
if (-not $pdfBrowser) {
  Write-Host 'No Chromium browser (Edge/Chrome/Brave/Vivaldi) found.' -ForegroundColor Yellow
  Write-Host 'Chats will export as standalone printable HTML instead (press Ctrl+P to save PDF).' -ForegroundColor DarkGray
  Start-Sleep -Milliseconds 1200
}

$indexTitles = @{}
if (Test-Path -LiteralPath $indexPath) {
  Get-Content -LiteralPath $indexPath -Encoding UTF8 | ForEach-Object {
    $ln = $_.Trim()
    if (-not $ln) { return }
    try {
      $obj = $ln | ConvertFrom-Json
      if ($obj.id -and $obj.thread_name) {
        $indexTitles[[string]$obj.id] = [string]$obj.thread_name
      }
    } catch {}
  }
}

Write-Host "Scanning $sessionsRoot ..." -ForegroundColor Gray
$files = Get-ChildItem -LiteralPath $sessionsRoot -Filter '*.jsonl' -Recurse -File -ErrorAction SilentlyContinue
$sessions = @{}

foreach ($file in $files) {
  $sid = $null
  $cwd = ''
  $cliVersion = ''
  $isSubagent = $false
  $pending = New-Object System.Collections.Generic.List[object]

  foreach ($line in [System.IO.File]::ReadLines($file.FullName, [System.Text.Encoding]::UTF8)) {
    $trim = $line.Trim()
    if (-not $trim) { continue }
    try {
      $rec = $trim | ConvertFrom-Json
    } catch { continue }

    if ($rec.type -eq 'session_meta' -and $rec.payload) {
      if ($rec.payload.session_id) { $sid = [string]$rec.payload.session_id }
      elseif ($rec.payload.id) { $sid = [string]$rec.payload.id }
      if ($rec.payload.cwd) { $cwd = [string]$rec.payload.cwd }
      if ($rec.payload.cli_version) { $cliVersion = [string]$rec.payload.cli_version }
      if ($rec.payload.source -and $rec.payload.source.PSObject.Properties['subagent'] -and $null -ne $rec.payload.source.subagent) {
        $isSubagent = $true
      }
      continue
    }

    if ($rec.type -ne 'event_msg' -or -not $rec.payload -or $rec.payload.type -ne 'item_completed') {
      continue
    }
    $item = $rec.payload.item
    if (-not $item) { continue }
    $role = $null
    if ($item.type -eq 'UserMessage') { $role = 'User' }
    elseif ($item.type -eq 'AgentMessage') { $role = 'Codex' }
    else { continue }

    $parts = New-Object System.Collections.Generic.List[string]
    $images = New-Object System.Collections.Generic.List[string]
    if ($item.content -is [string]) {
      $parts.Add($item.content)
    } elseif ($item.content) {
      foreach ($p in $item.content) {
        if ($p.type -eq 'local_image' -or $p.type -eq 'image') {
          if ($p.path) { $images.Add([System.IO.Path]::GetFileName([string]$p.path)) }
        } elseif ($p.text) {
          $parts.Add([string]$p.text)
        }
      }
    }
    $bodyText = ($parts -join "`n").Trim()
    if (-not $bodyText -and $images.Count -eq 0) { continue }
    $ts = if ($item.timestamp) { [string]$item.timestamp } elseif ($rec.timestamp) { [string]$rec.timestamp } else { '' }
    $itemId = if ($item.id) { [string]$item.id } else { '' }
    $pending.Add([PSCustomObject]@{
      ItemId = $itemId
      Role = $role
      Timestamp = $ts
      Text = $bodyText
      Images = $images.ToArray()
      SourceFile = $file.FullName
    })
  }

  if (-not $sid) {
    $sid = [System.IO.Path]::GetFileNameWithoutExtension($file.Name)
  }
  if ($pending.Count -eq 0) { continue }

  if (-not $sessions.ContainsKey($sid)) {
    $sessions[$sid] = [PSCustomObject]@{
      Id = $sid
      Title = ''
      Cwd = $cwd
      CliVersion = $cliVersion
      IsSubagent = $isSubagent
      Messages = New-Object System.Collections.Generic.List[object]
      Seen = New-Object System.Collections.Generic.HashSet[string]
      FirstTs = ''
      LastTs = ''
      PartCount = 0
    }
  }
  $s = $sessions[$sid]
  if ($cwd -and -not $s.Cwd) { $s.Cwd = $cwd }
  if ($cliVersion -and -not $s.CliVersion) { $s.CliVersion = $cliVersion }
  if ($isSubagent) { $s.IsSubagent = $true }
  foreach ($m in $pending) {
    $key = if ($m.ItemId) { $m.Role + '|' + $m.ItemId + '|' + $m.Text } else { $m.Role + '|' + $m.Timestamp + '|' + $m.Text }
    if ($s.Seen.Add($key)) {
      $s.Messages.Add($m)
    }
  }
}

$allList = @()
foreach ($s in $sessions.Values) {
  $sorted = @($s.Messages | Sort-Object Timestamp)
  $s.Messages = New-Object System.Collections.Generic.List[object]
  $partMap = @{}
  $nextPart = 1
  foreach ($m in $sorted) {
    if (-not $partMap.ContainsKey($m.SourceFile)) {
      $partMap[$m.SourceFile] = $nextPart
      $nextPart++
    }
    $m | Add-Member -NotePropertyName PartNumber -NotePropertyValue $partMap[$m.SourceFile] -Force
    $s.Messages.Add($m)
  }
  $s.PartCount = $partMap.Count
  if ($sorted.Count -gt 0) {
    $s.FirstTs = $sorted[0].Timestamp
    $s.LastTs = $sorted[-1].Timestamp
  }
  if ($indexTitles.ContainsKey($s.Id)) {
    $s.Title = $indexTitles[$s.Id]
  } else {
    $firstUser = $sorted | Where-Object { $_.Role -eq 'User' -and $_.Text } | Select-Object -First 1
    if ($firstUser) {
      $line = ($firstUser.Text -split "`r?`n")[0].Trim()
      $s.Title = if ($line.Length -gt 72) { $line.Substring(0, 69) + '...' } else { $line }
    } else {
      $s.Title = 'Session ' + $s.Id.Substring(0, [Math]::Min(8, $s.Id.Length))
    }
  }
  $allList += $s
}

$showSubagents = $false
while ($true) {
  Write-Header
  $visible = @($allList | Where-Object { $showSubagents -or (-not $_.IsSubagent) } | Sort-Object LastTs -Descending)
  $hiddenCount = $allList.Count - $visible.Count
  Write-Host ("Found {0} sessions ({1} subagent logs hidden)" -f $visible.Count, $hiddenCount) -ForegroundColor Gray
  Write-Host ''

  if ($visible.Count -eq 0) {
    Write-Host 'No chats to display. Press S to show subagents or Q to quit.' -ForegroundColor Yellow
  } else {
    for ($i = 0; $i -lt $visible.Count; $i++) {
      $item = $visible[$i]
      $tag = if ($item.IsSubagent) { ' [SUBAGENT]' } else { '' }
      $dateStr = if ($item.LastTs.Length -ge 10) { $item.LastTs.Substring(0, 10) } else { 'unknown' }
      Write-Host ("[{0}] {1}{2}" -f ($i + 1), $item.Title, $tag) -ForegroundColor White
      Write-Host ("    {0} | {1} msgs | {2}" -f $dateStr, $item.Messages.Count, $item.Cwd) -ForegroundColor DarkGray
    }
  }

  Write-Host ''
  $choice = Read-Host 'Select number to export PDF, S to toggle subagents, or Q to quit'
  if ($choice -match '^[Qq]$') { exit 0 }
  if ($choice -match '^[Ss]$') { $showSubagents = -not $showSubagents; continue }

  $idx = 0
  if (-not [int]::TryParse($choice, [ref]$idx) -or $idx -lt 1 -or $idx -gt $visible.Count) {
    continue
  }

  $chosen = $visible[$idx - 1]
  $dlg = New-Object System.Windows.Forms.SaveFileDialog
  if ($pdfBrowser) {
    $dlg.Title = 'Save Folio PDF'
    $dlg.Filter = 'PDF Document (*.pdf)|*.pdf|Printable HTML (*.html)|*.html'
    $dlg.FileName = (Sanitize-Name $chosen.Title) + '.pdf'
  } else {
    $dlg.Title = 'Save Printable Folio HTML'
    $dlg.Filter = 'Printable HTML (*.html)|*.html'
    $dlg.FileName = (Sanitize-Name $chosen.Title) + '.html'
  }
  $dlg.InitialDirectory = [Environment]::GetFolderPath('MyDocuments')

  if ($dlg.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
    continue
  }

  $outPath = $dlg.FileName
  $saveAsHtml = $outPath.ToLower().EndsWith('.html') -or (-not $pdfBrowser)
  $tmpHtml = if ($saveAsHtml) { $outPath } else { Join-Path $env:TEMP ('folio-' + [Guid]::NewGuid().ToString('N') + '.html') }

  $cards = New-Object System.Text.StringBuilder
  $msgNum = 0
  $lastPart = 0
  foreach ($m in $chosen.Messages) {
    $msgNum++
    if ($chosen.PartCount -gt 1 -and $m.PartNumber -ne $lastPart) {
      $lastPart = $m.PartNumber
      [void]$cards.AppendLine('<div class="part" id="part-' + $lastPart + '"><span>Part ' + $lastPart + '</span></div>')
    }
    $isUser = $m.Role -eq 'User'
    $allowBreak = if ($m.Text.Length -gt 750 -or $m.Images.Count -gt 0) { ' allow-break' } else { '' }
    $headClass = if ($isUser) { 'msg-head head-user' } else { 'msg-head head-codex' }
    $roleClass = if ($isUser) { 'role-user' } else { 'role-codex' }
    $tsFmt = Format-TimestampOffset $m.Timestamp
    [void]$cards.AppendLine('<section class="msg' + $allowBreak + '">')
    [void]$cards.AppendLine('<div class="' + $headClass + '"><span class="' + $roleClass + '">#' + $msgNum + ' &middot; ' + $m.Role + '</span><span class="ts">' + (Html-Encode $tsFmt) + '</span></div>')
    [void]$cards.AppendLine('<div class="msg-body">')
    foreach ($img in $m.Images) {
      [void]$cards.AppendLine('<div class="img-note">[Attached image: ' + (Html-Encode $img) + ']</div>')
    }
    [void]$cards.AppendLine((Convert-SimpleMarkdown $m.Text))
    [void]$cards.AppendLine('</div></section>')
  }

  $timeStart = Format-TimestampOffset $chosen.FirstTs
  $timeEnd = Format-TimestampOffset $chosen.LastTs
  $timeMeta = if ($timeStart -and $timeEnd -and $timeStart -ne $timeEnd) { "$timeStart — $timeEnd" } elseif ($timeStart) { $timeStart } else { $timeEnd }
  $cliMeta = if ($chosen.CliVersion) { '<span><strong>Codex CLI:</strong> ' + (Html-Encode $chosen.CliVersion) + '</span>' } else { '' }

  $html = @"
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>$(Html-Encode $chosen.Title)</title>
<style>
  @page {
    margin: 14mm 14mm 16mm 14mm;
  }

  * {
    box-sizing: border-box;
  }

  body {
    font-family: "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    color: #111111;
    background: #ffffff;
    margin: 0;
    padding: 24px;
    font-size: 9.5pt;
    line-height: 1.55;
  }

  .doc-sheet {
    max-width: 816px;
    margin: 0 auto;
  }

  .doc-header {
    border-bottom: 1px solid #d4d4d4;
    padding-bottom: 12px;
    margin-bottom: 16px;
  }

  h1.doc-title {
    font-size: 18pt;
    font-weight: 600;
    letter-spacing: -0.015em;
    margin: 0 0 8px 0;
    color: #0a0a0a;
    line-height: 1.25;
  }

  .meta {
    font-family: "Geist Mono", Consolas, ui-monospace, monospace;
    font-size: 7.8pt;
    color: #525252;
    line-height: 1.55;
  }

  .meta-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
  }

  .meta strong {
    color: #262626;
  }

  .part {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 18px 0 12px 0;
  }

  .part::before,
  .part::after {
    content: "";
    flex: 1;
    border-top: 1px dashed #cfcfcf;
  }

  .part span {
    font-family: "Geist Mono", Consolas, ui-monospace, monospace;
    font-size: 7.4pt;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #737373;
  }

  .msg {
    border: 1px solid #d4d4d4;
    background: #ffffff;
    margin-bottom: 12px;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .msg.allow-break {
    break-inside: auto;
    page-break-inside: auto;
  }

  .msg-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    font-size: 8pt;
    border-bottom: 1px solid #e5e5e5;
  }

  .head-user {
    background: #eff6ff;
    border-bottom-color: #bfdbfe;
  }

  .head-codex {
    background: #ecfdf5;
    border-bottom-color: #a7f3d0;
  }

  .role-user {
    font-weight: 600;
    color: #1d4ed8;
  }

  .role-codex {
    font-weight: 600;
    color: #047857;
  }

  .ts {
    font-family: "Geist Mono", Consolas, ui-monospace, monospace;
    font-size: 7.6pt;
    color: #525252;
  }

  .msg-body {
    padding: 10px 14px;
    overflow-wrap: anywhere;
  }

  .msg-body h1,
  .msg-body h2 {
    font-size: 11.5pt;
    font-weight: 600;
    margin: 14px 0 6px 0;
    color: #0a0a0a;
  }

  .msg-body h3 {
    font-size: 10.2pt;
    font-weight: 600;
    margin: 12px 0 5px 0;
    color: #0a0a0a;
  }

  .msg-body h4,
  .msg-body h5,
  .msg-body h6 {
    font-size: 9.5pt;
    font-weight: 600;
    margin: 10px 0 4px 0;
    color: #171717;
  }

  .msg-body p {
    margin: 6px 0;
    white-space: pre-wrap;
  }

  .msg-body ul,
  .msg-body ol {
    margin: 6px 0;
    padding-left: 20px;
  }

  .msg-body li {
    margin: 2px 0;
  }

  .code-wrap {
    border: 1px solid #d4d4d4;
    background: #fafafa;
    margin: 8px 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .code-lang {
    font-family: "Geist Mono", Consolas, ui-monospace, monospace;
    font-size: 7.2pt;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #737373;
    background: #f3f4f6;
    border-bottom: 1px solid #e5e5e5;
    padding: 3px 8px;
  }

  pre {
    margin: 0;
    padding: 9px 10px;
    background: #fafafa;
    white-space: pre-wrap;
    word-break: break-word;
    overflow-wrap: anywhere;
    font-family: "Geist Mono", Consolas, ui-monospace, monospace;
    font-size: 8.2pt;
    line-height: 1.5;
    color: #171717;
  }

  code {
    font-family: "Geist Mono", Consolas, ui-monospace, monospace;
    font-size: 8.4pt;
    background: #f4f4f5;
    border: 1px solid #e4e4e7;
    padding: 0.5px 4px;
    overflow-wrap: anywhere;
  }

  pre code {
    background: none;
    border: none;
    padding: 0;
    font-size: inherit;
  }

  .table-wrap {
    overflow-x: auto;
    margin: 8px 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  table {
    border-collapse: collapse;
    width: 100%;
    font-size: 8.5pt;
  }

  th,
  td {
    border: 1px solid #d4d4d4;
    padding: 5px 8px;
    text-align: left;
    vertical-align: top;
  }

  th {
    background: #f4f4f5;
    font-weight: 600;
  }

  tr:nth-child(even) td {
    background: #fafafa;
  }

  blockquote {
    border: 1px solid #e5e5e5;
    background: #fafafa;
    margin: 8px 0;
    padding: 6px 12px;
    color: #404040;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  hr {
    border: none;
    border-top: 1px solid #d4d4d4;
    margin: 12px 0;
  }

  .img-note {
    font-family: "Geist Mono", Consolas, ui-monospace, monospace;
    font-size: 8pt;
    border: 1px solid #d4d4d4;
    padding: 5px 9px;
    margin-bottom: 8px;
    background: #fafafa;
    color: #404040;
  }

  .img-fig {
    margin: 8px 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .img-fig img {
    display: block;
    max-width: 100%;
    height: auto;
    border: 1px solid #e5e5e5;
  }

  .img-fig figcaption {
    margin-top: 4px;
    text-align: center;
    font-family: "Geist Mono", Consolas, ui-monospace, monospace;
    font-size: 7.5pt;
    color: #737373;
  }

  a {
    color: #1d4ed8;
    text-decoration: underline;
    overflow-wrap: anywhere;
  }

  @media print {
    body {
      padding: 0;
    }

    .doc-sheet {
      max-width: none;
    }

    a {
      color: #111111;
    }
  }
</style>
</head>
<body>
  <article class="doc-sheet">
    <header class="doc-header">
      <h1 class="doc-title">$(Html-Encode $chosen.Title)</h1>
      <div class="meta">
        <div class="meta-row">
          <span><strong>Session:</strong> $(Html-Encode $chosen.Id)</span>
          <span><strong>Workspace:</strong> $(Html-Encode $chosen.Cwd)</span>
        </div>
        <div class="meta-row">
          <span><strong>Messages:</strong> $($chosen.Messages.Count)</span>
          <span><strong>Time:</strong> $(Html-Encode $timeMeta)</span>
          $cliMeta
        </div>
      </div>
    </header>
    $($cards.ToString())
  </article>
</body>
</html>
"@

  [System.IO.File]::WriteAllText($tmpHtml, $html, [System.Text.Encoding]::UTF8)

  if ($saveAsHtml) {
    Write-Host ''
    Write-Host "Saved printable HTML to: $tmpHtml" -ForegroundColor Green
    Write-Host 'Opening in your default browser — press Ctrl+P to save as PDF.' -ForegroundColor Gray
    Start-Process $tmpHtml
  } else {
    Write-Host ("Rendering PDF via {0} headless ..." -f $pdfBrowser.Name) -ForegroundColor Gray
    $fileUri = ([System.Uri]$tmpHtml).AbsoluteUri
    & $pdfBrowser.Path --headless --disable-gpu --no-pdf-header-footer ("--print-to-pdf=" + $outPath) $fileUri | Out-Null
    Start-Sleep -Milliseconds 300
    Remove-Item -LiteralPath $tmpHtml -ErrorAction SilentlyContinue

    if (Test-Path -LiteralPath $outPath) {
      Write-Host ''
      Write-Host "Saved PDF to: $outPath" -ForegroundColor Green
    } else {
      Write-Host 'Export did not produce a PDF file.' -ForegroundColor Red
    }
  }
  Read-Host 'Press Enter to return to session list'
}
