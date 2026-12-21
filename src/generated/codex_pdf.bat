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

function Find-EdgeExecutable {
  $candidates = @(
    "$env:ProgramFiles(x86)\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
  )
  foreach ($path in $candidates) {
    if ($path -and (Test-Path -LiteralPath $path)) { return $path }
  }
  $cmd = Get-Command msedge.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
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

$edgePath = Find-EdgeExecutable
if (-not $edgePath) {
  Write-Host 'Microsoft Edge was not found. Install Microsoft Edge to export PDFs.' -ForegroundColor Red
  Read-Host 'Press Enter to exit'
  exit 1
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
  $dlg.Title = 'Save Folio PDF'
  $dlg.Filter = 'PDF Document (*.pdf)|*.pdf'
  $dlg.FileName = (Sanitize-Name $chosen.Title) + '.pdf'
  $dlg.InitialDirectory = [Environment]::GetFolderPath('MyDocuments')

  if ($dlg.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
    continue
  }

  $pdfPath = $dlg.FileName
  $tmpHtml = Join-Path $env:TEMP ('transcript-' + [Guid]::NewGuid().ToString('N') + '.html')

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
  Write-Host 'Rendering PDF via Microsoft Edge headless ...' -ForegroundColor Gray
  $fileUri = ([System.Uri]$tmpHtml).AbsoluteUri
  & $edgePath --headless --disable-gpu --no-pdf-header-footer ("--print-to-pdf=" + $pdfPath) $fileUri | Out-Null
  Start-Sleep -Milliseconds 300
  Remove-Item -LiteralPath $tmpHtml -ErrorAction SilentlyContinue

  if (Test-Path -LiteralPath $pdfPath) {
    Write-Host ''
    Write-Host "Saved PDF to: $pdfPath" -ForegroundColor Green
  } else {
    Write-Host 'Export did not produce a PDF file.' -ForegroundColor Red
  }
  Read-Host 'Press Enter to return to session list'
}
