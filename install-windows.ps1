# SPDX-License-Identifier: AGPL-3.0-only
# Run as your own account. An optional local ZIP must match the pinned release.
param([string]$ArchivePath)

function Install-HexHelperWindows {
    param([string]$Archive, [string]$Digest, [string]$LocalData, [string]$Programs)

    $ErrorActionPreference = 'Stop'
    $Version = '0.12.17'
    $Asset = 'Hex-Helper-Windows-x64.zip'
    $Uri = "https://github.com/Tihulu/Hex-Helper/releases/download/v$Version/$Asset"
    if ($Digest -notmatch '^[a-f0-9]{64}$') { throw 'The Windows release checksum is missing.' }
    if ($env:OS -ne 'Windows_NT' -or ![Environment]::Is64BitOperatingSystem) {
        throw 'Hex Helper requires Windows with x64 application support.'
    }
    if (!$LocalData -or !$Programs) { throw 'Your Windows user folders are unavailable.' }
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    function Assert-HexLocalPath([string]$Path) {
        if ((Test-Path -LiteralPath $Path) -and
            ([IO.File]::GetAttributes($Path) -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Leaving the linked path untouched: $Path"
        }
    }

    $Apps = Join-Path $LocalData 'Programs'
    $Root = Join-Path $Apps 'Hex Helper'
    $Target = Join-Path $Root $Version
    $Exe = Join-Path $Target 'hex-helper.exe'
    $Link = Join-Path $Programs 'Hex Helper.lnk'
    $Marker = '.hex-helper-windows'
    foreach ($Path in @($Apps, $Root, $Target, $Link)) { Assert-HexLocalPath $Path }

    # Never overwrite an existing folder or redirect an unrelated shortcut.
    $Installed = Test-Path -LiteralPath $Target
    if ($Installed) {
        $Stamp = Join-Path $Target $Marker
        Assert-HexLocalPath $Stamp
        if (![IO.File]::Exists($Stamp) -or [IO.File]::ReadAllText($Stamp) -ne $Digest) {
            throw "Unrecognized installation left untouched: $Target"
        }
    }
    $Shell = New-Object -ComObject WScript.Shell
    $HasLink = Test-Path -LiteralPath $Link
    if ($HasLink) {
        $Previous = $Shell.CreateShortcut($Link).TargetPath
        if (!$Previous) { throw "Unrecognized shortcut left untouched: $Link" }
        $OldDir = Split-Path -Parent $Previous
        $OldVersion = Split-Path -Leaf $OldDir
        if ((Split-Path -Parent $OldDir) -ne $Root -or
            (Split-Path -Leaf $Previous) -ne 'hex-helper.exe' -or
            $OldVersion -notmatch '^\d+\.\d+\.\d+$' -or
            ![IO.File]::Exists((Join-Path $OldDir $Marker))) {
            throw "Unrecognized shortcut left untouched: $Link"
        }
        if ([version]$OldVersion -gt [version]$Version) { throw "A newer version is installed: $OldVersion" }
    }
    $Id = [guid]::NewGuid().ToString('N')
    $Work = Join-Path $Root ".install-$Id"
    $TempLink = Join-Path $Programs ".hex-$Id.lnk"
    [void][IO.Directory]::CreateDirectory($Work)
    try {
        if ($Archive) {
            $Archive = (Resolve-Path -LiteralPath $Archive).ProviderPath
        } else {
            $Archive = Join-Path $Work $Asset
            $ProgressPreference = 'SilentlyContinue'
            Invoke-WebRequest -UseBasicParsing -Uri $Uri -OutFile $Archive
        }
        # Hash and extract from the same read-only file handle.
        $Stream = [IO.File]::OpenRead($Archive)
        try {
            $Hasher = [Security.Cryptography.SHA256]::Create()
            try {
                $Actual = [BitConverter]::ToString($Hasher.ComputeHash($Stream)).Replace('-', '')
            } finally { $Hasher.Dispose() }
            if ($Actual -ne $Digest) { throw 'Windows ZIP SHA-256 verification failed.' }
            $Stream.Position = 0
            $Zip = [IO.Compression.ZipArchive]::new($Stream, [IO.Compression.ZipArchiveMode]::Read)
            try {
                foreach ($Entry in $Zip.Entries) {
                    $Name = $Entry.FullName.Replace('\', '/')
                    if (!$Name.StartsWith('Hex-Helper-Windows/') -or $Name.Contains(':') -or
                        $Name -match '(^|/)\.{1,2}(/|$)') { throw "Invalid package entry: $Name" }
                }
                [IO.Compression.ZipFileExtensions]::ExtractToDirectory($Zip, $Work)
            } finally { $Zip.Dispose() }
        } finally { $Stream.Dispose() }
        $Stage = Join-Path $Work 'Hex-Helper-Windows'
        foreach ($File in @('hex-helper.exe', 'runtimes\ffmpeg.exe', 'runtimes\whisper-cli-cpu.exe',
                            'runtimes\hex-wasapi.exe', 'models\ggml-tiny-q5_1.bin')) {
            $Source = Join-Path $Stage $File
            if (![IO.File]::Exists($Source) -or ([IO.FileInfo]$Source).Length -eq 0) {
                throw "Missing or empty file in Windows ZIP: $File"
            }
        }
        if ($Installed) {
            # Verify repeat installs without deleting or overwriting local files.
            foreach ($Item in (Get-ChildItem -LiteralPath $Stage -Force -Recurse)) {
                $Existing = Join-Path $Target ($Item.FullName.Substring($Stage.Length + 1))
                Assert-HexLocalPath $Existing
                if (!$Item.PSIsContainer -and
                    (![IO.File]::Exists($Existing) -or
                     (Get-FileHash -LiteralPath $Existing).Hash -ne (Get-FileHash -LiteralPath $Item.FullName).Hash)) {
                    throw "Installed files differ. Leaving this copy untouched: $Existing"
                }
            }
        } else {
            [IO.File]::WriteAllText((Join-Path $Stage $Marker), $Digest)
            [IO.Directory]::Move($Stage, $Target)
        }

        [void][IO.Directory]::CreateDirectory($Programs)
        $Shortcut = $Shell.CreateShortcut($TempLink)
        $Shortcut.TargetPath = $Exe
        $Shortcut.WorkingDirectory = $Target
        $Shortcut.IconLocation = "$Exe,0"
        $Shortcut.Description = 'Hex Helper'
        $Shortcut.Save()
        if ($HasLink) {
            $Backup = Join-Path $Programs ".hex-$Id.bak"
            [IO.File]::Replace($TempLink, $Link, $Backup)
            [IO.File]::Delete($Backup)
        } else {
            [IO.File]::Move($TempLink, $Link)
        }
        Write-Output "Open Hex Helper from Start or run $Exe"
    } finally {
        if ([IO.File]::Exists($TempLink)) { [IO.File]::Delete($TempLink) }
        if ([IO.Directory]::Exists($Work)) { [IO.Directory]::Delete($Work, $true) }
    }
}

# Dot-sourcing loads the function for isolated offline tests only.
if ($MyInvocation.InvocationName -ne '.') {
    Install-HexHelperWindows -Archive $ArchivePath -Digest '008d0e88ae4e25aee5612ba061e37d9009d370f2c7b5d21ed1f2f73cd4761955' `
        -LocalData ([Environment]::GetFolderPath('LocalApplicationData')) `
        -Programs ([Environment]::GetFolderPath('Programs'))
}
