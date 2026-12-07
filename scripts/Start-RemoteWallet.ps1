param([switch]$StartPreparedWallet,[switch]$ResumeStoppedWallet)
$ErrorActionPreference='Stop'
if(-not $StartPreparedWallet){throw 'Explicit prepared wallet startup required.'}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$private=Join-Path $repo '.runtime/local/twillby-test-20261206/remote-wallet-r1'
$configPath=Join-Path $private 'gateway.json';$config=Get-Content -LiteralPath $configPath -Raw|ConvertFrom-Json
$receipt=Join-Path $repo '.runtime/transactions/TW-WO-006A-wallet-gateway-r1.json'
$run='r1'
$runs=@(Get-ChildItem -LiteralPath (Split-Path $receipt) -Filter 'TW-WO-006A-wallet-gateway-r*.json' | Sort-Object {[int]([regex]::Match($_.Name,'-r([0-9]+)\.json$').Groups[1].Value)})
if($runs.Count){
 if(-not $ResumeStoppedWallet){throw 'Wallet gateway startup already recorded; inspect the existing process before any targeted reload.'}
 $previous=Get-Content -LiteralPath $runs[-1].FullName -Raw|ConvertFrom-Json
 if($previous.port -ne 18928 -or $previous.origin -ne $config.origin -or (Get-Process -Id $previous.pid -ErrorAction SilentlyContinue)){throw 'Recorded wallet process is still present or binding differs; preserve it.'}
 $number=1+[int]([regex]::Match($runs[-1].Name,'-r([0-9]+)\.json$').Groups[1].Value)
 $run='r'+$number;$receipt=Join-Path $repo ('.runtime/transactions/TW-WO-006A-wallet-gateway-'+$run+'.json')
 if(Test-Path -LiteralPath $receipt){throw 'Wallet resume already recorded; inspect the retained state.'}
}
if($config.database -ne 'twillby_remote_wallet_test' -or $config.port -ne 18928){throw 'Prepared wallet boundary differs.'}
if(Get-NetTCPConnection -State Listen -LocalPort 18928 -ErrorAction SilentlyContinue){throw 'Wallet port already occupied.'}
$env:PGHOST='127.0.0.1';$env:PGPORT='55433';$env:PGUSER='twillby_remote_wallet';$env:PGDATABASE=$config.database;$env:DATABASE_URL=''
$env:PGPASSWORD=(Get-Content -LiteralPath (Join-Path $private 'database-password.txt') -Raw).Trim()
$env:NODE_ENV='production';$env:TWILLBY_PUBLIC_ACCESS='explicit-testnet-only';$env:TWILLBY_WALLET_CONFIG_FILE=$configPath
try{
 $process=Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList @('build/browser-wallet-server.js') -WorkingDirectory (Join-Path $repo 'apps/twillby') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $repo ('.runtime/logs/wo006a-wallet-gateway-'+$run+'.out.log')) -RedirectStandardError (Join-Path $repo ('.runtime/logs/wo006a-wallet-gateway-'+$run+'.err.log'))
 $record=@{pid=$process.Id;origin=$config.origin;port=$config.port;sourceCommit=(& git -C $repo rev-parse HEAD);createdAt=[DateTime]::UtcNow.ToString('o');nativeFinancialDispatch=$false}
 [IO.File]::WriteAllText($receipt,($record|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
 $record|ConvertTo-Json
}finally{Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue}
