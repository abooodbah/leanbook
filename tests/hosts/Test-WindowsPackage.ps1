[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$ZipPath
)

# The Windows release ZIP through its whole life on a CI runner account:
# extract it, open a generated book from the extracted folder, check the
# installer without installing, install for the current user, check that
# .epub files are offered to LeanBook (Open With, Default Apps and, when
# nothing else owns .epub, the default), open the book from the installed
# copy with the command line Explorer uses, uninstall, and then compare the
# registry and the files with how they were before. It changes HKCU and
# %LOCALAPPDATA%; run it on a CI runner, not on a desktop you use.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$local = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
$installDir = Join-Path $local 'Programs\LeanBook'
$shortcut = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::StartMenu)) 'Programs\LeanBook.lnk'
$work = Join-Path ([IO.Path]::GetTempPath()) ('leanbook-package-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null

function Fail([string]$Message) { throw $Message }

# Everything LeanBook may touch, as text, so before and after compare exactly.
function Get-State {
    $lines = [Collections.Generic.List[string]]::new()
    $keys = @('Software\LeanBook\Capabilities', 'Software\Classes\LeanBook.Book',
        'Software\Classes\Applications\LeanBook.exe', 'Software\RegisteredApplications',
        'Software\Microsoft\Windows\CurrentVersion\App Paths\LeanBook.exe',
        'Software\Microsoft\Windows\CurrentVersion\Uninstall\LeanBook',
        'Software\Classes\.epub', 'Software\Classes\.epub\OpenWithProgids')
    foreach ($key in $keys) {
        $handle = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($key, $false)
        if ($null -eq $handle) { $lines.Add("HKCU\$key (absent)"); continue }
        try {
            foreach ($name in ($handle.GetValueNames() | Sort-Object)) {
                # RegisteredApplications is shared with other apps.
                if ($key -eq 'Software\RegisteredApplications' -and $name -ne 'LeanBook') { continue }
                $lines.Add(('HKCU\{0} [{1}] = {2}' -f $key, $name, $handle.GetValue($name)))
            }
            $lines.Add(('HKCU\{0} subkeys: {1}' -f $key, (($handle.GetSubKeyNames() | Sort-Object) -join ',')))
        } finally { $handle.Dispose() }
    }
    foreach ($path in @($installDir, $shortcut)) {
        $lines.Add(('{0}: {1}' -f $path, (Test-Path -LiteralPath $path)))
    }
    $lines
}

# Opens the book with --smoke-test and the given arguments in a profile of
# its own, with no assets folder named, and returns the smoke line.
function Open-Book([string]$Exe, [string[]]$Arguments) {
    $profile = Join-Path $work ('profile-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $profile | Out-Null
    $out = Join-Path $profile 'out.txt'
    $err = Join-Path $profile 'err.txt'
    $saved = @{}
    foreach ($name in 'LEANBOOK_ASSETS_DIR', 'LEANBOOK_SMOKE_EXPECT', 'LEANBOOK_TEST_DATA_DIR') {
        $saved[$name] = [Environment]::GetEnvironmentVariable($name)
    }
    try {
        [Environment]::SetEnvironmentVariable('LEANBOOK_ASSETS_DIR', $null)
        [Environment]::SetEnvironmentVariable('LEANBOOK_SMOKE_EXPECT', 'book')
        [Environment]::SetEnvironmentVariable('LEANBOOK_TEST_DATA_DIR', (Join-Path $profile 'data'))
        $process = Start-Process -FilePath $Exe -ArgumentList $Arguments -PassThru -NoNewWindow `
            -RedirectStandardOutput $out -RedirectStandardError $err
        if (-not $process.WaitForExit(120000)) { $process.Kill(); Fail "LeanBook did not finish: $Exe" }
    } finally {
        foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name, $saved[$name]) }
    }
    $text = (Get-Content -LiteralPath $out -Raw -ErrorAction SilentlyContinue) + (Get-Content -LiteralPath $err -Raw -ErrorAction SilentlyContinue)
    $line = @($text -split "`r?`n" | Where-Object { $_ -match 'LeanBook Windows smoke: ' })[0]
    if ($line -notmatch 'smoke: PASS') { Fail ("LeanBook did not show the book from {0}: {1}" -f $Exe, $text) }
    $line.Substring(0, [Math]::Min(120, $line.Length))
}

try {
    python (Join-Path $repoRoot 'tests\fixtures\make_books.py') (Join-Path $work 'books') --only small | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail 'The test book could not be made.' }
    $book = Join-Path $work 'books\small.epub'

    $before = @(Get-State)
    if (Test-Path -LiteralPath $installDir) { Fail "A previous install exists at $installDir." }

    Write-Host '== Extracted ZIP'
    $extract = Join-Path $work 'zip'
    Expand-Archive -LiteralPath $ZipPath -DestinationPath $extract
    $root = @(Get-ChildItem -LiteralPath $extract -Directory)[0].FullName
    foreach ($relative in 'LeanBook.exe', 'WebView2Loader.dll', 'assets\reader.html', 'assets\reader.js',
        'assets\text.js', 'assets\find.js', 'tools\leanbook-inspect.exe', 'INSTALL.txt', 'README.md', 'LICENSE',
        'THIRD_PARTY_NOTICES.md', 'installer\install.ps1', 'installer\uninstall.ps1') {
        if (-not (Test-Path -LiteralPath (Join-Path $root $relative) -PathType Leaf)) { Fail "The ZIP is missing $relative" }
    }
    Open-Book (Join-Path $root 'LeanBook.exe') @('--smoke-test', ('"{0}"' -f $book))

    Write-Host '== Installer check'
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'installer\install.ps1') -ValidateOnly
    if ($LASTEXITCODE -ne 0) { Fail 'install.ps1 -ValidateOnly failed.' }

    Write-Host '== Install'
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'installer\install.ps1') -Quiet
    if ($LASTEXITCODE -ne 0) { Fail 'install.ps1 failed.' }
    $installed = Join-Path $installDir 'LeanBook.exe'
    if (-not (Test-Path -LiteralPath $installed -PathType Leaf)) { Fail "install.ps1 did not install $installed" }
    $progIds = Get-ItemProperty -LiteralPath 'HKCU:\Software\Classes\.epub\OpenWithProgids' -ErrorAction SilentlyContinue
    if ($null -eq $progIds -or $null -eq $progIds.PSObject.Properties['LeanBook.Book']) {
        Fail '.epub files are not offered to LeanBook in Open With.'
    }
    $command = (Get-ItemProperty -LiteralPath 'HKCU:\Software\Classes\LeanBook.Book\shell\open\command').'(default)'
    $expected = '"{0}" -- "%1"' -f $installed
    if ($command -ne $expected) { Fail "The open command is [$command], expected [$expected]." }
    $association = (Get-ItemProperty -LiteralPath 'HKCU:\Software\LeanBook\Capabilities\FileAssociations').'.epub'
    if ($association -ne 'LeanBook.Book') { Fail 'Default Apps does not list LeanBook for .epub.' }
    Write-Host "Open With and Default Apps offer LeanBook for .epub: $command"

    # Explorer runs the open command: a double dash, then the path.
    Open-Book $installed @('--smoke-test', '--', ('"{0}"' -f $book))

    Write-Host '== Uninstall'
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $installDir 'uninstall.ps1') -Quiet
    if ($LASTEXITCODE -ne 0) { Fail 'uninstall.ps1 failed.' }
    Start-Sleep -Seconds 2
    $after = @(Get-State)
    $difference = Compare-Object $before $after
    if ($difference) { Fail ("Uninstalling left changes:`n" + ($difference | Out-String)) }
    Write-Host 'Uninstalling restored the registry and the files as they were.'
    Write-Host 'LeanBook Windows package checks passed.'
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
