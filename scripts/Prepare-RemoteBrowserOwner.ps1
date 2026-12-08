param([Parameter(Mandatory=$true)][string]$Tenant,[switch]$AdmitFundedMember,[switch]$Persistent)
$ErrorActionPreference='Stop'
if($Tenant -notmatch '^[0-9a-f]{64}$'){throw 'Exact retained member tenant required.'}
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$private=Join-Path $repo '.runtime/local/twillby-test-20261206/remote-wallet-r1'
$cfg=Get-Content -LiteralPath (Join-Path $repo '.runtime/local/twillby-test-20261206/secrets.dpapi.json') -Raw|ConvertFrom-Json
if($cfg.createdFor -ne [System.Security.Principal.WindowsIdentity]::GetCurrent().Name){throw 'Protected infrastructure identity differs.'}
$secure=ConvertTo-SecureString $cfg.databaseAdmin;$pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try{
 $env:PGPASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer);$env:PGHOST='127.0.0.1';$env:PGPORT='55433';$env:PGUSER='twillby_test_admin';$env:PGDATABASE='twillby_remote_wallet_test';$env:DATABASE_URL=''
 if($AdmitFundedMember){$readerPath=Join-Path $private 'registry-reader-password.txt';if(-not(Test-Path -LiteralPath $readerPath)){$reader=ConvertTo-SecureString $cfg.authorityReaderPassword;$readerPointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($reader);try{[IO.File]::WriteAllText($readerPath,[Runtime.InteropServices.Marshal]::PtrToStringBSTR($readerPointer),[Text.UTF8Encoding]::new($false))}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($readerPointer)}}}
 $flag=if($AdmitFundedMember){'--admit-funded-browser-owner'}else{'--inspect-funded-browser-owner'}
 $nodeArguments=@('test/admit-funded-browser-owner.mjs',$flag,('--tenant='+$Tenant))
 if($Persistent){$nodeArguments+='--persistent'}
 Push-Location (Join-Path $repo 'apps/twillby');try{& node.exe @nodeArguments;if($LASTEXITCODE -ne 0){throw 'Admission stopped. Preserve the retained receipt and any existing registry claim.'}}finally{Pop-Location}
}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue}
