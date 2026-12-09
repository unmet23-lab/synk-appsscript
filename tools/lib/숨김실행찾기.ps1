# Windows 작업 스케줄러 예약 설치 스크립트 공용 숨김 실행기 선택 도우미.
# - SYNK_HIDDEN_RUN_LEGACY=1 이 아니고 synk-hidden-run.exe가 실제 파일(심볼릭 링크 제외)로 있으면 Rust 런처(Mode = 'rust')를 우선 선택한다.
# - 그 외에는 기존 pythonw.exe + tools\숨김실행.py(Mode = 'python')로 폴백한다.
# - Windows PowerShell 5.1과 PowerShell 7 모두에서 동작한다.

function Get-SynkHiddenRunLocalBase {
    if ($env:LOCALAPPDATA) { return $env:LOCALAPPDATA }
    return [Environment]::GetFolderPath('LocalApplicationData')
}

function Get-SynkHiddenRunDefaultExe {
    $localBase = Get-SynkHiddenRunLocalBase
    if (-not $localBase) { return '' }
    return (Join-Path $localBase 'SYNK\hidden-run\synk-hidden-run.exe')
}

function Test-SynkHiddenRunRegularFile {
    param([string]$Path)
    if (-not $Path) { return $false }
    try {
        if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
        $item = Get-Item -LiteralPath $Path -Force -ErrorAction Stop
        if ($item.PSIsContainer) { return $false }
        if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { return $false }
        return $true
    } catch {
        return $false
    }
}

function Get-SynkDefaultPythonwPath {
    $localBase = Get-SynkHiddenRunLocalBase
    if ($localBase) {
        $pinned = Join-Path $localBase 'Python\pythoncore-3.14-64\pythonw.exe'
        if (Test-SynkHiddenRunRegularFile -Path $pinned) { return $pinned }
    }
    $candidates = @(Get-Command pythonw.exe -CommandType Application -All -ErrorAction SilentlyContinue)
    foreach ($c in $candidates) {
        if ($c -and $c.Source -and (Test-SynkHiddenRunRegularFile -Path $c.Source)) {
            return $c.Source
        }
    }
    if ($localBase) { return (Join-Path $localBase 'Python\pythoncore-3.14-64\pythonw.exe') }
    return ''
}

function Get-SynkDefaultPythonPath {
    param([string]$PreferredPythonw = '')
    if ($PreferredPythonw) {
        $companion = Join-Path (Split-Path -Parent $PreferredPythonw) 'python.exe'
        if (Test-SynkHiddenRunRegularFile -Path $companion) { return $companion }
    }
    $candidates = @(Get-Command python.exe -CommandType Application -All -ErrorAction SilentlyContinue)
    foreach ($c in $candidates) {
        if ($c -and $c.Source -and (Test-SynkHiddenRunRegularFile -Path $c.Source)) {
            return $c.Source
        }
    }
    $localBase = Get-SynkHiddenRunLocalBase
    if ($localBase) {
        $pinned = Join-Path $localBase 'Python\pythoncore-3.14-64\python.exe'
        if (Test-SynkHiddenRunRegularFile -Path $pinned) { return $pinned }
    }
    return ''
}

function Test-SynkSameFullPath {
    param(
        [string]$PathA,
        [string]$PathB
    )
    if (-not $PathA -or -not $PathB) { return $false }
    $a = $PathA.Trim().Trim('"')
    $b = $PathB.Trim().Trim('"')
    if (-not $a -or -not $b) { return $false }
    if ($a -notmatch '^(?:[A-Za-z]:[\\/]|\\\\)' -or $b -notmatch '^(?:[A-Za-z]:[\\/]|\\\\)') { return $false }
    try {
        $fullA = [System.IO.Path]::GetFullPath($a).TrimEnd('\', '/')
        $fullB = [System.IO.Path]::GetFullPath($b).TrimEnd('\', '/')
        return [string]::Equals($fullA, $fullB, [System.StringComparison]::OrdinalIgnoreCase)
    } catch {
        return $false
    }
}

function Split-SynkTaskArguments {
    param([string]$Text = '')
    $words = New-Object 'System.Collections.Generic.List[string]'
    if ($null -eq $Text) { return ,$words.ToArray() }
    $n = $Text.Length
    $i = 0
    while ($true) {
        while ($i -lt $n -and ($Text[$i] -eq [char]' ' -or $Text[$i] -eq [char]"`t")) { $i++ }
        if ($i -ge $n) { break }
        $word = New-Object System.Text.StringBuilder
        $quoted = $false
        while ($i -lt $n) {
            $ch = $Text[$i]
            if (-not $quoted -and ($ch -eq [char]' ' -or $ch -eq [char]"`t")) { break }
            if ($ch -eq [char]'\') {
                $k = 0
                while ($i + $k -lt $n -and $Text[$i + $k] -eq [char]'\') { $k++ }
                if ($i + $k -lt $n -and $Text[$i + $k] -eq [char]'"') {
                    [void]$word.Append([char]'\', [int][Math]::Floor($k / 2))
                    $i += $k
                    if ($k % 2 -eq 1) { [void]$word.Append([char]'"'); $i++ }
                } else {
                    [void]$word.Append([char]'\', $k)
                    $i += $k
                }
                continue
            }
            if ($ch -eq [char]'"') {
                if ($quoted -and $i + 1 -lt $n -and $Text[$i + 1] -eq [char]'"') {
                    [void]$word.Append([char]'"')
                    $i += 2
                    continue
                }
                $quoted = -not $quoted
                $i++
                continue
            }
            [void]$word.Append($ch)
            $i++
        }
        $words.Add($word.ToString())
    }
    return ,$words.ToArray()
}

function Resolve-SynkHiddenRunAction {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$RepoRoot,
        [Parameter(Mandatory = $true)][string]$ScriptPath,
        [int]$LimitSeconds = 0,
        [string]$ScriptArgs = '',
        [string]$PythonwPath = '',
        [string]$HiddenRunExe = '',
        [string]$NodePath = '',
        [string[]]$EnvVars = @()
    )

    if (-not $RepoRoot) { throw 'RepoRoot 경로가 비어 있습니다.' }
    if (-not $ScriptPath) { throw 'ScriptPath 경로가 비어 있습니다.' }
    if ($RepoRoot -match '["\r\n]') { throw "RepoRoot 경로에 따옴표나 줄바꿈을 넣을 수 없습니다: $RepoRoot" }
    if ($ScriptPath -match '["\r\n]') { throw "ScriptPath 경로에 따옴표나 줄바꿈을 넣을 수 없습니다: $ScriptPath" }
    if ($ScriptPath.EndsWith('\')) { throw "ScriptPath 경로는 역슬래시로 끝날 수 없습니다: $ScriptPath" }
    if ($LimitSeconds -lt 0) { throw "LimitSeconds는 0 이상이어야 합니다: $LimitSeconds" }
    if ($ScriptArgs -match '[\r\n]') { throw 'ScriptArgs에 줄바꿈을 넣을 수 없습니다.' }
    if ($NodePath) {
        if ($NodePath -match '["\r\n]') { throw "NodePath 경로에 따옴표나 줄바꿈을 넣을 수 없습니다: $NodePath" }
        if ($NodePath.EndsWith('\')) { throw "NodePath 경로는 역슬래시로 끝날 수 없습니다: $NodePath" }
    }

    $validatedEnvVars = New-Object 'System.Collections.Generic.List[string]'
    foreach ($ev in @($EnvVars)) {
        if ($null -eq $ev -or $ev -eq '') { throw 'EnvVars 항목이 비어 있습니다.' }
        if ($ev -match '["\r\n\x00]') { throw "EnvVars 항목에 따옴표·줄바꿈·널 문자를 넣을 수 없습니다: $ev" }
        if ($ev -notmatch '^[^=\r\n\x00]+=.*$') { throw "EnvVars 항목은 KEY=VALUE 형식이어야 합니다: $ev" }
        if ($ev.EndsWith('\')) { throw "EnvVars 항목은 역슬래시로 끝날 수 없습니다: $ev" }
        $validatedEnvVars.Add($ev)
    }

    $legacyLauncher = Join-Path $RepoRoot 'tools\숨김실행.py'
    $rustExe = if ($HiddenRunExe) { $HiddenRunExe } else { Get-SynkHiddenRunDefaultExe }

    $quotedScript = '"{0}"' -f $ScriptPath
    $tail = if ($LimitSeconds -gt 0) { '--한도 {0} {1}' -f $LimitSeconds, $quotedScript } else { $quotedScript }
    $trimmedArgs = if ($null -ne $ScriptArgs) { $ScriptArgs.Trim() } else { '' }
    if ($trimmedArgs) {
        $tail = '{0} {1}' -f $tail, $trimmedArgs
    }

    $rustParts = New-Object 'System.Collections.Generic.List[string]'
    if ($NodePath) {
        $rustParts.Add(('--노드 "{0}"' -f $NodePath))
    }
    foreach ($ev in $validatedEnvVars) {
        $rustParts.Add(('--환경 "{0}"' -f $ev))
    }
    $rustParts.Add($tail)
    $rustArgs = $rustParts -join ' '

    if ($env:SYNK_HIDDEN_RUN_LEGACY -ne '1' -and (Test-SynkHiddenRunRegularFile -Path $rustExe)) {
        return [pscustomobject]@{
            Mode           = 'rust'
            Execute        = $rustExe
            Arguments      = $rustArgs
            RustArguments  = $rustArgs
            Launcher       = $rustExe
            LegacyLauncher = $legacyLauncher
            RustExe        = $rustExe
            ScriptPath     = $ScriptPath
        }
    }

    $py = if ($PythonwPath) { $PythonwPath } else { Get-SynkDefaultPythonwPath }
    $pyArgs = '-X utf8 -B "{0}" {1}' -f $legacyLauncher, $tail
    return [pscustomobject]@{
        Mode           = 'python'
        Execute        = $py
        Arguments      = $pyArgs
        RustArguments  = $rustArgs
        Launcher       = $legacyLauncher
        LegacyLauncher = $legacyLauncher
        RustExe        = $rustExe
        ScriptPath     = $ScriptPath
    }
}
