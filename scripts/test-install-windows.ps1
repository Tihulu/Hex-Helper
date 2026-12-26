# SPDX-License-Identifier: AGPL-3.0-only
# Offline. No application is executed and all shortcut paths are private to the test.
$ErrorActionPreference = 'Stop'
. ([scriptblock]::Create([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'install-windows.ps1.in'))))
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Assert-HexRejected([scriptblock]$Action, [string]$Expected) {
    try { & $Action } catch {
        if ($_.Exception.Message -notlike "*$Expected*") { throw }
        return
    }
    throw "Expected rejection: $Expected"
}

$TestDir = Join-Path ([IO.Path]::GetTempPath()) ("hex test " + [guid]::NewGuid().ToString('N'))
$Source = Join-Path $TestDir 'Hex-Helper-Windows'
$Fixture = Join-Path $TestDir 'package.zip'
$Local = Join-Path $TestDir 'Local Data'
$Menu = Join-Path $TestDir 'Start Menu'
$Link = Join-Path $Menu 'Hex Helper.lnk'
$Root = Join-Path $Local 'Programs\Hex Helper'
$Target = Join-Path $Root '0.12.17'
$Old = Join-Path $Root '0.12.16'
$Other = Join-Path $TestDir 'other.exe'
$Prefs = Join-Path $Local 'jarvis\hex-helper\preferences.json'
[void][IO.Directory]::CreateDirectory($TestDir)
try {
    foreach ($File in @('hex-helper.exe', 'runtimes\ffmpeg.exe', 'runtimes\whisper-cli-cpu.exe',
                        'runtimes\hex-wasapi.exe', 'models\ggml-tiny-q5_1.bin')) {
        $Path = Join-Path $Source $File
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $Path))
        [IO.File]::WriteAllText($Path, "data for $File")
    }
    [IO.Compression.ZipFile]::CreateFromDirectory($Source, $Fixture, 'Fastest', $true)
    $Digest = (Get-FileHash -LiteralPath $Fixture -Algorithm SHA256).Hash.ToLowerInvariant()
    $Params = @{ Archive = $Fixture; Digest = $Digest; LocalData = $Local; Programs = $Menu }
    Assert-HexRejected {
        Install-HexHelperWindows -Archive $Fixture -Digest ('0' * 64) -LocalData $Local -Programs $Menu
    } 'SHA-256 verification failed'
    if ((Test-Path -LiteralPath $Target) -or (Test-Path -LiteralPath $Link)) {
        throw 'A rejected ZIP changed the installation.'
    }

    $Partial = Join-Path $TestDir 'partial.zip'
    [IO.File]::Delete((Join-Path $Source 'runtimes\hex-wasapi.exe'))
    [IO.Compression.ZipFile]::CreateFromDirectory($Source, $Partial, 'Fastest', $true)
    Assert-HexRejected {
        $Hash = (Get-FileHash -LiteralPath $Partial).Hash
        Install-HexHelperWindows -Archive $Partial -Digest $Hash -LocalData $Local -Programs $Menu
    } 'Missing or empty file'

    [void][IO.Directory]::CreateDirectory($Target)
    [IO.File]::WriteAllText("$Target\keep.txt", 'mine')
    Assert-HexRejected { Install-HexHelperWindows @Params } 'Unrecognized installation'
    if ([IO.File]::ReadAllText("$Target\keep.txt") -ne 'mine') { throw 'Overwrote an unrelated file.' }
    [IO.Directory]::Move($Target, (Join-Path $Root 'unmanaged'))

    [void][IO.Directory]::CreateDirectory($Menu)
    [IO.File]::WriteAllText($Other, 'other')
    $Shell = New-Object -ComObject WScript.Shell
    $Shortcut = $Shell.CreateShortcut($Link)
    $Shortcut.TargetPath = $Other
    $Shortcut.Save()
    Assert-HexRejected { Install-HexHelperWindows @Params } 'Unrecognized shortcut'
    if ($Shell.CreateShortcut($Link).TargetPath -ne $Other) { throw 'Overwrote an unrelated shortcut.' }
    [IO.File]::Delete($Link)

    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $Prefs))
    [IO.File]::WriteAllText($Prefs, 'settings')
    Install-HexHelperWindows @Params
    if ($Shell.CreateShortcut($Link).TargetPath -ne "$Target\hex-helper.exe") { throw 'First install failed.' }

    # Simulate a previous managed release and verify the shortcut is updated.
    [IO.Directory]::Move($Target, $Old)
    $Shortcut = $Shell.CreateShortcut($Link)
    $Shortcut.TargetPath = "$Old\hex-helper.exe"
    $Shortcut.Save()
    Install-HexHelperWindows @Params
    [IO.File]::WriteAllText("$Target\user.txt", 'extra')
    Install-HexHelperWindows @Params
    if ($Shell.CreateShortcut($Link).TargetPath -ne "$Target\hex-helper.exe" -or
        [IO.File]::ReadAllText("$Target\user.txt") -ne 'extra' -or
        [IO.File]::ReadAllText("$Old\hex-helper.exe") -ne 'data for hex-helper.exe' -or
        [IO.File]::ReadAllText($Prefs) -ne 'settings') { throw 'Upgrade or repeat install failed.' }

    [IO.File]::WriteAllText("$Target\hex-helper.exe", 'modified')
    Assert-HexRejected { Install-HexHelperWindows @Params } 'Installed files differ'
    if ([IO.File]::ReadAllText("$Target\hex-helper.exe") -ne 'modified') { throw 'Replaced a modified file.' }
    if (Get-ChildItem -LiteralPath $Root -Force -Filter '.install-*') { throw 'Staging files were left behind.' }
    Write-Output 'Windows offline install tests passed.'
} finally {
    [IO.Directory]::Delete($TestDir, $true)
}
