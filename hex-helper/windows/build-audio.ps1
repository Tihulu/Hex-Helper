# SPDX-License-Identifier: AGPL-3.0-only
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$OutDir)
$ErrorActionPreference = 'Stop'
$Build = Join-Path ([System.IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Force -Path $Build, $OutDir | Out-Null
try {
    cmake -S $PSScriptRoot -B $Build -A x64
    if ($LASTEXITCODE) { throw 'Windows audio configuration failed' }
    cmake --build $Build --config Release --target hex-wasapi
    if ($LASTEXITCODE) { throw 'Windows audio build failed' }
    $Helper = Join-Path $Build 'Release\hex-wasapi.exe'
    & $Helper --self-test
    if ($LASTEXITCODE) { throw 'Windows audio self-test failed' }
    Copy-Item -LiteralPath $Helper -Destination $OutDir -Force
} finally {
    Remove-Item -Recurse -Force -LiteralPath $Build
}
