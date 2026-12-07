param([switch]$StartFreshWalletIngress)
$ErrorActionPreference='Stop'
if(-not $StartFreshWalletIngress){throw 'Explicit fresh wallet ingress required.'}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$record=Join-Path $repo '.runtime/transactions/TW-WO-006A-wallet-tunnel-r1.json'
if(Test-Path -LiteralPath $record){throw 'Wallet ingress already recorded; preserve the existing process.'}
if(Get-NetTCPConnection -State Listen -LocalPort 18928 -ErrorAction SilentlyContinue){throw 'Wallet gateway port is already occupied.'}
$binary=Join-Path $repo '.runtime/tools/cloudflared-2026.12.0/cloudflared.exe'
if((Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash.ToLowerInvariant() -ne 'd0e5ea55d46d0d28e5b55029f5a960b08751594634eb75e43652aeeb0082bcba'){throw 'Official cloudflared binary differs.'}
$empty=Join-Path $repo '.runtime/local/twillby-test-20261206/pudge-cloudflared-empty.yml'
$stdout=Join-Path $repo '.runtime/logs/wo006a-wallet-tunnel-r1.out.log'
$stderr=Join-Path $repo '.runtime/logs/wo006a-wallet-tunnel-r1.err.log'
$process=Start-Process -FilePath $binary -ArgumentList @('tunnel','--config',('"'+$empty+'"'),'--url','http://127.0.0.1:18928','--protocol','http2','--no-autoupdate') -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
$receipt=@{pid=$process.Id;origin=$null;target='http://127.0.0.1:18928';createdAt=[DateTime]::UtcNow.ToString('o');scope='Separate account gateway only; no native RPC, PostgreSQL, signer administration or master capability';sourceCommit=(& git -C $repo rev-parse HEAD)}
[IO.File]::WriteAllText($record,($receipt|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
$walletOrigin=$null
for($i=0;$i -lt 20;$i++){
 Start-Sleep -Seconds 1
 if(Test-Path -LiteralPath $stderr){$log=Get-Content -LiteralPath $stderr -Raw;$match=[regex]::Match($log,'https://[a-z0-9-]+\.trycloudflare\.com');if($match.Success){$walletOrigin=$match.Value;break}}
 if($process.HasExited){throw 'Fresh wallet ingress exited; inspect its protected local log.'}
}
$receipt.origin=$walletOrigin
[IO.File]::WriteAllText($record,($receipt|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
if(-not $walletOrigin){throw 'Wallet ingress URL was not observed. Preserve the recorded process; do not start another.'}
$receipt|ConvertTo-Json
