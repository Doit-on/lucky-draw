<#
  audit-rules.ps1 — Automated Engineering Standards v2.1 Verification Gate
  Lucky Draw 0-100 (Profile A: Zero-Build WebApp + GAS)
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$fails = @()
$passes = @()

function Check($name, $ok, $detail) {
  if ($ok) {
    $script:passes += "[PASS] $name"
    Write-Host "[PASS] $name" -ForegroundColor Green
  } else {
    $script:fails += "[FAIL] $name -> $detail"
    Write-Host "[FAIL] $name -> $detail" -ForegroundColor Red
  }
}

# 1. File size gate (< 500 lines hard ceiling)
$sourceFiles = Get-ChildItem -Path $root -Recurse -File | Where-Object {
  $_.Extension -in @('.html', '.css', '.js', '.gs')
}
$overLimit = @()
foreach ($f in $sourceFiles) {
  $lines = (Get-Content $f.FullName -Encoding UTF8).Count
  if ($lines -gt 500) { $overLimit += "$($f.Name) ($lines lines)" }
}
Check "File Size Gate (all <= 500 lines)" ($overLimit.Count -eq 0) ($overLimit -join ', ')

# 2. JS & GAS syntax check via node --check
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCmd) {
  $syntaxErrors = @()
  foreach ($f in ($sourceFiles | Where-Object { $_.Extension -in @('.js', '.gs') })) {
    $tmpPath = $f.FullName
    if ($f.Extension -eq '.gs') {
      $tmpPath = Join-Path $env:TEMP ($f.BaseName + '_check.js')
      Copy-Item $f.FullName $tmpPath -Force
    }
    $out = & node --check $tmpPath 2>&1
    if ($LASTEXITCODE -ne 0) { $syntaxErrors += "$($f.Name): $out" }
    if ($f.Extension -eq '.gs' -and (Test-Path $tmpPath)) { Remove-Item $tmpPath -Force }
  }
  Check "Syntax Check (node --check all .js & .gs)" ($syntaxErrors.Count -eq 0) ($syntaxErrors -join ' | ')
}

# 3. Zero secrets / zero plaintext PIN / zero Sheet ID in code
$secretHits = @()
foreach ($f in $sourceFiles) {
  $txt = Get-Content $f.FullName -Raw -Encoding UTF8
  if ($txt -match '9642093|1UCSkTaeolIJ6puUJR8XngtCoatT9WEu_YLQCK0lHrZw') {
    $secretHits += $f.Name
  }
}
Check "Zero Hardcoded Secrets/PIN/SheetID" ($secretHits.Count -eq 0) ($secretHits -join ', ')

# 4. Player Stateless check (no localStorage/sessionStorage in player.js)
$playerTxt = Get-Content (Join-Path $root 'js\player.js') -Raw -Encoding UTF8
Check "Player Stateless (no localStorage/sessionStorage)" ($playerTxt -notmatch 'localStorage|sessionStorage') "Found storage reference in player.js"

# 5. Cross-file API Action Contract (config.js <-> Code.gs)
$cfgTxt = Get-Content (Join-Path $root 'js\config.js') -Raw -Encoding UTF8
$codeGsTxt = Get-Content (Join-Path $root 'backend_gas\Code.gs') -Raw -Encoding UTF8
$actionMatches = [regex]::Matches($cfgTxt, ":\s*'([a-zA-Z0-9_]+)'")
$missingActions = @()
foreach ($m in $actionMatches) {
  $val = $m.Groups[1].Value
  if ($val -in @('1.0.0','1.1.0','1.2.0','1.3.0','PROD','AUTO','DEFAULT','NEW_YEAR','CHINESE_NEW_YEAR','SONGKRAN','LOY_KRATHONG')) { continue }
  if ($cfgTxt -match "ACTIONS\s*:\s*\{[\s\S]*?'$val'") {
    if ($codeGsTxt -notmatch "case '$val':") { $missingActions += $val }
  }
}
Check "API Action Contract (config.js -> Code.gs)" ($missingActions.Count -eq 0) ("Missing in Code.gs: " + ($missingActions -join ', '))

# 6. Cross-file DOM ID Contract
$domPairs = @(
  @{ Html = 'index.html'; Js = @('js\player.js') },
  @{ Html = 'admin.html'; Js = @('js\admin.js', 'js\admin-prizes.js', 'js\admin-employees.js', 'js\admin-restrictions.js') },
  @{ Html = 'report.html'; Js = @('js\report.js') }
)
$missingIds = @()
foreach ($pair in $domPairs) {
  $htmlTxt = Get-Content (Join-Path $root $pair.Html) -Raw -Encoding UTF8
  foreach ($jsRel in $pair.Js) {
    $jsTxt = Get-Content (Join-Path $root $jsRel) -Raw -Encoding UTF8
    $idMatches = [regex]::Matches($jsTxt, "getElementById\('([^']+)'\)")
    foreach ($im in $idMatches) {
      $id = $im.Groups[1].Value
      if ($htmlTxt -notmatch "id=""$id""") {
        $missingIds += "$jsRel -> #$id not in $($pair.Html)"
      }
    }
  }
}
Check "DOM ID Cross-File Contract" ($missingIds.Count -eq 0) ($missingIds -join ' | ')

# 7. GAS Zero-Destruction Lock (no public top-level destructive functions)
$gsFiles = $sourceFiles | Where-Object { $_.Extension -eq '.gs' }
$badTopLevel = @()
foreach ($gf in $gsFiles) {
  $txt = Get-Content $gf.FullName -Raw -Encoding UTF8
  $fnMatches = [regex]::Matches($txt, '(?m)^function\s+([a-zA-Z0-9_]+)\s*\(')
  foreach ($fm in $fnMatches) {
    $fnName = $fm.Groups[1].Value
    if ($fnName -notin @('doGet', 'doPost') -and -not $fnName.EndsWith('_')) {
      $badTopLevel += "$($gf.Name)::$fnName"
    }
  }
}
Check "GAS Zero-Destruction Lock (only doGet/doPost public)" ($badTopLevel.Count -eq 0) ($badTopLevel -join ', ')

# 8. Sarabun + Print A4 + UTF-8 BOM + Cache-Busting
$cssTxt = Get-Content (Join-Path $root 'css\style.css') -Raw -Encoding UTF8
$apiTxt = Get-Content (Join-Path $root 'js\api.js') -Raw -Encoding UTF8
Check "TH Sarabun + @media print A4 in style.css" ($cssTxt -match 'Sarabun' -and $cssTxt -match '@media print' -and $cssTxt -match 'size:\s*A4') "Missing Sarabun or A4 print"
Check "UTF-8 BOM in CSV export (api.js)" ($apiTxt -match '\\uFEFF') "Missing UTF-8 BOM"
Check "Brand Logo asset exists (assets/logo.png)" (Test-Path (Join-Path $root 'assets\logo.png')) "Missing assets/logo.png"

Write-Host ""
Write-Host "Summary: $($passes.Count) PASS, $($fails.Count) FAIL" -ForegroundColor Cyan
if ($fails.Count -gt 0) { exit 1 }
exit 0
