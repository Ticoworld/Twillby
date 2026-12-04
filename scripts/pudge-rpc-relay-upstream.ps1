$ErrorActionPreference = 'Stop'
$body = [Console]::In.ReadToEnd()
try {
    $result = Invoke-WebRequest -Uri 'https://testnet.ckbapp.dev/' -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 60 -UseBasicParsing
    [Console]::Out.Write($result.Content)
} catch {
    [Console]::Error.Write($_.Exception.Message)
    exit 1
}
