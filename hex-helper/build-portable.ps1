# SPDX-License-Identifier: AGPL-3.0-only
# Run from a Visual Studio Developer PowerShell with Rust and CMake.
[CmdletBinding()]
param([string]$FFmpegDir)
$ErrorActionPreference = 'Stop'
if (-not [Environment]::Is64BitProcess) { throw 'Use x64 PowerShell.' }
if ($FFmpegDir) { $FFmpegDir = (Resolve-Path -LiteralPath $FFmpegDir).Path }
Set-Location $PSScriptRoot
function Get-VerifiedResource([string]$Uri,[string]$Destination,[string]$Digest) {
    Invoke-WebRequest -Uri $Uri -OutFile $Destination
    if ((Get-FileHash -Algorithm SHA256 $Destination).Hash -ne $Digest) { throw "Download verification failed" }
}
$Out = Join-Path $PWD 'target\Hex-Helper-Windows'
$Temp = Join-Path ([System.IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Force -Path "$Out\runtimes","$Out\models","$Out\speech",$Temp | Out-Null
try {
    cargo build --release --locked --target-dir "$PWD\target"
    if ($LASTEXITCODE) {throw "Rust build failed"}
    Copy-Item target\release\hex-helper.exe $Out
    & "$Out\hex-helper.exe" app-icon "$Out\icon.png" --large
    if ($LASTEXITCODE) {throw 'Failed to generate application icon'}
    Copy-Item ..\LICENSE,README.md,PORTABLE.md $Out
    & "$PSScriptRoot\windows\build-audio.ps1" -OutDir "$Out\runtimes"
    if ($FFmpegDir) {
        if (!(Test-Path -LiteralPath "$FFmpegDir\source\COPYING.LGPLv2.1")) {throw 'Missing decoder source bundle'}
        Copy-Item -LiteralPath "$FFmpegDir\ffmpeg.exe" -Destination "$Out\runtimes" -Force
        New-Item -ItemType Directory -Force -Path "$Out\FFmpeg" | Out-Null
        Copy-Item -Path "$FFmpegDir\source\*" -Destination "$Out\FFmpeg" -Force
    }
    Get-VerifiedResource 'https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.9.5' "$Temp\source.tar.gz" 'ff1a9053feb509ff9d7729703355541ae9690073a6b1c40eb692c962e0dc1720'
    tar.exe -xzf "$Temp\source.tar.gz" -C $Temp
    if ($LASTEXITCODE) {throw "Extraction failed"}
    $Source = "$Temp\whisper.cpp-1.9.5"
    Copy-Item "$Source\LICENSE" "$Out\speech\whisper.cpp-LICENSE"
    Copy-Item WHISPER-LICENSE "$Out\speech\"
    $Engines = @('cpu')
    if (Get-Command glslc.exe -ErrorAction SilentlyContinue) { $Engines += 'vulkan' }
    if (Get-Command nvcc.exe -ErrorAction SilentlyContinue) { $Engines += 'cuda' }
    foreach ($Engine in $Engines) {
        $Options = @('-DGGML_NATIVE=OFF','-DBUILD_SHARED_LIBS=OFF','-DWHISPER_BUILD_TESTS=OFF','-DGGML_OPENMP=OFF','-DCMAKE_POLICY_DEFAULT_CMP0091=NEW','-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded')
        if ($Engine -eq 'vulkan') { $Options += '-DGGML_VULKAN=ON' }
        if ($Engine -eq 'cuda') { $Options += @('-DGGML_CUDA=ON','-DCMAKE_CUDA_ARCHITECTURES=native') }
        if ($Engine -eq 'cpu') { $Options += @('-DGGML_BMI2=OFF','-DGGML_AVX=OFF','-DGGML_AVX2=OFF','-DGGML_F16C=OFF','-DGGML_FMA=OFF','-DGGML_SSE42=OFF') }
        cmake -S $Source -B "$Temp\$Engine" @Options
        if (!$LASTEXITCODE) { cmake --build "$Temp\$Engine" --config Release --target whisper-cli --parallel 3 }
        if ($LASTEXITCODE) {
            if ($Engine -eq 'cpu') {throw 'CPU build failed'}
            Write-Warning "Skipping unavailable $Engine backend"
            continue
        }
        $Cli = Get-ChildItem "$Temp\$Engine\bin" -Recurse -Filter 'whisper-cli.exe' | Select-Object -First 1
        Copy-Item $Cli.FullName "$Out\runtimes\whisper-cli-$Engine.exe"
    }
    Get-VerifiedResource 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin' "$Out\models\ggml-tiny-q5_1.bin" '818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7'
    & "$Out\runtimes\whisper-cli-cpu.exe" --help
    if ($LASTEXITCODE) {throw 'Bundled CPU runtime failed to launch'}
    Write-Output "Portable build created at $Out"
} finally { Remove-Item -Recurse -Force -LiteralPath $Temp }
