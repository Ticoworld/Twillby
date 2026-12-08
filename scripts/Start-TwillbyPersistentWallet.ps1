$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$runtime = Join-Path $repo '.runtime/local/twillby-test-20261206'
$legacy = Join-Path $runtime 'remote-wallet-r1'
$stable = Join-Path $runtime 'persistent-wallet'
$appOrigin = 'https://twillby.getmatterkeep.com'
$walletOrigin = 'https://twillby-wallet.getmatterkeep.com'

if (Get-NetTCPConnection -State Listen -LocalPort 18936 -ErrorAction SilentlyContinue) {
    $running = Invoke-RestMethod -Uri 'http://127.0.0.1:18936/config' -Headers @{
        Host = ([uri]$walletOrigin).Host
        'X-Forwarded-Proto' = 'https'
    } -TimeoutSec 5
    if ($running.walletOrigin -cne $walletOrigin -or $running.productOrigin -cne $appOrigin) {
        throw 'Unexpected listener on the persistent wallet port.'
    }
    return
}
if (Get-NetTCPConnection -State Listen -LocalPort 18937 -ErrorAction SilentlyContinue) {
    throw 'The persistent private owner port is occupied.'
}
New-Item -ItemType Directory -Path $stable -Force | Out-Null
$gatewayPath = Join-Path $stable 'gateway.json'
$productPath = Join-Path $stable 'product.json'
if (!(Test-Path -LiteralPath $gatewayPath)) {
    $gateway = Get-Content -LiteralPath (Join-Path $legacy 'gateway.json') -Raw | ConvertFrom-Json
    $gateway.origin = $walletOrigin
    $gateway.productOrigin = $appOrigin
    $gateway.port = 18936
    $gateway.owner.port = 18937
    $gateway.PSObject.Properties.Remove('view')
    $gateway | Add-Member -NotePropertyName enforceEnrollmentOrigin -NotePropertyValue $true
    $gateway | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $gatewayPath -Encoding utf8
}
$gateway = Get-Content -LiteralPath $gatewayPath -Raw | ConvertFrom-Json
if ($gateway.origin -cne $walletOrigin -or $gateway.productOrigin -cne $appOrigin -or
    $gateway.port -ne 18936 -or $gateway.owner.port -ne 18937 -or $gateway.view -or
    $gateway.database -ne 'twillby_remote_wallet_test' -or $gateway.enforceEnrollmentOrigin -ne $true) {
    throw 'The protected persistent wallet binding differs.'
}
if (!(Test-Path -LiteralPath $productPath)) {
    $product = Get-Content -LiteralPath (Join-Path $legacy 'product.json') -Raw | ConvertFrom-Json
    $product.walletOrigin = $walletOrigin
    $product.ownerEndpoint = 'http://127.0.0.1:18937'
    $product | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $productPath -Encoding utf8
}
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '55433'
$env:PGUSER = 'twillby_remote_wallet'
$env:PGDATABASE = $gateway.database
$env:DATABASE_URL = ''
$env:PGPASSWORD = (Get-Content -LiteralPath (Join-Path $legacy 'database-password.txt') -Raw).Trim()
$env:NODE_ENV = 'production'
$env:TWILLBY_PUBLIC_ACCESS = 'explicit-testnet-only'
$env:TWILLBY_WALLET_CONFIG_FILE = $gatewayPath
try {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $process = Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'build/browser-wallet-server.js' `
        -WorkingDirectory (Join-Path $repo 'apps/twillby') -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $repo ".runtime/logs/persistent-wallet-$stamp.out.log") `
        -RedirectStandardError (Join-Path $repo ".runtime/logs/persistent-wallet-$stamp.err.log")
    for ($i = 0; $i -lt 40; $i++) {
        if ($process.HasExited) { throw 'Persistent wallet exited. Check the protected local startup log.' }
        if ((Get-NetTCPConnection -State Listen -LocalPort 18936 -ErrorAction SilentlyContinue).OwningProcess -eq $process.Id -and
            (Get-NetTCPConnection -State Listen -LocalPort 18937 -ErrorAction SilentlyContinue).OwningProcess -eq $process.Id) {
            return
        }
        Start-Sleep -Milliseconds 500
    }
    throw 'Persistent wallet readiness timed out.'
} finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
