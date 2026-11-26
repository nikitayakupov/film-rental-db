# ============================================================================
#  check-sql.ps1 - статическая проверка SQL-файлов проекта без сервера БД.
#
#  Использование (из папки film-rental-db):
#      powershell -ExecutionPolicy Bypass -File tools/check-sql.ps1
#
#  Что проверяется:
#    1) баланс скобок, кавычек, комментариев и блоков $$ (DELIMITER не мешает);
#    2) внешние ключи ссылаются на существующие таблицу и колонку;
#    3) колонки в INSERT существуют в таблице;
#    4) ссылки вида alias.column в запросах и представлениях указывают
#       на реальные колонки таблиц (по карте схемы);
#    5) в файлах не осталось служебных маркеров-заглушек.
#
#  Скрипт только читает .sql и ничего не меняет.
# ============================================================================

$ErrorActionPreference = 'Stop'
$root  = Split-Path -Parent $PSScriptRoot
$files = Get-ChildItem -Path $root -Recurse -Filter *.sql | Sort-Object FullName
$report = New-Object System.Collections.Generic.List[string]
$failures = 0

function Test-SqlBalance {
    param([string]$text)

    $problems = New-Object System.Collections.Generic.List[string]
    $i = 0; $line = 1; $depth = 0; $stmts = 0
    $inS = $false; $inD = $false; $inLC = $false; $inBC = $false
    $n = $text.Length

    while ($i -lt $n) {
        $c = $text[$i]
        $next = if ($i + 1 -lt $n) { $text[$i + 1] } else { [char]0 }

        if ($c -eq "`n") { $line++; $inLC = $false; $i++; continue }
        if ($inLC) { $i++; continue }
        if ($inBC) {
            if ($c -eq '*' -and $next -eq '/') { $inBC = $false; $i += 2; continue }
            $i++; continue
        }
        if ($inD) {
            if ($c -eq '$' -and $next -eq '$') { $inD = $false; $i += 2; continue }
            $i++; continue
        }
        if ($inS) {
            if ($c -eq "'") {
                if ($next -eq "'") { $i += 2; continue }
                $inS = $false; $i++; continue
            }
            $i++; continue
        }

        if ($c -eq '-' -and $next -eq '-') { $inLC = $true; $i += 2; continue }
        if ($c -eq '/' -and $next -eq '*') { $inBC = $true; $i += 2; continue }
        if ($c -eq "'") { $inS = $true; $i++; continue }
        if ($c -eq '$' -and $next -eq '$') { $inD = $true; $i += 2; continue }

        if ($c -eq '(') { $depth++ }
        elseif ($c -eq ')') {
            $depth--
            if ($depth -lt 0) { $problems.Add("line ${line}: extra closing paren"); $depth = 0 }
        }
        elseif ($c -eq ';' -and $depth -eq 0) { $stmts++ }
        $i++
    }

    if ($inS)  { $problems.Add('unterminated string literal') }
    if ($inD)  { $problems.Add('unterminated dollar block') }
    if ($inBC) { $problems.Add('unterminated comment') }
    if ($depth -ne 0) { $problems.Add("unbalanced parens, depth=$depth") }

    return [pscustomobject]@{ Problems = $problems; Statements = $stmts }
}

function Split-Statements {
    param([string]$text)

    $out = New-Object System.Collections.Generic.List[string]
    $cur = New-Object System.Text.StringBuilder
    $depth = 0; $inS = $false; $i = 0; $n = $text.Length

    while ($i -lt $n) {
        $c = $text[$i]
        $next = if ($i + 1 -lt $n) { $text[$i + 1] } else { [char]0 }
        if ($inS) {
            [void]$cur.Append($c)
            if ($c -eq "'") {
                if ($next -eq "'") { [void]$cur.Append($next); $i += 2; continue }
                $inS = $false
            }
            $i++; continue
        }
        if ($c -eq "'") { $inS = $true; [void]$cur.Append($c); $i++; continue }
        if ($c -eq '(') { $depth++ }
        elseif ($c -eq ')') { $depth-- }
        if ($c -eq ';' -and $depth -eq 0) {
            $out.Add($cur.ToString()); [void]$cur.Clear(); $i++; continue
        }
        [void]$cur.Append($c); $i++
    }
    if ($cur.Length -gt 0) { $out.Add($cur.ToString()) }
    return $out
}

# --- карта таблиц и колонок -------------------------------------------------
$tableMap = @{}
$rxTable = [regex]'(?is)CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*?)\n\)\s*(?:ENGINE|;)'
$allText = ''

foreach ($f in $files) {
    $txt = Get-Content -Raw -LiteralPath $f.FullName
    $allText += $txt + "`n"
    foreach ($m in $rxTable.Matches($txt)) {
        $name = $m.Groups[1].Value.ToLower()
        $cols = New-Object System.Collections.Generic.List[string]
        foreach ($lineItem in ($m.Groups[2].Value -split "`n")) {
            $t = $lineItem.Trim()
            if ($t -match '^(?i)(constraint|primary|unique|foreign|check|index|key|references|on)\b') { continue }
            if ($t -match '^([A-Za-z_][A-Za-z0-9_]*)\s+\S') { $cols.Add($Matches[1].ToLower()) }
        }
        $tableMap[$name] = $cols
    }
}

$report.Add('=== 1. BALANCE (DELIMITER lines stripped) ===')
foreach ($f in $files) {
    $txt = Get-Content -Raw -LiteralPath $f.FullName
    $txt = [regex]::Replace($txt, '(?im)^\s*DELIMITER\s+\S+\s*$', '')
    $txt = $txt.Replace('$$', '')
    $res = Test-SqlBalance -text $txt
    $status = 'OK'
    if ($res.Problems.Count -gt 0) { $status = 'ERRORS: ' + ($res.Problems -join '; '); $failures++ }
    $short = $f.FullName.Replace($root + '\', '')
    $report.Add(('  {0,-24} table_stmts={1,-4} statements={2,-4} {3}' -f $short, $tableMap.Count, $res.Statements, $status))
}

$report.Add('')
$report.Add('=== 2. FOREIGN KEYS ===')
$rxFk = [regex]'(?is)REFERENCES\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)'
$fkCount = 0
foreach ($m in $rxFk.Matches($allText)) {
    $fkCount++
    $tbl = $m.Groups[1].Value.ToLower()
    $col = $m.Groups[2].Value.ToLower()
    if (-not $tableMap.ContainsKey($tbl)) {
        $failures++; $report.Add("  ERROR: FK to unknown table $tbl")
    }
    elseif (-not ($tableMap[$tbl] -contains $col)) {
        $failures++; $report.Add("  ERROR: $tbl has no column $col")
    }
}
$report.Add("  checked: $fkCount")

$report.Add('')
$report.Add('=== 3. INSERT COLUMNS ===')
$rxIns = [regex]'(?is)INSERT\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)'
$insCount = 0
foreach ($m in $rxIns.Matches($allText)) {
    $insCount++
    $tbl = $m.Groups[1].Value.ToLower()
    if (-not $tableMap.ContainsKey($tbl)) { $failures++; $report.Add("  ERROR: INSERT into unknown table $tbl"); continue }
    foreach ($c in ($m.Groups[2].Value -split ',')) {
        $cc = $c.Trim().ToLower()
        if ($cc -eq '') { continue }
        if (-not ($tableMap[$tbl] -contains $cc)) { $failures++; $report.Add("  ERROR: INSERT INTO $tbl -> no column '$cc'") }
    }
}
$report.Add("  checked: $insCount")

$report.Add('')
$report.Add('=== 4. alias.column REFERENCES ===')
$rxAlias = [regex]'(?is)\b(?:from|join)\s+([A-Za-z_][A-Za-z0-9_]*)\s+(?:as\s+)?([A-Za-z_][A-Za-z0-9_]*)\b'
$rxCol   = [regex]'\b([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)\b'
foreach ($f in $files) {
    $txt = Get-Content -Raw -LiteralPath $f.FullName
    $txt = [regex]::Replace($txt, '(?im)^\s*DELIMITER\s+\S+\s*$', '')
    $short = $f.FullName.Replace($root + '\', '')
    $stmts = Split-Statements -text $txt
    $withFrom = 0; $checked = 0; $bad = 0
    foreach ($st in $stmts) {
        if ($st -notmatch '(?i)\bfrom\b') { continue }
        $withFrom++
        $alias = @{}
        foreach ($am in $rxAlias.Matches($st)) {
            $tbl = $am.Groups[1].Value.ToLower()
            $al  = $am.Groups[2].Value.ToLower()
            if ($tbl -eq 'lateral') { continue }
            if ($alias.ContainsKey($al)) { $alias[$al] = '' }
            elseif ($tableMap.ContainsKey($tbl)) { $alias[$al] = $tbl }
        }
        foreach ($cm in $rxCol.Matches($st)) {
            $al = $cm.Groups[1].Value.ToLower()
            $cl = $cm.Groups[2].Value.ToLower()
            if (-not $alias.ContainsKey($al)) { continue }
            $tbl = $alias[$al]
            if ($tbl -eq '') { continue }
            $checked++
            if (-not ($tableMap[$tbl] -contains $cl)) {
                $bad++; $failures++
                $report.Add("  ERROR in ${short}: $al.$cl ($tbl) does not exist")
            }
        }
    }
    $report.Add(('  {0,-24} stmts_with_FROM={1,-4} refs={2,-4} problems={3}' -f $short, $withFrom, $checked, $bad))
}

$report.Add('')
$report.Add('=== 5. LEFTOVER MARKERS ===')
$srcFiles = Get-ChildItem -Path $root -Recurse -Include *.sql, *.md
$markers = Select-String -Path $srcFiles.FullName -Pattern 'CONTINUE>>>|CONTINUE -->' -ErrorAction SilentlyContinue
if ($markers) { foreach ($mk in $markers) { $failures++; $report.Add("  $($mk.Filename):$($mk.LineNumber)") } } else { $report.Add('  none') }

$report.Add('')
$report.Add(('RESULT: {0}' -f $(if ($failures -eq 0) { 'all checks passed' } else { "$failures problem(s) found" })))

$report | Out-File -Encoding utf8 (Join-Path $root 'tools\check-sql.report.txt')
$report | ForEach-Object { Write-Output $_ }
if ($failures -ne 0) { exit 1 }
