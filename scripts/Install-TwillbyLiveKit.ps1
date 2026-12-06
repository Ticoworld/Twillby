$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$directory=Join-Path $repo '.runtime/tools/livekit-1.13.11'
$archive=Join-Path $directory 'livekit_1.13.11_windows_amd64.zip'
$checksum='5d071ea43339f0140d24a66f0b2ff8a7bf6c4d0dceb19b30abca835670213667'
New-Item -ItemType Directory -Path $directory -Force | Out-Null
if(-not (Test-Path -LiteralPath $archive)){
    Invoke-WebRequest -Uri 'https://github.com/livekit/livekit/releases/download/v1.13.11/livekit_1.13.11_windows_amd64.zip' -OutFile $archive -TimeoutSec 60
}
if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $checksum){throw 'Pinned LiveKit archive checksum mismatch; preserving it for inspection.'}
$binary=Join-Path $directory 'livekit-server.exe'
if(-not (Test-Path -LiteralPath $binary)){Expand-Archive -LiteralPath $archive -DestinationPath $directory}
& $binary --version
if($LASTEXITCODE -ne 0){throw 'Pinned LiveKit executable did not identify itself.'}
Write-Output 'Pinned Apache-2.0 LiveKit runtime verified; no service or payment was started.'
