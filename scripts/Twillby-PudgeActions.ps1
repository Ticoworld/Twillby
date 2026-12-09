# Loaded only by the protected local launcher. Does not provision native nodes.
$pudgeRoot='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo005b-pudge'
$pudgeReady=Get-Content -LiteralPath (Join-Path $pudgeRoot 'readiness-r1.json') -Raw | ConvertFrom-Json
$pudgeLedger=Get-Content -LiteralPath (Join-Path $RuntimeRoot 'transactions/TW-WO-005B-pudge-ledgers-r1.json') -Raw | ConvertFrom-Json
if($pudgeLedger.state -ne 'admitted' -or $pudgeReady.genesis -ne $pudgeLedger.genesis){throw 'Verified Pudge admission required.'}
$pudgeTreasury=$pudgeReady.nodes | Where-Object name -eq 'treasury'
$pudgeProvider=$pudgeReady.nodes | Where-Object name -eq 'provider'
$pudgeMember=$pudgeReady.nodes | Where-Object name -eq 'member'
$pudgeScope=Join-Path $pudgeRoot 'secrets'
function Pudge-Database([string]$Database,[string]$Role){Set-DatabaseEnvironment $Database ('twillby_pudge_'+$Role) (Unprotect-ForCurrentUser $config.('pudge'+$Role+'DbPassword'))}
function Pudge-Registry {
 $env:TWILLBY_AUTHORITY_DATABASE='twillby_treasury_authority_test';$env:TWILLBY_AUTHORITY_READER='twillby_authority_reader';$env:TWILLBY_AUTHORITY_PASSWORD_FILE=Economy-SecretFile 'authorityReaderPassword'
}
switch($Action){
 'pudge-cloud-configure' {
  $cloud=Get-Content -LiteralPath (Join-Path $runtimeDirectory 'pudge-livekit-cloud.private.json') -Raw | ConvertFrom-Json
  $uri=[uri]$cloud.url
  if($uri.Scheme -ne 'wss' -or $uri.Host -notmatch '^[a-z0-9-]+\.livekit\.cloud$' -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/' -or $cloud.apiKey -notmatch '^API[A-Za-z0-9]{8,80}$' -or $cloud.apiSecret.Length -lt 32){throw 'Unexpected approved Cloud credential format; no values printed.'}
  if($config.PSObject.Properties['pudgeCloudLivekitSecret']){
   if((Unprotect-ForCurrentUser $config.pudgeCloudLivekitSecret) -cne $cloud.apiSecret){throw 'Existing Cloud credential differs; refusing replacement.'}
  }else{
   $config | Add-Member -NotePropertyName pudgeCloudLivekitSecret -NotePropertyValue (ConvertFrom-SecureString (ConvertTo-SecureString -String $cloud.apiSecret -AsPlainText -Force))
   [IO.File]::WriteAllText($configPath,($config|ConvertTo-Json -Depth 10),[Text.UTF8Encoding]::new($false))
  }
  $secretFile=Write-SecretFile 'pudgeCloudLivekitSecret.txt' $cloud.apiSecret
  $metadata=@{url=$cloud.url;apiKey=$cloud.apiKey;secretFile=$secretFile}
  [IO.File]::WriteAllText((Join-Path $runtimeDirectory 'pudge-cloud-media.private.json'),($metadata|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  Write-Output 'Cloud secret encrypted for the current Windows owner; private provider configuration ready.'
 }
 'start-pudge-quick-tunnel' {
  $receipt=Join-Path $repo '.runtime/transactions/TW-WO-005B-quick-tunnel-r1.json'
  if(Test-Path -LiteralPath $receipt){throw 'Existing temporary tunnel must be inspected, not duplicated.'}
  Assert-FreePort 18917
  $binary=Join-Path $repo '.runtime/tools/cloudflared-2026.12.0/cloudflared.exe'
  if((Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash.ToLowerInvariant() -ne 'd0e5ea55d46d0d28e5b55029f5a960b08751594634eb75e43652aeeb0082bcba'){throw 'Official cloudflared binary hash differs.'}
  $empty=Join-Path $runtimeDirectory 'pudge-cloudflared-empty.yml';[IO.File]::WriteAllText($empty,'{}',[Text.UTF8Encoding]::new($false))
  $stdout=Join-Path $logDirectory 'pudge-quick-tunnel-r1.out.log';$stderr=Join-Path $logDirectory 'pudge-quick-tunnel-r1.err.log'
  # Target is the restricted ingress only. No listener exists until verified public startup.
  $process=Start-Process -FilePath $binary -ArgumentList @('tunnel','--config',('"'+$empty+'"'),'--url','http://127.0.0.1:18917','--protocol','http2','--no-autoupdate') -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
  $record=@{state='tunnel-process-started-ingress-not-yet-enabled';pid=$process.Id;target='http://127.0.0.1:18917';stdout=$stdout;stderr=$stderr}
  [IO.File]::WriteAllText($receipt,($record|ConvertTo-Json),[Text.UTF8Encoding]::new($false));Write-Output "Temporary tunnel process started (PID $($process.Id)); restricted ingress remains disabled."
 }
 'pudge-public-configure' {
  $record=Get-Content -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-005B-quick-tunnel-r1.json') -Raw | ConvertFrom-Json
  $text=(Get-Content -LiteralPath $record.stderr -Raw)+(Get-Content -LiteralPath $record.stdout -Raw)
  $match=[regex]::Match($text,'https://[a-z0-9-]+\.trycloudflare\.com')
  if(-not $match.Success){throw 'No observed temporary HTTPS origin yet; inspect tunnel status.'}
  $origin=$match.Value
  [IO.File]::WriteAllText((Join-Path $runtimeDirectory 'pudge-public-origin.json'),(@{origin=$origin}|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  [IO.File]::WriteAllText((Join-Path $runtimeDirectory 'pudge-public-webhooks.json'),(@{'pudge-provider'='http://127.0.0.1:18906/webhooks/livekit'}|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  Economy-SecretFile 'pudgePublicAuthSecret' | Out-Null
  Write-Output "Exact temporary public origin prepared: $origin"
 }
 {$_ -in @('start-pudge-public-ingress','start-pudge-persistent-ingress')} {
  $public=Get-Content -LiteralPath (Join-Path $runtimeDirectory 'pudge-public-origin.json') -Raw | ConvertFrom-Json
  $env:TWILLBY_ORIGIN=$public.origin;$env:TWILLBY_PUBLIC_ACCESS='explicit-testnet-only';$env:TWILLBY_INGRESS_NETWORK='explicit-pudge-only';$env:TWILLBY_INGRESS_PORT='18917';$env:TWILLBY_INGRESS_APPLICATION='http://127.0.0.1:18914';$env:TWILLBY_INGRESS_WEBHOOKS_FILE=Join-Path $runtimeDirectory 'pudge-public-webhooks.json'
  if($Action -eq 'start-pudge-persistent-ingress') {
   $env:TWILLBY_ORIGIN='https://twillby.getmatterkeep.com'
   $env:TWILLBY_INGRESS_PORT='18935'
   $env:TWILLBY_INGRESS_APPLICATION='http://127.0.0.1:18934'
  }
  Start-LocalService $Action 'build/public-ingress-server.js' ([int]$env:TWILLBY_INGRESS_PORT)
 }
 'pudge-configure' {
  $credential=Economy-SecretFile 'pudgeProviderKey';$code=Economy-SecretFile 'pudgeTreasuryEnrollment'
  $hash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText($code).Trim()))).ToLowerInvariant()
  $configs=@{
   'pudge-treasuries.json'=@(@{id='pudge-organizer';physicalId=$pudgeLedger.treasuryId;genesis=$pudgeLedger.genesis;publicKey=$pudgeTreasury.info.pubkey;gateway='http://127.0.0.1:18907';observerFile=(Join-Path $pudgeScope 'gateway-observer.biscuit');payerFile=(Join-Path $pudgeScope 'gateway-payer.biscuit');enrollmentHash=$hash;ownerEmail='organizer@pudge.test.invalid';custody='Organizer-operated native Pudge account. Programmes share this physical treasury and its aggregate liability limit.'})
   'pudge-providers.json'=@(@{id='pudge-provider';endpoint='http://127.0.0.1:18906';destination=$pudgeProvider.info.pubkey;credentialFile=$credential})
   'pudge-receivers.json'=@(@{destination=$pudgeMember.info.pubkey;genesis=$pudgeLedger.genesis;currency='Fibt';endpoint='http://127.0.0.1:18516';observerFile=(Join-Path $pudgeScope 'observer.biscuit')})
   'pudge-owner-endpoints.json'=@('http://127.0.0.1:18908')
  }
  foreach($name in $configs.Keys){[IO.File]::WriteAllText((Join-Path $runtimeDirectory $name),(ConvertTo-Json -InputObject $configs[$name] -Depth 8),[Text.UTF8Encoding]::new($false))}
  foreach($name in @('pudgeAuthSecret','pudgeOwnerMaster','pudgeOwnerReceiptSeed','pudgeReviewVaultKey','pudgeLivekitSecret')){Economy-SecretFile $name | Out-Null}
  Write-Output 'Private Pudge application configuration prepared; no financial dispatch.'
 }
 'start-pudge-gateway' {
  $channel=Get-Content -LiteralPath (Join-Path $pudgeRoot 'treasury-public-ready-r1.json') -Raw | ConvertFrom-Json
  Pudge-Database 'twillby_pudge_test' 'gateway';Pudge-Registry
  $env:TWILLBY_GATEWAY_NETWORK='explicit-pudge-only';$env:TWILLBY_GATEWAY_PORT='18907';$env:TWILLBY_PHYSICAL_TREASURY_ID=$pudgeLedger.treasuryId
  $env:TWILLBY_GATEWAY_NODE_KEY=$pudgeTreasury.info.pubkey;$env:TWILLBY_GATEWAY_NATIVE_RPC='http://127.0.0.1:18514'
  $env:TWILLBY_GATEWAY_NATIVE_OBSERVER_TOKEN_FILE=Join-Path $pudgeScope 'observer.biscuit';$env:TWILLBY_GATEWAY_NATIVE_PAYER_TOKEN_FILE=Join-Path $pudgeScope 'payer.biscuit'
  $env:TWILLBY_GATEWAY_BISCUIT_PUBLIC_KEY='17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
  $env:TWILLBY_GATEWAY_SPONSOR_CHANNEL=$channel.sender[0].channel_id;$env:TWILLBY_GATEWAY_PROVIDER_KEY=$pudgeProvider.info.pubkey
  $commerceRoute=Join-Path $runtimeDirectory 'persistent-commerce-route.private.json'
  if(Test-Path -LiteralPath $commerceRoute){
   $admitted=Get-Content -LiteralPath $commerceRoute -Raw | ConvertFrom-Json
   if($admitted.channelId -cnotmatch '^0x[0-9a-f]{64}$' -or $admitted.treasury -cne $pudgeTreasury.info.pubkey -or $admitted.provider -cne $pudgeProvider.info.pubkey){throw 'Persistent commerce route binding differs'}
   $env:TWILLBY_GATEWAY_COMMERCE_CHANNEL=$admitted.channelId
  }
  $walletConfig=Join-Path $runtimeDirectory 'remote-wallet-r1/product.json'
  if(Test-Path -LiteralPath $walletConfig){$env:TWILLBY_GATEWAY_BROWSER_WALLET_CONFIG_FILE=$walletConfig}
  Start-LocalService 'pudge-gateway' 'build/treasury-gateway-server.js' 18907
 }
 'start-pudge-reward-gateway' {
  $receipt = Join-Path $RuntimeRoot 'transactions/TW-WO-006B-dedicated-pudge-admission.private.json'
  $admission = Get-Content -LiteralPath $receipt -Raw | ConvertFrom-Json
  $scope = '\\wsl.localhost\Ubuntu\home\timot\twillby-work\reward-payer-pudge-r1\secrets'
  $readyFile = Join-Path (Split-Path $scope) 'payer-ready.json'
  $ready = Get-Content -LiteralPath $readyFile -Raw | ConvertFrom-Json
  if ($admission.genesis -cne $pudgeLedger.genesis -or $admission.payer -cne $ready.payer -or
      $admission.channelId -cne $ready.channelId -or $admission.physicalId -eq $pudgeLedger.treasuryId) {
    throw 'Dedicated reward payer admission does not match its channel.'
  }
  Pudge-Database 'twillby_pudge_test' 'gateway'; Pudge-Registry
  foreach ($variable in @('TWILLBY_GATEWAY_COMMERCE_CHANNEL','TWILLBY_GATEWAY_REWARD_CHANNEL','TWILLBY_GATEWAY_REWARD_PEER')) {
    Remove-Item "Env:$variable" -ErrorAction SilentlyContinue
  }
  $env:TWILLBY_GATEWAY_NETWORK = 'explicit-pudge-only'
  $env:TWILLBY_GATEWAY_PORT = '18953'
  $env:TWILLBY_PHYSICAL_TREASURY_ID = $admission.physicalId
  $env:TWILLBY_GATEWAY_NODE_KEY = $admission.payer
  $env:TWILLBY_GATEWAY_NATIVE_RPC = 'http://127.0.0.1:18765'
  $env:TWILLBY_GATEWAY_NATIVE_OBSERVER_TOKEN_FILE = Join-Path $scope 'observer.biscuit'
  $env:TWILLBY_GATEWAY_NATIVE_PAYER_TOKEN_FILE = Join-Path $scope 'payer.biscuit'
  $env:TWILLBY_GATEWAY_BISCUIT_PUBLIC_KEY = '17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
  $env:TWILLBY_GATEWAY_DEDICATED_REWARD_CHANNEL = $admission.channelId
  $env:TWILLBY_GATEWAY_BROWSER_WALLET_CONFIG_FILE = Join-Path $runtimeDirectory 'persistent-wallet/product.json'
  Start-LocalService 'pudge-reward-gateway' 'build/treasury-gateway-server.js' 18953
 }
 'start-pudge-reward-wallet' {
  $env:TWILLBY_WALLET_CONFIG_FILE = Join-Path $runtimeDirectory 'persistent-wallet/reward-qualification-gateway.private.json'
  $wallet = Get-Content -LiteralPath $env:TWILLBY_WALLET_CONFIG_FILE -Raw | ConvertFrom-Json
  if ($wallet.origin -cne 'https://twillby-wallet.getmatterkeep.com' -or
      $wallet.productOrigin -cne 'https://twillby.getmatterkeep.com' -or
      $wallet.database -cne 'twillby_remote_wallet_test' -or
      $wallet.port -ne 18954 -or $wallet.view -or $wallet.owner -or -not $wallet.enforceEnrollmentOrigin) {
    throw 'Reward wallet qualification binding differs.'
  }
  Set-DatabaseEnvironment $wallet.database 'twillby_remote_wallet' ((Get-Content -LiteralPath (Join-Path $runtimeDirectory 'remote-wallet-r1/database-password.txt') -Raw).Trim())
  $env:NODE_ENV = 'production'
  $env:TWILLBY_PUBLIC_ACCESS = 'explicit-testnet-only'
  Start-LocalService $Action 'build/browser-wallet-server.js' 18954
 }
 'start-pudge-owner' {
  Pudge-Database 'twillby_pudge_owner_test' 'owner';Pudge-Registry
  $env:TWILLBY_OWNER_NETWORK='explicit-pudge-only';$env:TWILLBY_OWNER_PORT='18908';$env:TWILLBY_OWNER_NATIVE_RPC='http://127.0.0.1:18516';$env:TWILLBY_OWNER_NODE_KEY=$pudgeMember.info.pubkey;$env:TWILLBY_OWNER_PHYSICAL_ID=$pudgeLedger.ownerId;$env:TWILLBY_OWNER_ORIGIN='http://127.0.0.1:18904'
  $env:TWILLBY_OWNER_MASTER_FILE=Economy-SecretFile 'pudgeOwnerMaster';$env:TWILLBY_OWNER_RECEIPT_SEED_FILE=Economy-SecretFile 'pudgeOwnerReceiptSeed'
  $env:TWILLBY_OWNER_OBSERVER_FILE=Join-Path $pudgeScope 'observer.biscuit';$env:TWILLBY_OWNER_PAYER_FILE=Join-Path $pudgeScope 'payer.biscuit';$env:TWILLBY_OWNER_INVOICE_FILE=Join-Path $pudgeScope 'invoice-manager.biscuit'
  Start-LocalService 'pudge-owner' 'build/owner-wallet-server.js' 18908
 }
 'start-pudge-provider' {
  Pudge-Database 'twillby_pudge_provider_test' 'provider'
  $env:TWILLBY_COMMERCIAL_NETWORK='explicit-pudge-only';$env:TWILLBY_COMMERCE_PROVIDER_PORT='18906';$env:TWILLBY_COMMERCE_PROVIDER_RPC='http://127.0.0.1:18515'
  $env:TWILLBY_COMMERCE_PROVIDER_KEY_FILE=Economy-SecretFile 'pudgeProviderKey';$env:TWILLBY_REVIEW_VAULT_KEY_FILE=Economy-SecretFile 'pudgeReviewVaultKey'
  $env:TWILLBY_COMMERCE_PROVIDER_OBSERVER_FILE=Join-Path $pudgeScope 'observer.biscuit';$env:TWILLBY_COMMERCE_PROVIDER_INVOICE_FILE=Join-Path $pudgeScope 'invoice-manager.biscuit'
  $env:LIVEKIT_URL='ws://127.0.0.1:7890';$env:LIVEKIT_API_KEY='twillby_pudge_local';$env:LIVEKIT_API_SECRET_FILE=Economy-SecretFile 'pudgeLivekitSecret'
  $cloudPath=Join-Path $runtimeDirectory 'pudge-cloud-media.private.json'
  if(Test-Path -LiteralPath $cloudPath){$cloud=Get-Content -LiteralPath $cloudPath -Raw | ConvertFrom-Json;$env:LIVEKIT_URL=$cloud.url;$env:LIVEKIT_API_KEY=$cloud.apiKey;$env:LIVEKIT_API_SECRET_FILE=$cloud.secretFile}
  Start-LocalService 'pudge-provider' 'build/commercial-provider-server.js' 18906
 }
 'start-pudge-media' {
  Assert-FreePort 7890;Assert-FreePort 7891
  $media=@{port=7890;bind_addresses=@('127.0.0.1');rtc=@{tcp_port=7891;node_ip='127.0.0.1';use_external_ip=$false;port_range_start=50030;port_range_end=50050};room=@{auto_create=$false};keys=@{twillby_pudge_local=[IO.File]::ReadAllText((Economy-SecretFile 'pudgeLivekitSecret')).Trim()};webhook=@{api_key='twillby_pudge_local';urls=@('http://127.0.0.1:18906/webhooks/livekit')};logging=@{level='warn'}}
  $path=Join-Path $runtimeDirectory 'pudge-livekit.private.json';[IO.File]::WriteAllText($path,($media|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
  $process=Start-Process -FilePath (Join-Path $repo '.runtime/tools/livekit-1.13.11/livekit-server.exe') -ArgumentList @('--config',('"'+$path+'"'),'--bind','127.0.0.1','--node-ip','127.0.0.1') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDirectory 'pudge-livekit.out.log') -RedirectStandardError (Join-Path $logDirectory 'pudge-livekit.err.log')
  Write-Output "Private Pudge qualification media launched, PID $($process.Id)."
 }
 {$_ -in @('start-pudge-app','start-pudge-public-app','start-pudge-persistent-app','start-pudge-reward-app')} {
  $channel=Get-Content -LiteralPath (Join-Path $pudgeRoot 'treasury-public-ready-r1.json') -Raw | ConvertFrom-Json
  Pudge-Database 'twillby_pudge_test' 'app'
  Remove-Item Env:TWILLBY_PUBLIC_ACCESS -ErrorAction SilentlyContinue
  $env:PORT='18904';$env:TWILLBY_ORIGIN='http://127.0.0.1:18904';$env:BETTER_AUTH_URL=$env:TWILLBY_ORIGIN;$env:BETTER_AUTH_SECRET=[IO.File]::ReadAllText((Economy-SecretFile 'pudgeAuthSecret')).Trim()
  $env:TWILLBY_ENABLE_TESTNET_PAYMENTS='explicit-pudge-only';$env:TWILLBY_FIBER_RPC='http://127.0.0.1:18514';$env:TWILLBY_FIBER_TOKEN_FILE=Join-Path $pudgeScope 'observer.biscuit';$env:TWILLBY_TREASURY_CHANNEL=$channel.sender[0].channel_id;$env:TWILLBY_TREASURY_REF='pudge-enrolled-treasury';$env:TWILLBY_TREASURY_OWNER_EMAIL='organizer@pudge.test.invalid'
  $env:TWILLBY_PROVIDER_URL='http://127.0.0.1:18905';$env:TWILLBY_PROVIDER_KEY_FILE=Economy-SecretFile 'pudgeProviderKey';$env:TWILLBY_PROVIDER_PUBKEY=$pudgeProvider.info.pubkey;$env:TWILLBY_MAX_FEE_SHANNONS='1000'
  $env:TWILLBY_TREASURY_GATEWAY_URL='http://127.0.0.1:18907';$env:TWILLBY_GATEWAY_OBSERVER_TOKEN_FILE=Join-Path $pudgeScope 'gateway-observer.biscuit';$env:TWILLBY_GATEWAY_PAYER_TOKEN_FILE=Join-Path $pudgeScope 'gateway-payer.biscuit'
  $env:TWILLBY_ENABLE_COMMERCIAL_SERVICES='explicit-pudge-only';$env:TWILLBY_COMMERCIAL_PROVIDERS_FILE=Join-Path $runtimeDirectory 'pudge-providers.json';$env:TWILLBY_ENROLLED_TREASURIES_FILE=Join-Path $runtimeDirectory 'pudge-treasuries.json';$env:TWILLBY_REWARD_RECEIVERS_FILE=Join-Path $runtimeDirectory 'pudge-receivers.json';$env:TWILLBY_OWNER_ENDPOINTS_FILE=Join-Path $runtimeDirectory 'pudge-owner-endpoints.json'
  $env:TWILLBY_EXTERNAL_MEMBER_OBSERVER_RPC='http://127.0.0.1:18516';$env:TWILLBY_EXTERNAL_MEMBER_OBSERVER_TOKEN_FILE=Join-Path $pudgeScope 'observer.biscuit';Remove-Item Env:TWILLBY_EXTERNAL_MEMBER_CKB_RPC -ErrorAction SilentlyContinue
  if($Action -ne 'start-pudge-app'){
   $public=Get-Content -LiteralPath (Join-Path $runtimeDirectory 'pudge-public-origin.json') -Raw | ConvertFrom-Json
   $walletConfig=Join-Path $runtimeDirectory 'remote-wallet-r1/product.json'
   if($Action -in @('start-pudge-persistent-app','start-pudge-reward-app')){
    $public.origin='https://twillby.getmatterkeep.com'
    $walletConfig=Join-Path $runtimeDirectory 'persistent-wallet/product.json'
    if(-not (Test-Path -LiteralPath $walletConfig)){throw 'Prepare the persistent wallet first.'}
    $plannerConfig=Join-Path $runtimeDirectory 'external-planner-return.private.json'
    if(Test-Path -LiteralPath $plannerConfig){$env:TWILLBY_PLANNER_RETURN_CONFIG=$plannerConfig}
   }
   if(Test-Path -LiteralPath $walletConfig){$env:TWILLBY_BROWSER_WALLET_CONFIG_FILE=$walletConfig}
   if(Test-Path -LiteralPath $walletConfig){$env:TWILLBY_MAX_FEE_SHANNONS='10000'}
   $env:PORT='18914';$env:TWILLBY_ORIGIN=$public.origin;$env:BETTER_AUTH_URL=$public.origin;$env:BETTER_AUTH_SECRET=[IO.File]::ReadAllText((Economy-SecretFile 'pudgePublicAuthSecret')).Trim();$env:NODE_ENV='production';$env:TWILLBY_PUBLIC_ACCESS='explicit-testnet-only'
   if($Action -eq 'start-pudge-persistent-app'){
    $env:PORT='18934'
    $grantConfig=Join-Path $runtimeDirectory 'pudge-founder-grant.private.json'
    if(Test-Path -LiteralPath $grantConfig){
     $grant=Get-Content -LiteralPath $grantConfig -Raw | ConvertFrom-Json
     $env:TWILLBY_TESTNET_GRANT_ROUTE=$grant.routeId
     $env:TWILLBY_TESTNET_GRANT_PROVIDER=$pudgeProvider.info.pubkey -replace '^0x',''
    }
   }
   if($Action -eq 'start-pudge-reward-app'){
    $env:PORT='18955'
    $env:TWILLBY_ENROLLED_TREASURIES_FILE=Join-Path $runtimeDirectory 'pudge-treasuries-reward-qualification.private.json'
   }
   Start-LocalService $Action 'build/server.js' ([int]$env:PORT)
  }else{Start-LocalService 'pudge-app' 'build/server.js' 18904}
 }
}
