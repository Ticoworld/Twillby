param([switch]$EnableBrowserWalletProduct)
$ErrorActionPreference='Stop'
if(-not $EnableBrowserWalletProduct){throw 'Explicit additive product enablement required.'}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$config=Get-Content -LiteralPath (Join-Path $repo '.runtime/local/twillby-test-20261206/secrets.dpapi.json') -Raw | ConvertFrom-Json
if($config.version -ne 1 -or $config.createdFor -ne [System.Security.Principal.WindowsIdentity]::GetCurrent().Name){throw 'Protected product database identity differs.'}
$secure=ConvertTo-SecureString -String $config.pudgeappDbPassword;$pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
$adminSecure=ConvertTo-SecureString -String $config.databaseAdmin;$adminPointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminSecure)
try{$env:PGPASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer);$env:TWILLBY_MIGRATION_OPERATOR_PASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPointer);$env:PGHOST='127.0.0.1';$env:PGPORT='55433';$env:PGUSER='twillby_pudge_app';$env:PGDATABASE='twillby_pudge_test';$env:DATABASE_URL='';$env:TWILLBY_TEST_DATABASE='1';$env:NODE_ENV='test'
 Push-Location (Join-Path $repo 'apps/twillby');try{& node.exe test/enable-remote-wallet-product.mjs --enable-browser-wallet-product;if($LASTEXITCODE -ne 0){throw 'Product enablement stopped; preserve all state and inspect the failure.'}}finally{Pop-Location}
}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPointer);Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue;Remove-Item Env:TWILLBY_MIGRATION_OPERATOR_PASSWORD -ErrorAction SilentlyContinue}
