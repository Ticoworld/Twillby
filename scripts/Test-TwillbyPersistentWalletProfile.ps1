param([Parameter(Mandatory=$true)][ValidatePattern('^[a-z0-9-]{4,48}$')][string]$Profile,
      [ValidateSet('verify','opening','funding','receiving','withdrawal','retire')][string]$Phase='verify')

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$state = Join-Path $repo ".runtime/state/qualification-$Profile"
$protectedDirectory = Join-Path $repo '.runtime/secrets'
New-Item -ItemType Directory -Path $protectedDirectory -Force | Out-Null
$secretPath = Join-Path $protectedDirectory "qualification-$Profile.dpapi"
if (!(Test-Path -LiteralPath $secretPath)) {
    if (Test-Path -LiteralPath $state) { throw 'Existing profile requires its original protected credential.' }
    $credential = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $encoded = ConvertFrom-SecureString (ConvertTo-SecureString $credential -AsPlainText -Force)
    $stream = [IO.File]::Open($secretPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes($encoded)
        $stream.Write($bytes,0,$bytes.Length)
        $stream.Flush($true)
    } finally { $stream.Dispose() }
}

$secure = ConvertTo-SecureString ((Get-Content -LiteralPath $secretPath -Raw).Trim())
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
Push-Location (Join-Path $repo 'apps/twillby')
try {
    $env:TWILLBY_QUALIFICATION_CREDENTIAL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    & node.exe test/persistent-wallet-profile.mjs $Profile $Phase
    if ($LASTEXITCODE -ne 0) { throw 'Profile verification failed. Preserve the original profile and encrypted credential.' }
} finally {
    Remove-Item Env:TWILLBY_QUALIFICATION_CREDENTIAL -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    Pop-Location
}
