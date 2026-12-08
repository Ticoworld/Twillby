param(
    [ValidateSet('Validate', 'Health', 'Run')]
    [string] $Action = 'Health',
    [guid] $TunnelId
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$cloudflared = Join-Path $repo '.runtime/tools/cloudflared-2026.12.0/cloudflared.exe'
$app = 'twillby.getmatterkeep.com'
$wallet = 'twillby-wallet.getmatterkeep.com'
$metrics = '127.0.0.1:18938'

function Read-Health([string] $Url, [string] $OriginHost = '') {
    try {
        $headers = @{}
        if ($OriginHost) {
            $headers = @{ Host = $OriginHost; 'X-Forwarded-Proto' = 'https' }
        }
        Invoke-RestMethod -Uri $Url -Headers $headers -TimeoutSec 8 -MaximumRedirection 0
    } catch {
        return $null
    }
}

function Get-TwillbyHealth {
    $product = Read-Health 'http://127.0.0.1:18914/api/public-readiness'
    $ingress = Read-Health 'http://127.0.0.1:18917/manifest.webmanifest' $app
    $localWallet = Read-Health 'http://127.0.0.1:18928/config' $wallet
    $publicWallet = Read-Health "https://$wallet/config"
    $publicProduct = Read-Health "https://$app/manifest.webmanifest"
    [pscustomobject]@{
        ProductOriginReady = $product.origin -ceq "https://$app" -and $product.runtimeVerified -eq $true
        ProductIngressReady = $ingress.name -like '*Twillby*'
        WalletOriginReady = $localWallet.walletOrigin -ceq "https://$wallet" -and $localWallet.productOrigin -ceq "https://$app"
        ConnectorReady = $null -ne (Read-Health "http://$metrics/ready")
        PublicProductReachable = $publicProduct.name -like '*Twillby*'
        PublicWalletOriginReady = $publicWallet.walletOrigin -ceq "https://$wallet" -and $publicWallet.productOrigin -ceq "https://$app"
    }
}

if ($Action -eq 'Health') {
    Get-TwillbyHealth
    return
}
if ($TunnelId -eq [guid]::Empty) { throw 'Specify the UUID of the dedicated Twillby Named Tunnel.' }
if ((Get-FileHash -LiteralPath $cloudflared -Algorithm SHA256).Hash.ToLowerInvariant() -ne 'd0e5ea55d46d0d28e5b55029f5a960b08751594634eb75e43652aeeb0082bcba') {
    throw 'The installed cloudflared binary differs from the retained release.'
}
$config = Join-Path $repo '.runtime/local/twillby-test-20261206/twillby-named-tunnel.yml'
$credential = (Join-Path ~ ".cloudflared/$TunnelId.json").Replace('\', '/')
if ($Action -eq 'Run' -and -not (Test-Path -LiteralPath $credential -PathType Leaf)) {
    throw 'The dedicated Named Tunnel connector credential is missing.'
}
if ($Action -eq 'Run') {
    if (Get-NetTCPConnection -State Listen -LocalPort 18938 -ErrorAction SilentlyContinue) {
        Get-TwillbyHealth
        return
    }
    $health = Get-TwillbyHealth
    if (!$health.ProductOriginReady -or !$health.ProductIngressReady -or !$health.WalletOriginReady) {
        throw 'The loopback application and wallet must enforce their persistent origins before connector startup.'
    }
}
@"
tunnel: $TunnelId
credentials-file: '$($credential.Replace("'", "''"))'
metrics: $metrics
ingress:
  - hostname: $app
    service: http://127.0.0.1:18917
  - hostname: $wallet
    service: http://127.0.0.1:18928
  - service: http_status:404
"@ | Set-Content -LiteralPath $config -Encoding utf8
& $cloudflared tunnel --config $config ingress validate
if ($LASTEXITCODE -ne 0) { throw 'Cloudflare ingress validation failed.' }
if ($Action -eq 'Validate') {
    foreach ($url in @("https://$app/", "https://$wallet/config", 'https://getmatterkeep.com/')) {
        & $cloudflared tunnel --config $config ingress rule $url
        if ($LASTEXITCODE -ne 0) { throw 'Cloudflare ingress rule check failed.' }
    }
    return
}
& $cloudflared tunnel --config $config --protocol http2 --no-autoupdate run $TunnelId
if ($LASTEXITCODE -ne 0) { throw 'The Twillby Named Tunnel connector exited with an error.' }
