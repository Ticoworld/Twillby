param([switch]$PrepareFreshWalletLedger)
$ErrorActionPreference='Stop'
if(-not $PrepareFreshWalletLedger){throw 'Explicit fresh wallet ledger preparation required.'}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$config=Get-Content -LiteralPath (Join-Path $repo '.runtime/local/twillby-test-20261206/secrets.dpapi.json') -Raw | ConvertFrom-Json
if($config.version -ne 1 -or $config.createdFor -ne [System.Security.Principal.WindowsIdentity]::GetCurrent().Name){throw 'Protected cluster configuration identity differs.'}
$secure=ConvertTo-SecureString -String $config.databaseAdmin
$pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try{
 $env:PGPASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
 $env:TWILLBY_TEST_DATABASE='1';$env:NODE_ENV='test';$env:PGHOST='127.0.0.1';$env:PGPORT='55433';$env:PGUSER='twillby_test_admin';$env:PGDATABASE='postgres';$env:DATABASE_URL=''
 Push-Location (Join-Path $repo 'apps/twillby')
 try{& node.exe test/prepare-remote-wallet.mjs --prepare-fresh-wallet-ledger;if($LASTEXITCODE -ne 0){throw 'Wallet setup stopped; do not retry provisioning blindly.'}}
 finally{Pop-Location}
}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue}
