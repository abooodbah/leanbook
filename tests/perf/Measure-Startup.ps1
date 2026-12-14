[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$ExePath,
    [Parameter(Mandatory = $true)][string]$Label,
    # LEANBOOK or LEANDOC: the prefix of the app's --trace-timing lines.
    [Parameter(Mandatory = $true)][string]$TimingPrefix,
    [string]$Document = '',
    [ValidateRange(1, 50)][int]$Runs = 5,
    [int]$ExitAfterMs = 3000,
    [Parameter(Mandatory = $true)][string]$OutputJson
)

# Launches an app $Runs times after one warm-up launch and records, for each
# run: launch to window-visible, launch to the first rendered page, and the
# peak private bytes of the whole process tree (the app and every WebView2
# process it started), sampled every 100 ms. These are CI runner figures.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-ProcessTree([int]$RootId) {
    $all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId
    $ids = New-Object System.Collections.Generic.HashSet[int]
    [void]$ids.Add($RootId)
    $changed = $true
    while ($changed) {
        $changed = $false
        foreach ($process in $all) {
            if ($ids.Contains([int]$process.ParentProcessId) -and -not $ids.Contains([int]$process.ProcessId)) {
                [void]$ids.Add([int]$process.ProcessId)
                $changed = $true
            }
        }
    }
    return $ids
}

function Get-TreePrivateBytes($Ids) {
    $total = [int64]0
    foreach ($id in $Ids) {
        $process = Get-Process -Id $id -ErrorAction SilentlyContinue
        if ($null -ne $process) {
            try { $total += $process.PrivateMemorySize64 } catch { }
        }
    }
    return $total
}

function Invoke-Run([int]$Index) {
    $stdout = Join-Path $env:RUNNER_TEMP ("perf-{0}-{1}.out" -f $Label, $Index)
    $stderr = Join-Path $env:RUNNER_TEMP ("perf-{0}-{1}.err" -f $Label, $Index)
    $arguments = @('--trace-timing', ('--exit-after-render={0}' -f $ExitAfterMs))
    if ($Document -ne '') { $arguments += $Document }
    $process = Start-Process -FilePath $ExePath -ArgumentList $arguments -PassThru `
        -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    $peak = [int64]0
    $ids = $null
    $deadline = (Get-Date).AddSeconds(90)
    $lastTree = Get-Date '2000-01-01'
    while (-not $process.HasExited -and (Get-Date) -lt $deadline) {
        if (((Get-Date) - $lastTree).TotalMilliseconds -ge 500 -or $null -eq $ids) {
            $ids = Get-ProcessTree $process.Id
            $lastTree = Get-Date
        }
        $bytes = Get-TreePrivateBytes $ids
        if ($bytes -gt $peak) { $peak = $bytes }
        Start-Sleep -Milliseconds 100
    }
    if (-not $process.HasExited) {
        Stop-Process -Id $process.Id -Force
        throw ('{0} run {1} did not exit within 90 s.' -f $Label, $Index)
    }
    # Wait for the WebView2 processes of this run to leave, so the next run
    # starts its own browser.
    $leftDeadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $leftDeadline) {
        $left = @($ids | Where-Object { $_ -ne $process.Id -and (Get-Process -Id $_ -ErrorAction SilentlyContinue) })
        if ($left.Count -eq 0) { break }
        Start-Sleep -Milliseconds 200
    }
    $events = @{}
    foreach ($line in Get-Content -LiteralPath $stdout) {
        if ($line -match ('^{0}_TIMING (\S+) (\d+)' -f $TimingPrefix)) {
            if (-not $events.ContainsKey($Matches[1])) { $events[$Matches[1]] = [int]$Matches[2] }
        }
    }
    return [ordered]@{
        run = $Index
        windowVisibleMs = $events['window-visible']
        renderedMs = $events['rendered']
        peakPrivateMiB = [math]::Round($peak / 1MB, 1)
    }
}

$warmup = Invoke-Run 0
$results = @()
for ($index = 1; $index -le $Runs; $index++) {
    $results += Invoke-Run $index
}

function Get-Summary($Values) {
    $sorted = @($Values | Where-Object { $null -ne $_ } | Sort-Object)
    if ($sorted.Count -eq 0) { return $null }
    $middle = [int][math]::Floor(($sorted.Count - 1) / 2)
    $median = if ($sorted.Count % 2 -eq 1) { $sorted[$middle] } else { ($sorted[$middle] + $sorted[$middle + 1]) / 2 }
    return [ordered]@{ median = $median; min = $sorted[0]; max = $sorted[-1] }
}

$summary = [ordered]@{
    label = $Label
    system = 'windows'
    document = $(if ($Document -ne '') { Split-Path -Leaf $Document } else { '' })
    runs = $Runs
    warmup = $warmup
    results = $results
    windowVisibleMs = Get-Summary ($results | ForEach-Object { $_.windowVisibleMs })
    renderedMs = Get-Summary ($results | ForEach-Object { $_.renderedMs })
    peakPrivateMiB = Get-Summary ($results | ForEach-Object { $_.peakPrivateMiB })
}
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $OutputJson) | Out-Null
$summary | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $OutputJson -Encoding utf8
Write-Host ($summary | ConvertTo-Json -Depth 6)
