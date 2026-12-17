param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('pudge-public-audit','pudge-audit','pudge-queue-bootstrap','pudge-cloud-configure','start-pudge-quick-tunnel','pudge-public-configure','start-pudge-public-app','start-pudge-public-ingress','start-pudge-persistent-app','start-pudge-persistent-ingress','pudge-configure','start-pudge-gateway','start-pudge-reward-gateway','start-pudge-reward-app','start-pudge-reward-wallet','start-pudge-owner','start-pudge-provider','start-pudge-media','start-pudge-app','pudge-prepare','earned-audit-pinned','earned-audit-followup','earned-audit','earned-owner-prepare','start-earned-owner','earned-configure','generalize-reload','generalize-configure','start-generalized-provider-b','start-generalized-gateway-b','generalize-infrastructure','generalize-permissions','generalize-prepare','bootstrap','economy-bootstrap','economy-inspect','economy-qualify','economy-audit','start-economy-app','start-economy-provider-a','start-economy-provider-b','start-economy-wallet','integration-bootstrap','migrate','inspect-qualification','api-test','authority-test','commerce-test','owner-test','owner-prepare','owner-qualify','owner-inspect','owner-harden','owner-audit','start-owner-authority','commerce-qualify','commerce-harden','commerce-prepare','start-commercial-provider','start-livekit','authority-prepare','authority-activate','authority-qualify','authority-regression','authority-inspect','authority-audience-inspect','start-treasury-gateway','fence-live-treasuries','reward-test','e2e-test','test','build','start-provider','start-app','qualify')]
    [string] $Action,
    [string] $RuntimeRoot
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$appDirectory = Join-Path $repo 'apps\twillby'
if ($RuntimeRoot -and $Action -notin @('start-pudge-reward-gateway','start-pudge-reward-app','start-pudge-reward-wallet')) { throw 'Separate runtime is supported for dedicated reward qualification only.' }
if ($RuntimeRoot) { $RuntimeRoot = (Resolve-Path -LiteralPath $RuntimeRoot).Path }
else { $RuntimeRoot = Join-Path $repo '.runtime' }
$runtimeDirectory = Join-Path $RuntimeRoot 'local\twillby-test-20261206'
$configPath = Join-Path $runtimeDirectory 'secrets.dpapi.json'
$logDirectory = Join-Path $RuntimeRoot 'logs'
$origin = 'http://127.0.0.1:18882'
$providerUrl = 'http://127.0.0.1:18883'
$ownerId = 'organizer-wo003-20261206@test.invalid'

if (-not (Test-Path -LiteralPath $configPath)) { throw 'Run scripts/Provision-TwillbyTestPostgres.ps1 first.' }
$config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
if ($config.version -ne 1 -or $config.createdFor -ne [System.Security.Principal.WindowsIdentity]::GetCurrent().Name) {
    throw 'Protected test configuration belongs to another account or version.'
}

function Unprotect-ForCurrentUser([string] $Value) {
    $secure = ConvertTo-SecureString -String $Value
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

function Set-DatabaseEnvironment([string] $Database, [string] $User, [string] $Password) {
    $env:TWILLBY_TEST_DATABASE = '1'
    $env:NODE_ENV = 'test'
    $env:PGHOST = '127.0.0.1'
    $env:PGPORT = '55433'
    $env:PGDATABASE = $Database
    $env:PGUSER = $User
    $env:PGPASSWORD = $Password
    $env:DATABASE_URL = ''
    $env:PROVIDER_PGDATABASE = 'twillby_provider_test'
}

function Run-Npm([string[]] $Arguments) {
    Push-Location $appDirectory
    try {
        & npm.cmd @Arguments
        if ($LASTEXITCODE -ne 0) { throw "npm $($Arguments -join ' ') failed with exit code $LASTEXITCODE." }
    } finally { Pop-Location }
}

function Write-SecretFile([string] $Name, [string] $Value) {
    $path = Join-Path $runtimeDirectory $Name
    if (Test-Path -LiteralPath $path) {
        if ([System.IO.File]::ReadAllText($path).Trim() -cne $Value) { throw "Protected credential file differs from the DPAPI configuration: $Name" }
        return $path
    }
    [System.IO.File]::WriteAllText($path, $Value, [System.Text.UTF8Encoding]::new($false))
    return $path
}

function Economy-SecretFile([string] $Name) {
    if (-not $config.PSObject.Properties[$Name]) {
        $buffer = [byte[]]::new(32)
        $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $generator.GetBytes($buffer) } finally { $generator.Dispose() }
        $value = [Convert]::ToBase64String($buffer)
        $encrypted = ConvertFrom-SecureString (ConvertTo-SecureString -String $value -AsPlainText -Force)
        $config | Add-Member -NotePropertyName $Name -NotePropertyValue $encrypted
        [IO.File]::WriteAllText($configPath,($config | ConvertTo-Json -Depth 10),[Text.UTF8Encoding]::new($false))
    }
    return Write-SecretFile ($Name + '.txt') (Unprotect-ForCurrentUser $config.$Name)
}

function Assert-FreePort([int] $Port) {
    $listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
    if ($listener) { throw "Loopback port $Port is already in use; refusing to disturb its process." }
}

function Set-OrganizerPaymentEnvironment {
    $env:TWILLBY_ENABLE_TESTNET_PAYMENTS = 'explicit-devnet-only'
    $env:TWILLBY_FIBER_RPC = 'http://127.0.0.1:18314'
    $env:TWILLBY_FIBER_TOKEN_FILE = Write-SecretFile 'treasury-fiber-token.txt' (Unprotect-ForCurrentUser $config.treasuryRpcToken)
    $env:TWILLBY_TREASURY_CHANNEL = '0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e'
    $env:TWILLBY_TREASURY_REF = 'twillby-devnet-20261206-a92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e'
    $env:TWILLBY_PROVIDER_URL = $providerUrl
    $env:TWILLBY_PROVIDER_KEY_FILE = Write-SecretFile 'provider-api-key.txt' (Unprotect-ForCurrentUser $config.providerApiKey)
    $env:TWILLBY_PROVIDER_PUBKEY = '02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6'
    $env:TWILLBY_MAX_FEE_SHANNONS = '0'
    $env:TWILLBY_TREASURY_OWNER_EMAIL = $config.organizerEmail
    $env:BETTER_AUTH_SECRET = Unprotect-ForCurrentUser $config.authSecret
    $env:BETTER_AUTH_URL = $origin
    $env:TWILLBY_ORIGIN = $origin
    $env:PORT = '18882'
}

function Start-LocalService([string] $Name, [string] $EntryPoint, [int] $Port) {
    Assert-FreePort $Port
    New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $stdout = Join-Path $logDirectory "twillby-test-$Name-$stamp.out.log"
    $stderr = Join-Path $logDirectory "twillby-test-$Name-$stamp.err.log"
    $node = (Get-Command node.exe).Source
    $process = Start-Process -FilePath $node -ArgumentList (Join-Path $appDirectory $EntryPoint) -WorkingDirectory $appDirectory -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        $listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
        if ($listener) { Write-Host "Started isolated $Name service on 127.0.0.1:$Port (PID $($process.Id))."; return }
        if ($process.HasExited) {
            $lines = if (Test-Path $stderr) { (Get-Content $stderr -Tail 12) -join "`n" } else { '' }
            throw "Isolated $Name service exited with code $($process.ExitCode). $lines"
        }
    }
    throw "Isolated $Name service did not listen on 127.0.0.1:$Port."
}

function Run-ApiIntegration {
    $port = 18784
    $testOrigin = "http://127.0.0.1:$port"
    Assert-FreePort $port
    $env:TWILLBY_TEST_ORIGIN = $testOrigin
    $env:PORT = [string]$port
    $env:TWILLBY_ORIGIN = $testOrigin
    $env:BETTER_AUTH_URL = $testOrigin
    $env:BETTER_AUTH_SECRET = Unprotect-ForCurrentUser $config.authSecret
    $env:TWILLBY_TEST_DISABLE_AUTH_RATE_LIMIT = '1'
    Remove-Item Env:TWILLBY_ENABLE_TESTNET_PAYMENTS -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $stdout = Join-Path $logDirectory "twillby-test-api-$stamp.out.log"
    $stderr = Join-Path $logDirectory "twillby-test-api-$stamp.err.log"
    $node = (Get-Command node.exe).Source
    $entry = Join-Path $appDirectory 'build/server.js'
    $process = Start-Process -FilePath $node -ArgumentList $entry -WorkingDirectory $appDirectory -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
    try {
        $ready = $false
        for ($i = 0; $i -lt 30; $i++) {
            Start-Sleep -Milliseconds 500
            if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { $ready = $true; break }
            if ($process.HasExited) { break }
        }
        if (-not $ready) { throw 'Isolated API test server did not start.' }
        Run-Npm @('run','test:api')
    } finally {
        if (-not $process.HasExited) {
            $candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.Id)"
            if (-not $candidate -or $candidate.CommandLine -notlike "*$entry*") { throw 'Refusing to stop a process that does not match the isolated API test server.' }
            Stop-Process -Id $process.Id -Force
            $process.WaitForExit()
        }
    }
}

switch ($Action) {
    'bootstrap' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        $env:TWILLBY_TEST_APP_PASSWORD = Unprotect-ForCurrentUser $config.databaseApp
        Push-Location $appDirectory
        try { & node.exe 'test/provision-test-databases.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Disposable database bootstrap failed.' } }
        finally { Pop-Location }
    }
    {$_ -in @('pudge-cloud-configure','start-pudge-quick-tunnel','pudge-public-configure','start-pudge-public-app','start-pudge-public-ingress','start-pudge-persistent-app','start-pudge-persistent-ingress','pudge-configure','start-pudge-gateway','start-pudge-reward-gateway','start-pudge-reward-app','start-pudge-reward-wallet','start-pudge-owner','start-pudge-provider','start-pudge-media','start-pudge-app')} { . (Join-Path $PSScriptRoot 'Twillby-PudgeActions.ps1') }
    'pudge-public-audit' {
        Set-DatabaseEnvironment 'twillby_pudge_test' 'twillby_pudge_app' (Unprotect-ForCurrentUser $config.pudgeappDbPassword)
        $env:TWILLBY_AUDIT_PROVIDER_PASSWORD = Unprotect-ForCurrentUser $config.pudgeproviderDbPassword
        Push-Location $appDirectory
        try { & node.exe 'test/audit-public-access.mjs'; if($LASTEXITCODE -ne 0){throw 'Public access status-only audit failed.'} }
        finally { Remove-Item Env:TWILLBY_AUDIT_PROVIDER_PASSWORD -ErrorAction SilentlyContinue; Pop-Location }
    }
    'pudge-audit' {
        Set-DatabaseEnvironment 'twillby_pudge_test' 'twillby_pudge_app' (Unprotect-ForCurrentUser $config.pudgeappDbPassword)
        Push-Location $appDirectory
        try { & node.exe 'test/audit-public-pudge.mjs'; if($LASTEXITCODE -ne 0){throw 'Public Pudge status-only audit failed.'} }
        finally { Pop-Location }
    }
    'pudge-queue-bootstrap' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Push-Location $appDirectory
        try { & node.exe 'test/bootstrap-pudge-queues.mjs' '--bootstrap-new-pudge-queues'; if($LASTEXITCODE -ne 0){throw 'New Pudge queue bootstrap stopped; preserve state.'} }
        finally { Pop-Location }
    }
    'pudge-prepare' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        foreach($role in @('app','gateway','owner','provider')){ [Environment]::SetEnvironmentVariable(('TWILLBY_PUDGE_'+$role.ToUpper()+'_PASSWORD_FILE'),(Economy-SecretFile ('pudge'+$role+'DbPassword')),'Process') }
        Push-Location $appDirectory
        try { & node.exe 'test/prepare-public-pudge-ledgers.mjs' '--prepare-public-pudge-ledgers'; if($LASTEXITCODE -ne 0){throw 'Pudge infrastructure preparation stopped; preserve state.'} }
        finally { Pop-Location }
    }
    'earned-audit-pinned' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/audit-earned-portability.mjs' '--pinned-source-run-r3'; if ($LASTEXITCODE -ne 0) { throw 'Pinned source earnings audit failed.' } }
        finally { Pop-Location }
    }
    'earned-audit-followup' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/audit-earned-portability.mjs' '--followup-balanced-evidence'; if ($LASTEXITCODE -ne 0) { throw 'Read-only follow-up earnings audit failed.' } }
        finally { Pop-Location }
    }
    'earned-audit' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/audit-earned-portability.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Read-only earnings audit failed.' } }
        finally { Pop-Location }
    }
    'economy-audit' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        $env:TWILLBY_ECONOMY_RECEIPT=Join-Path $repo 'docs/evidence/receipts/payout-safety-economy-devnet-r1.json'
        $env:TWILLBY_ECONOMY_WALLET_TOKEN_FILE=Economy-SecretFile 'economyMemberWalletKey'
        Push-Location $appDirectory
        try { & node.exe 'test/audit-economy-qualification.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Economy financial audit failed.' } }
        finally { Pop-Location }
    }
    'economy-qualify' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        $env:TWILLBY_TREASURY_OWNER_EMAIL=$config.organizerEmail
        $env:TWILLBY_ECONOMY_RECEIPT=Join-Path $repo 'docs/evidence/receipts/payout-safety-economy-devnet-r1.json'
        $env:TWILLBY_ECONOMY_CREDENTIALS=Join-Path $runtimeDirectory 'economy-r1.credentials.json'
        $env:TWILLBY_ECONOMY_BROWSER_PROFILE=Join-Path $repo '.runtime/state/wo004-economy-r1-profile'
        $env:TWILLBY_ECONOMY_WALLET_TOKEN_FILE=Economy-SecretFile 'economyMemberWalletKey'
        $env:TWILLBY_ECONOMY_PROVIDER_A_KEY_FILE=Economy-SecretFile 'economyProviderAKey'
        $env:TWILLBY_ECONOMY_PROVIDER_B_KEY_FILE=Economy-SecretFile 'economyProviderBKey'
        Push-Location $appDirectory
        try { & node.exe 'test/qualify-economy-devnet.mjs' '--execute-isolated-devnet-economy'; if ($LASTEXITCODE -ne 0) { throw 'Economy qualifier stopped; inspect its exclusive receipt before any further dispatch.' } }
        finally { Pop-Location }
    }
    'economy-inspect' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/inspect-economy-state.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Economy inspection failed.' } }
        finally { Pop-Location }
    }
    'economy-bootstrap' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Push-Location $appDirectory
        try { & node.exe 'test/provision-economy-databases.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Economy database setup failed.' } }
        finally { Pop-Location }
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:test')
        Set-DatabaseEnvironment 'twillby_economy_provider_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:provider:test')
        Set-DatabaseEnvironment 'twillby_economy_provider_a_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:provider:test')
        Set-DatabaseEnvironment 'twillby_economy_member_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/migrate-member-wallet-database.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Member wallet migration failed.' } }
        finally { Pop-Location }
    }
    'integration-bootstrap' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Push-Location $appDirectory
        try { & node.exe 'test/provision-integration-databases.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Integration database bootstrap failed.' } }
        finally { Pop-Location }
    }
    'migrate' {
        Set-DatabaseEnvironment 'twillby_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:test')
        Set-DatabaseEnvironment 'twillby_provider_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:provider:test')
    }
    'inspect-qualification' {
        Set-DatabaseEnvironment 'twillby_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/inspect-qualification-state.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Qualification database inspection failed.' } }
        finally { Pop-Location }
    }
    'test' {
        $appPassword = Unprotect-ForCurrentUser $config.databaseApp
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' $appPassword
        Run-Npm @('run','migrate:test')
        Set-DatabaseEnvironment 'twillby_integration_provider_test' 'twillby_app' $appPassword
        Run-Npm @('run','migrate:provider:test')
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' $appPassword
        Run-Npm @('test')
        Run-Npm @('run','test:db')
        Run-ApiIntegration
        foreach ($port in @(18780,18781,18782)) { Assert-FreePort $port }
        $env:PROVIDER_PGDATABASE = 'twillby_integration_provider_test'
        Run-Npm @('run','test:e2e')
        Set-DatabaseEnvironment 'twillby_integration_provider_test' 'twillby_app' $appPassword
        Run-Npm @('run','test:provider')
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' $appPassword
        Run-Npm @('run','test:tasks')
        Push-Location $appDirectory
        try { & node.exe --test 'test/reward-payout.integration.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Reward payout integration tests failed.' } }
        finally { Pop-Location }
        Push-Location $appDirectory
        try { & node.exe --test 'test/payment-engine.integration.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Payment-engine integration tests failed.' } }
        finally { Pop-Location }
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Run-Npm @('run','test:auth:migration')
    }
    'fence-live-treasuries' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        $env:TWILLBY_AUTHORITY_FENCE_RECEIPT=Join-Path $repo '.runtime/transactions/TW-WO-004-physical-treasury-fence-r1.json'
        Push-Location $appDirectory
        try { & node.exe 'test/fence-live-treasuries.mjs' '--fence-isolated-devnet-ledgers'; if ($LASTEXITCODE -ne 0) { throw 'Physical treasury fencing stopped; inspect the exclusive receipt.' } }
        finally { Pop-Location }
    }
    'authority-prepare' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        $readerFile=Economy-SecretFile 'authorityReaderPassword'; $gatewayFile=Economy-SecretFile 'treasuryGatewayPassword'
        $env:TWILLBY_NEW_AUTHORITY_READER_PASSWORD=[IO.File]::ReadAllText($readerFile).Trim()
        $env:TWILLBY_NEW_GATEWAY_PASSWORD=[IO.File]::ReadAllText($gatewayFile).Trim()
        $env:TWILLBY_AUTHORITY_PREPARE_RECEIPT=Join-Path $repo '.runtime/transactions/TW-WO-004-authority-prepare-r2.json'
        Push-Location $appDirectory
        try { & node.exe 'test/prepare-treasury-authority.mjs' '--prepare-isolated-devnet-authority'; if ($LASTEXITCODE -ne 0) { throw 'Authority preparation stopped; inspect its protected receipt.' } }
        finally { Remove-Item Env:TWILLBY_NEW_AUTHORITY_READER_PASSWORD,Env:TWILLBY_NEW_GATEWAY_PASSWORD -ErrorAction SilentlyContinue; Pop-Location }
    }
    'authority-audience-inspect' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/inspect-gateway-audience.mjs' '--inspect-gateway-audience'; if ($LASTEXITCODE -ne 0) { throw 'Gateway audience inspection failed.' } }
        finally { Pop-Location }
    }
    'authority-inspect' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/inspect-authority-checkpoint.mjs' '--inspect-authority-checkpoint'; if ($LASTEXITCODE -ne 0) { throw 'Read-only authority inspection failed.' } }
        finally { Pop-Location }
    }
    'authority-regression' {
        Set-DatabaseEnvironment 'twillby_integration_provider_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','test:provider')
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','test:tasks')
        Push-Location $appDirectory
        try { & node.exe --test-concurrency=1 --test 'test/reward-payout.integration.mjs' 'test/payment-engine.integration.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Financial regression failed.' } }
        finally { Pop-Location }
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Run-Npm @('run','test:auth:migration')
    }
    'authority-qualify' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/qualify-authority-devnet.mjs' '--qualify-isolated-devnet-authority'; if ($LASTEXITCODE -ne 0) { throw 'Authority commerce qualification stopped; inspect its exclusive receipt, never replay an ambiguous payment.' } }
        finally { Pop-Location }
    }
    'authority-activate' {
        $listener=Get-NetTCPConnection -State Listen -LocalPort 18884
        $candidate=Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
        $entry=Join-Path $appDirectory 'build/server.js'
        $configuration=Get-Item (Join-Path $appDirectory 'build/live-config.js')
        if(-not $candidate -or $candidate.CommandLine -notlike "*$entry*" -or $candidate.CreationDate -lt $configuration.LastWriteTime){ throw 'New guarded economy application must be running before activation.' }
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        $env:TWILLBY_AUTHORITY_PREPARE_RECEIPT=Join-Path $repo '.runtime/transactions/TW-WO-004-authority-prepare-r2.json'
        $env:TWILLBY_AUTHORITY_ACTIVATE_RECEIPT=Join-Path $repo '.runtime/transactions/TW-WO-004-authority-activate-r2.json'
        Push-Location $appDirectory
        try { & node.exe 'test/activate-treasury-authority.mjs' '--activate-isolated-devnet-authority'; if ($LASTEXITCODE -ne 0) { throw 'Authority activation stopped; inspect its protected receipt.' } }
        finally { Pop-Location }
    }
    'start-treasury-gateway' {
        $prepared=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-004-authority-prepare-r2.json') | ConvertFrom-Json
        if ($prepared.state -ne 'prepared-fenced') { throw 'Reviewed authority preparation receipt is required.' }
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_treasury_gateway' (Unprotect-ForCurrentUser $config.treasuryGatewayPassword)
        $env:TWILLBY_GATEWAY_NETWORK='explicit-devnet-only'; $env:TWILLBY_GATEWAY_PORT='18887'
        $env:TWILLBY_AUTHORITY_DATABASE='twillby_treasury_authority_test'; $env:TWILLBY_AUTHORITY_READER='twillby_authority_reader'
        $env:TWILLBY_AUTHORITY_PASSWORD_FILE=Economy-SecretFile 'authorityReaderPassword'
        $env:TWILLBY_PHYSICAL_TREASURY_ID=$prepared.physicalId
        $env:TWILLBY_GATEWAY_NODE_KEY=$prepared.identity.publicKey
        $env:TWILLBY_GATEWAY_NATIVE_RPC='http://127.0.0.1:18314'
        $scopeRoot='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo004-authority\secrets\'
        $env:TWILLBY_GATEWAY_NATIVE_OBSERVER_TOKEN_FILE=$scopeRoot+'observer.biscuit'; $env:TWILLBY_GATEWAY_NATIVE_PAYER_TOKEN_FILE=$scopeRoot+'payer.biscuit'
        $env:TWILLBY_GATEWAY_BISCUIT_PUBLIC_KEY='17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
        $env:TWILLBY_GATEWAY_SPONSOR_CHANNEL='0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e'
        $env:TWILLBY_GATEWAY_PROVIDER_KEY='02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6'
        Start-LocalService 'treasury-gateway' 'build/treasury-gateway-server.js' 18887
    }
    'start-generalized-gateway-b' {
        $prepared=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-005A-infrastructure-r1.json') | ConvertFrom-Json
        if ($prepared.state -ne 'admitted') { throw 'Reviewed authority preparation receipt is required.' }
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_treasury_gateway' (Unprotect-ForCurrentUser $config.treasuryGatewayPassword)
        $env:TWILLBY_GATEWAY_NETWORK='explicit-devnet-only'; $env:TWILLBY_GATEWAY_PORT='18890'
        $env:TWILLBY_AUTHORITY_DATABASE='twillby_treasury_authority_test'; $env:TWILLBY_AUTHORITY_READER='twillby_authority_reader'
        $env:TWILLBY_AUTHORITY_PASSWORD_FILE=Economy-SecretFile 'authorityReaderPassword'
        $env:TWILLBY_PHYSICAL_TREASURY_ID=$prepared.physicalId
        $env:TWILLBY_GATEWAY_NODE_KEY=$prepared.nodeKey
        $env:TWILLBY_GATEWAY_NATIVE_RPC='http://127.0.0.1:18316'
        $scopeRoot='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo004-authority\secrets\'
        $env:TWILLBY_GATEWAY_NATIVE_OBSERVER_TOKEN_FILE=$scopeRoot+'observer.biscuit'; $env:TWILLBY_GATEWAY_NATIVE_PAYER_TOKEN_FILE=$scopeRoot+'payer.biscuit'
        $env:TWILLBY_GATEWAY_BISCUIT_PUBLIC_KEY='17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
        $env:TWILLBY_GATEWAY_SPONSOR_CHANNEL=$prepared.channelId
        $env:TWILLBY_GATEWAY_PROVIDER_KEY=$prepared.providerKey
        Start-LocalService 'generalized-gateway-b' 'build/treasury-gateway-server.js' 18890
    }
    'commerce-test' {
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:test')
        Push-Location $appDirectory
        try { & node.exe --test-concurrency=1 --test 'test/commerce.integration.mjs'; if($LASTEXITCODE -ne 0){throw 'Commercial PostgreSQL qualification failed.'} }
        finally { Pop-Location }
    }
    'owner-test' {
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:test')
        Push-Location $appDirectory
        try { & node.exe --test-concurrency=1 --test 'test/owner-wallet.integration.mjs' 'test/browser-wallet-enrollment.integration.mjs' 'test/browser-wallet-provisioning.integration.mjs' 'test/hosted-owner.integration.mjs'; if($LASTEXITCODE -ne 0){throw 'Owner authority integration failed.'} }
        finally { Pop-Location }
    }
    'owner-audit' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/audit-personal-commerce.mjs'; if($LASTEXITCODE -ne 0){throw 'Owner commerce audit incomplete; original evidence retained.'} }
        finally { Pop-Location }
    }
    'earned-owner-prepare' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        $env:TWILLBY_NEW_EARNED_OWNER_PASSWORD=[IO.File]::ReadAllText((Economy-SecretFile 'earnedOwnerDbPassword')).Trim()
        Economy-SecretFile 'earnedOwnerMaster' | Out-Null
        Economy-SecretFile 'earnedOwnerReceiptSeed' | Out-Null
        Push-Location $appDirectory
        try { & node.exe 'test/prepare-earned-owner.mjs' '--prepare-fresh-earned-owner'; if($LASTEXITCODE -ne 0){throw 'Earned account preparation stopped; preserve receipt.'} }
        finally { Remove-Item Env:TWILLBY_NEW_EARNED_OWNER_PASSWORD -ErrorAction SilentlyContinue; Pop-Location }
    }
    'earned-configure' {
        $prepared=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-005B-earned-owner-prepare-r1.json') | ConvertFrom-Json
        if($prepared.state -ne 'admitted'){throw 'Admitted fresh owner required.'}
        $routes=@(@{destination=$prepared.publicKey;genesis=$prepared.genesis;currency='Fibd';endpoint='http://127.0.0.1:18420';observerFile='//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo004-authority/secrets/observer.biscuit'})
        [IO.File]::WriteAllText((Join-Path $runtimeDirectory 'reward-receivers.json'),(ConvertTo-Json -InputObject $routes -Depth 4),[Text.UTF8Encoding]::new($false))
        Write-Output 'Configured fresh native receiver observation; private RPC remains loopback.'
    }
    'generalize-reload' {
        $migration=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-005A-migration-r1.json') | ConvertFrom-Json
        if($migration.state -ne 'completed'){throw 'Completed backed-up migration required.'}
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Push-Location $appDirectory
        try { & node.exe 'test/check-generalized-idle.mjs'; if($LASTEXITCODE -ne 0){throw 'Retained liabilities forbid routine reload.'} }
        finally { Pop-Location }
        $services=@(@{port=18884;entry='server.js';action='start-economy-app'},@{port=18887;entry='treasury-gateway-server.js';action='start-treasury-gateway'},@{port=18888;entry='commercial-provider-server.js';action='start-commercial-provider'},@{port=18419;entry='owner-wallet-server.js';action='start-owner-authority'},@{port=18890;entry='treasury-gateway-server.js';action='start-generalized-gateway-b'},@{port=18889;entry='commercial-provider-server.js';action='start-generalized-provider-b'})
        foreach($service in $services){
            $listener=Get-NetTCPConnection -State Listen -LocalAddress '127.0.0.1' -LocalPort $service.port -ErrorAction Stop
            $process=Get-CimInstance Win32_Process -Filter ('ProcessId='+$listener.OwningProcess)
            if($process.Name -ne 'node.exe' -or $process.CommandLine -notmatch [regex]::Escape(('build\'+$service.entry))){throw 'Listener identity differs; refusing reload.'}
        }
        foreach($service in $services){
            $listener=Get-NetTCPConnection -State Listen -LocalAddress '127.0.0.1' -LocalPort $service.port -ErrorAction Stop
            Stop-Process -Id $listener.OwningProcess -ErrorAction Stop
            & powershell.exe -NoProfile -File $PSCommandPath -Action $service.action
            if($LASTEXITCODE -ne 0){throw 'Targeted service reload incomplete; inspect existing logs.'}
        }
    }
    'generalize-configure' {
        $first=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-004-authority-prepare-r2.json') | ConvertFrom-Json
        $second=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-005A-infrastructure-r1.json') | ConvertFrom-Json
        if($second.state -ne 'admitted'){throw 'Completed infrastructure admission required.'}
        $scopeRoot='//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo004-authority/secrets/'
        $hash=[Security.Cryptography.SHA256]::Create()
        try {
            $oneCode=[IO.File]::ReadAllText((Economy-SecretFile 'generalizedOrganizerOneEnrollment')).Trim()
            $twoCode=[IO.File]::ReadAllText((Economy-SecretFile 'generalizedOrganizerTwoEnrollment')).Trim()
            $oneHash=([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($oneCode)))).Replace('-','').ToLowerInvariant()
            $twoHash=([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($twoCode)))).Replace('-','').ToLowerInvariant()
        } finally { $hash.Dispose() }
        $routes=@(
            @{id='organizer-one';physicalId=$first.physicalId;genesis=$first.identity.genesis;publicKey=$first.identity.publicKey;gateway='http://127.0.0.1:18887';observerFile=$scopeRoot+'gateway-observer.biscuit';payerFile=$scopeRoot+'gateway-payer.biscuit';enrollmentHash=$oneHash;ownerEmail=$config.organizerEmail;sharedWithEmails=@('organizer-one-005a-20261207-r1@test.invalid');custody='Team-operated native account. Explicit shared treasury with the retained community; every programme draws against one canonical physical balance.'},
            @{id='organizer-two';physicalId=$second.physicalId;genesis=$first.identity.genesis;publicKey=$second.nodeKey;gateway='http://127.0.0.1:18890';observerFile=$scopeRoot+'gateway-observer.biscuit';payerFile=$scopeRoot+'gateway-payer.biscuit';enrollmentHash=$twoHash;ownerEmail='organizer-two-005a-20261207-r1@test.invalid';custody='Separate team-operated native treasury account and admitted physical identity. Native operator retains signing, recovery and withdrawal control.'}
        )
        [IO.File]::WriteAllText((Join-Path $runtimeDirectory 'enrolled-treasuries.json'),(ConvertTo-Json -InputObject $routes -Depth 6),[Text.UTF8Encoding]::new($false))
        $transports=@(@{id='provider-a';endpoint='http://127.0.0.1:18888';destination='02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6';credentialFile=(Economy-SecretFile 'commercialProviderKey')},@{id='provider-b';endpoint='http://127.0.0.1:18889';destination=$second.providerKey;credentialFile=(Economy-SecretFile 'generalizedProviderBKey')})
        Economy-SecretFile 'generalizedProviderBVault' | Out-Null
        [IO.File]::WriteAllText((Join-Path $runtimeDirectory 'commercial-providers.json'),(ConvertTo-Json -InputObject $transports -Depth 5),[Text.UTF8Encoding]::new($false))
        Write-Output 'Configured two private admitted treasury routes and two authenticated provider transports; enrollment secrets remain protected.'
    }
    'generalize-infrastructure' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Push-Location $appDirectory
        try { & node.exe 'test/admit-generalized-infrastructure.mjs' '--admit-005a-infrastructure'; if($LASTEXITCODE -ne 0){throw '005A infrastructure admission stopped; preserve its exact receipt.'} }
        finally { Pop-Location }
    }
    'generalize-permissions' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Push-Location $appDirectory
        try { & node.exe 'test/generalized-runtime-permissions.mjs' '--grant-005a-runtime-enrollment'; if($LASTEXITCODE -ne 0){throw 'Runtime enrollment permission check failed.'} }
        finally { Pop-Location }
    }
    'generalize-prepare' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Push-Location $appDirectory
        try { & node.exe 'test/prepare-generalized-economy.mjs' '--prepare-005a-isolated-devnet'; if($LASTEXITCODE -ne 0){throw '005A migration stopped; preserve its exact receipt and financial fences.'} }
        finally { Pop-Location }
    }
    'owner-harden' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Push-Location $appDirectory
        try { & node.exe 'test/harden-owner-reconciliation.mjs' '--harden-isolated-owner-reconciliation'; if($LASTEXITCODE -ne 0){throw 'Owner reconciliation migration stopped; preserve financial fences.'} }
        finally { Pop-Location }
    }
    'owner-inspect' {
        Set-DatabaseEnvironment 'twillby_owner_authority_test' 'twillby_owner_authority' (Unprotect-ForCurrentUser $config.ownerAuthorityDbPassword)
        Push-Location $appDirectory
        try { & node.exe 'test/inspect-owner-authority.mjs'; if($LASTEXITCODE -ne 0){throw 'Read-only owner ledger inspection failed.'} }
        finally { Pop-Location }
    }
    'owner-qualify' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/qualify-personal-commerce-devnet.mjs' '--qualify-isolated-owner-commerce'; if($LASTEXITCODE -ne 0){throw 'Personal commerce qualification paused; inspect original requests before retrying.'} }
        finally { Pop-Location }
    }
    'owner-prepare' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        $env:TWILLBY_NEW_OWNER_DB_PASSWORD=[IO.File]::ReadAllText((Economy-SecretFile 'ownerAuthorityDbPassword')).Trim()
        Economy-SecretFile 'ownerAuthorityMaster' | Out-Null
        Economy-SecretFile 'ownerReceiptSeed' | Out-Null
        Push-Location $appDirectory
        try { & node.exe 'test/prepare-owner-authority.mjs' '--prepare-isolated-owner-authority'; if($LASTEXITCODE -ne 0){throw 'Owner authority preparation stopped; inspect its exclusive receipt.'} }
        finally { Remove-Item Env:TWILLBY_NEW_OWNER_DB_PASSWORD -ErrorAction SilentlyContinue; Pop-Location }
    }
    'start-owner-authority' {
        $prepared=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-004-owner-prepare-r1.json') | ConvertFrom-Json
        if($prepared.state -ne 'prepared'){throw 'Completed owner preparation required.'}
        Set-DatabaseEnvironment 'twillby_owner_authority_test' 'twillby_owner_authority' (Unprotect-ForCurrentUser $config.ownerAuthorityDbPassword)
        $env:TWILLBY_OWNER_NETWORK='explicit-devnet-only';$env:TWILLBY_OWNER_PORT='18419';$env:TWILLBY_OWNER_NATIVE_RPC='http://127.0.0.1:18418'
        $env:TWILLBY_OWNER_NODE_KEY=$prepared.identity.publicKey;$env:TWILLBY_OWNER_PHYSICAL_ID=$prepared.physicalId;$env:TWILLBY_OWNER_ORIGIN='http://127.0.0.1:18884'
        $env:TWILLBY_OWNER_MASTER_FILE=Economy-SecretFile 'ownerAuthorityMaster';$env:TWILLBY_OWNER_RECEIPT_SEED_FILE=Economy-SecretFile 'ownerReceiptSeed'
        $scopeRoot='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo004-authority\secrets\'
        $env:TWILLBY_OWNER_OBSERVER_FILE=$scopeRoot+'observer.biscuit';$env:TWILLBY_OWNER_PAYER_FILE=$scopeRoot+'payer.biscuit';$env:TWILLBY_OWNER_INVOICE_FILE=$scopeRoot+'invoice-manager.biscuit'
        $env:TWILLBY_AUTHORITY_DATABASE='twillby_treasury_authority_test';$env:TWILLBY_AUTHORITY_READER='twillby_authority_reader';$env:TWILLBY_AUTHORITY_PASSWORD_FILE=Economy-SecretFile 'authorityReaderPassword'
        Start-LocalService 'owner-authority' 'build/owner-wallet-server.js' 18419
    }
    'start-earned-owner' {
        $prepared=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-005B-earned-owner-prepare-r1.json') | ConvertFrom-Json
        if($prepared.state -ne 'admitted'){throw 'Completed owner preparation required.'}
        Set-DatabaseEnvironment 'twillby_earned_owner_test' 'twillby_earned_owner' (Unprotect-ForCurrentUser $config.earnedOwnerDbPassword)
        $env:TWILLBY_OWNER_NETWORK='explicit-devnet-only';$env:TWILLBY_OWNER_PORT='18421';$env:TWILLBY_OWNER_NATIVE_RPC='http://127.0.0.1:18420'
        $env:TWILLBY_OWNER_NODE_KEY=$prepared.publicKey;$env:TWILLBY_OWNER_PHYSICAL_ID=$prepared.physicalId;$env:TWILLBY_OWNER_ORIGIN='http://127.0.0.1:18884'
        $env:TWILLBY_OWNER_MASTER_FILE=Economy-SecretFile 'earnedOwnerMaster';$env:TWILLBY_OWNER_RECEIPT_SEED_FILE=Economy-SecretFile 'earnedOwnerReceiptSeed'
        $scopeRoot='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo004-authority\secrets\'
        $env:TWILLBY_OWNER_OBSERVER_FILE=$scopeRoot+'observer.biscuit';$env:TWILLBY_OWNER_PAYER_FILE=$scopeRoot+'payer.biscuit';$env:TWILLBY_OWNER_INVOICE_FILE=$scopeRoot+'invoice-manager.biscuit'
        $env:TWILLBY_AUTHORITY_DATABASE='twillby_treasury_authority_test';$env:TWILLBY_AUTHORITY_READER='twillby_authority_reader';$env:TWILLBY_AUTHORITY_PASSWORD_FILE=Economy-SecretFile 'authorityReaderPassword'
        Start-LocalService 'earned-owner' 'build/owner-wallet-server.js' 18421
    }
    'commerce-prepare' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        $passwordFile=Economy-SecretFile 'commercialProviderDbPassword'
        $env:TWILLBY_NEW_COMMERCE_PROVIDER_PASSWORD=[IO.File]::ReadAllText($passwordFile).Trim()
        $env:TWILLBY_COMMERCE_PREPARE_RECEIPT=Join-Path $repo '.runtime/transactions/TW-WO-004-commerce-prepare-r1.json'
        $providerKey=Economy-SecretFile 'commercialProviderKey'
        Economy-SecretFile 'reviewPreimageVaultKey' | Out-Null
        Economy-SecretFile 'livekitApiSecret' | Out-Null
        $providers=@(@{endpoint='http://127.0.0.1:18888';destination='02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6';credentialFile=$providerKey})
        [IO.File]::WriteAllText((Join-Path $runtimeDirectory 'commercial-providers.json'),(ConvertTo-Json -InputObject $providers),[Text.UTF8Encoding]::new($false))
        Push-Location $appDirectory
        try { & node.exe 'test/prepare-commerce.mjs' '--prepare-isolated-devnet-commerce'; if($LASTEXITCODE -ne 0){throw 'Commerce preparation stopped; preserve financial fence.'} }
        finally { Remove-Item Env:TWILLBY_NEW_COMMERCE_PROVIDER_PASSWORD -ErrorAction SilentlyContinue; Pop-Location }
    }
    'commerce-qualify' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Push-Location $appDirectory
        try { & node.exe 'test/qualify-commerce-devnet.mjs' '--qualify-isolated-devnet-commerce'; if($LASTEXITCODE -ne 0){throw 'Commerce qualification paused; inspect and reconcile its retained original requests.'} }
        finally { Pop-Location }
    }
    'commerce-harden' {
        Set-DatabaseEnvironment 'postgres' 'twillby_test_admin' (Unprotect-ForCurrentUser $config.databaseAdmin)
        Push-Location $appDirectory
        try { & node.exe 'test/harden-commerce-terms.mjs' '--harden-isolated-devnet-commerce'; if($LASTEXITCODE -ne 0){throw 'Terms hardening stopped; preserve authority fence.'} }
        finally { Pop-Location }
    }
    'start-livekit' {
        Assert-FreePort 7880; Assert-FreePort 7881
        $secretFile=Economy-SecretFile 'livekitApiSecret'
        $media=@{port=7880;bind_addresses=@('127.0.0.1');rtc=@{tcp_port=7881;node_ip='127.0.0.1';use_external_ip=$false;port_range_start=50000;port_range_end=50020};room=@{auto_create=$false};keys=@{twillby_sessions_local=[IO.File]::ReadAllText($secretFile).Trim()};webhook=@{api_key='twillby_sessions_local';urls=@('http://127.0.0.1:18888/webhooks/livekit')};logging=@{level='warn'}}
        $mediaPath=Join-Path $runtimeDirectory 'livekit.private.json'
        [IO.File]::WriteAllText($mediaPath,($media|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
        $binary=Join-Path $repo '.runtime/tools/livekit-1.13.11/livekit-server.exe'
        if(-not(Test-Path -LiteralPath $binary)){throw 'Install pinned LiveKit server first.'}
        $process=Start-Process -FilePath $binary -ArgumentList @('--config',('"'+$mediaPath+'"'),'--bind','127.0.0.1','--node-ip','127.0.0.1') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDirectory 'livekit-private.out.log') -RedirectStandardError (Join-Path $logDirectory 'livekit-private.err.log')
        Write-Output "Private LiveKit server launched, PID $($process.Id)."
    }
    'start-commercial-provider' {
        $prepared=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-004-commerce-prepare-r1.json') | ConvertFrom-Json
        if($prepared.state -ne 'prepared'){throw 'Completed additive commerce preparation required.'}
        Set-DatabaseEnvironment 'twillby_commerce_provider_test' 'twillby_commerce_provider' (Unprotect-ForCurrentUser $config.commercialProviderDbPassword)
        $env:TWILLBY_COMMERCIAL_NETWORK='explicit-devnet-only';$env:TWILLBY_COMMERCE_PROVIDER_PORT='18888'
        $env:TWILLBY_COMMERCE_PROVIDER_KEY_FILE=Economy-SecretFile 'commercialProviderKey'
        $env:TWILLBY_REVIEW_VAULT_KEY_FILE=Economy-SecretFile 'reviewPreimageVaultKey'
        $env:TWILLBY_COMMERCE_PROVIDER_RPC='http://127.0.0.1:18315'
        $scopeRoot='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo004-authority\secrets\'
        $env:TWILLBY_COMMERCE_PROVIDER_OBSERVER_FILE=$scopeRoot+'observer.biscuit';$env:TWILLBY_COMMERCE_PROVIDER_INVOICE_FILE=$scopeRoot+'invoice-manager.biscuit'
        $env:LIVEKIT_URL='ws://127.0.0.1:7880';$env:LIVEKIT_API_KEY='twillby_sessions_local';$env:LIVEKIT_API_SECRET_FILE=Economy-SecretFile 'livekitApiSecret'
        Start-LocalService 'commercial-provider' 'build/commercial-provider-server.js' 18888
    }
    'start-generalized-provider-b' {
        $prepared=Get-Content -Raw -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-004-commerce-prepare-r1.json') | ConvertFrom-Json
        if($prepared.state -ne 'prepared'){throw 'Completed additive commerce preparation required.'}
        Set-DatabaseEnvironment 'twillby_generalized_provider_b_test' 'twillby_commerce_provider' (Unprotect-ForCurrentUser $config.commercialProviderDbPassword)
        $env:TWILLBY_COMMERCIAL_NETWORK='explicit-devnet-only';$env:TWILLBY_COMMERCE_PROVIDER_PORT='18889'
        $env:TWILLBY_COMMERCE_PROVIDER_KEY_FILE=Economy-SecretFile 'generalizedProviderBKey'
        $env:TWILLBY_REVIEW_VAULT_KEY_FILE=Economy-SecretFile 'generalizedProviderBVault'
        $env:TWILLBY_COMMERCE_PROVIDER_RPC='http://127.0.0.1:18415'
        $scopeRoot='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo004-authority\secrets\'
        $env:TWILLBY_COMMERCE_PROVIDER_OBSERVER_FILE=$scopeRoot+'observer.biscuit';$env:TWILLBY_COMMERCE_PROVIDER_INVOICE_FILE=$scopeRoot+'invoice-manager.biscuit'
        $env:LIVEKIT_URL='ws://127.0.0.1:7880';$env:LIVEKIT_API_KEY='twillby_sessions_local';$env:LIVEKIT_API_SECRET_FILE=Economy-SecretFile 'livekitApiSecret'
        Start-LocalService 'generalized-provider-b' 'build/commercial-provider-server.js' 18889
    }
    'authority-test' {
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:test')
        Push-Location $appDirectory
        $env:TWILLBY_AUTHORITY_OPERATOR_PASSWORD=Unprotect-ForCurrentUser $config.databaseAdmin
        try { & node.exe --test-concurrency=1 --test 'test/physical-treasury.integration.mjs' 'test/legacy-financial-fence.integration.mjs' 'test/treasury-gateway.integration.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Physical treasury authority tests failed.' } }
        finally { Remove-Item Env:TWILLBY_AUTHORITY_OPERATOR_PASSWORD -ErrorAction SilentlyContinue; Pop-Location }
    }
    'reward-test' {
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:test')
        Push-Location $appDirectory
        try { & node.exe --test 'test/reward-payout.integration.mjs'; if ($LASTEXITCODE -ne 0) { throw 'Reward payout integration tests failed.' } }
        finally { Pop-Location }
    }
    'build' { Run-Npm @('run','build') }
    'api-test' {
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Run-Npm @('run','migrate:test')
        Run-ApiIntegration
    }
    'e2e-test' {
        $appPassword = Unprotect-ForCurrentUser $config.databaseApp
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' $appPassword
        Run-Npm @('run','migrate:test')
        Set-DatabaseEnvironment 'twillby_integration_provider_test' 'twillby_app' $appPassword
        Run-Npm @('run','migrate:provider:test')
        Set-DatabaseEnvironment 'twillby_integration_test' 'twillby_app' $appPassword
        $env:PROVIDER_PGDATABASE = 'twillby_integration_provider_test'
        foreach ($port in @(18780,18781,18782)) { Assert-FreePort $port }
        Run-Npm @('run','test:e2e')
    }
    'start-economy-provider-a' {
        Set-DatabaseEnvironment 'twillby_economy_provider_a_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        $env:PROVIDER_NETWORK='explicit-devnet-only'; $env:PROVIDER_PORT='18886'; $env:PROVIDER_FIBER_RPC='http://127.0.0.1:18315'
        $env:PROVIDER_FIBER_TOKEN_FILE=Write-SecretFile 'provider-fiber-token.txt' (Unprotect-ForCurrentUser $config.providerRpcToken)
        if(Test-Path -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-004-authority-prepare-r2.json')){ $env:PROVIDER_FIBER_TOKEN_FILE='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo004-authority\secrets\invoice-manager.biscuit' }
        $env:PROVIDER_API_KEY_FILE=Economy-SecretFile 'economyProviderAKey'; $env:PROVIDER_RESOURCE='debugging'
        Start-LocalService 'economy-provider-a' 'build/provider.js' 18886
    }
    'start-economy-provider-b' {
        Set-DatabaseEnvironment 'twillby_economy_provider_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        $env:PROVIDER_NETWORK='explicit-devnet-only'; $env:PROVIDER_PORT='18885'; $env:PROVIDER_FIBER_RPC='http://127.0.0.1:18415'
        $env:PROVIDER_FIBER_TOKEN_FILE=Write-SecretFile 'provider-fiber-token.txt' (Unprotect-ForCurrentUser $config.providerRpcToken)
        $env:PROVIDER_API_KEY_FILE=Economy-SecretFile 'economyProviderBKey'; $env:PROVIDER_RESOURCE='community-lab'
        Start-LocalService 'economy-provider-b' 'build/provider.js' 18885
    }
    'start-economy-app' {
        Set-DatabaseEnvironment 'twillby_economy_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Set-OrganizerPaymentEnvironment
        $preparedPath=Join-Path $repo '.runtime/transactions/TW-WO-004-authority-prepare-r2.json'
        if(Test-Path -LiteralPath $preparedPath){
            $prepared=Get-Content -Raw -LiteralPath $preparedPath | ConvertFrom-Json
            if($prepared.state -ne 'prepared-fenced'){ throw 'Authority preparation is incomplete; preserve the financial fence.' }
            $scopeRoot='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo004-authority\secrets\'
            $env:TWILLBY_TREASURY_GATEWAY_URL='http://127.0.0.1:18887'
            $env:TWILLBY_FIBER_TOKEN_FILE=$scopeRoot+'observer.biscuit'
            $env:TWILLBY_GATEWAY_OBSERVER_TOKEN_FILE=$scopeRoot+'gateway-observer.biscuit'; $env:TWILLBY_GATEWAY_PAYER_TOKEN_FILE=$scopeRoot+'gateway-payer.biscuit'
        }
        $receivers=Join-Path $runtimeDirectory 'reward-receivers.json'
        if(Test-Path -LiteralPath $receivers){$env:TWILLBY_REWARD_RECEIVERS_FILE=$receivers;$env:TWILLBY_MAX_FEE_SHANNONS='1000'}
        $enrollments=Join-Path $runtimeDirectory 'enrolled-treasuries.json'
        if(Test-Path -LiteralPath $enrollments){$env:TWILLBY_ENROLLED_TREASURIES_FILE=$enrollments}
        $env:PORT='18884'; $env:TWILLBY_ORIGIN='http://127.0.0.1:18884'; $env:BETTER_AUTH_URL=$env:TWILLBY_ORIGIN
        $env:TWILLBY_PROVIDER_URL='http://127.0.0.1:18886'; $env:TWILLBY_PROVIDER_KEY_FILE=Economy-SecretFile 'economyProviderAKey'
        # The accepted external account cooperatively closed both routes. Do not
        # advertise a live payout route or reopen it to recreate qualification.
        Remove-Item Env:TWILLBY_ENABLE_MEMBER_REWARD_PAYOUTS,Env:TWILLBY_MEMBER_PAYOUT_CHANNEL,Env:TWILLBY_MEMBER_PAYOUT_PEER_KEY -ErrorAction SilentlyContinue
        $env:TWILLBY_EXTERNAL_MEMBER_CKB_RPC='http://127.0.0.1:8114'; $env:TWILLBY_EXTERNAL_MEMBER_OBSERVER_RPC='http://127.0.0.1:18414'; $env:TWILLBY_EXTERNAL_MEMBER_OBSERVER_TOKEN_FILE=$env:TWILLBY_FIBER_TOKEN_FILE
        $env:TWILLBY_PERSONAL_PROVIDER_URL='http://127.0.0.1:18885'; $env:TWILLBY_PERSONAL_PROVIDER_PUBKEY='021ecc0d2931f381c57229a9004c3654fb0549f203ef62bd1e088b17c45607bc61'
        $env:TWILLBY_PERSONAL_PROVIDER_KEY_FILE=Economy-SecretFile 'economyProviderBKey'
        $commerceReceipt=Join-Path $repo '.runtime/transactions/TW-WO-004-commerce-prepare-r1.json'
        if(Test-Path -LiteralPath $commerceReceipt){
            $commerce=Get-Content -Raw -LiteralPath $commerceReceipt | ConvertFrom-Json
            if($commerce.state -ne 'prepared'){throw 'Commerce preparation is incomplete; preserve the financial fence.'}
            $env:TWILLBY_ENABLE_COMMERCIAL_SERVICES='explicit-devnet-only'
            $env:TWILLBY_COMMERCIAL_PROVIDERS_FILE=Join-Path $runtimeDirectory 'commercial-providers.json'
        }
        $ownerReceipt=Join-Path $repo '.runtime/transactions/TW-WO-004-owner-prepare-r1.json'
        if(Test-Path -LiteralPath $ownerReceipt){
            $owner=Get-Content -Raw -LiteralPath $ownerReceipt | ConvertFrom-Json
            if($owner.state -ne 'prepared'){throw 'Owner authority preparation incomplete.'}
            $env:TWILLBY_OWNER_ENDPOINTS_FILE=Join-Path $runtimeDirectory 'owner-endpoints.json'
            if(Test-Path -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-005B-earned-owner-prepare-r1.json')){[IO.File]::WriteAllText($env:TWILLBY_OWNER_ENDPOINTS_FILE,'["http://127.0.0.1:18419","http://127.0.0.1:18421"]',[Text.UTF8Encoding]::new($false))}else{[IO.File]::WriteAllText($env:TWILLBY_OWNER_ENDPOINTS_FILE,'["http://127.0.0.1:18419"]',[Text.UTF8Encoding]::new($false))}
        }
        Start-LocalService 'economy-app' 'build/server.js' 18884
    }
    'start-economy-wallet' {
        Set-DatabaseEnvironment 'twillby_economy_member_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        $env:TWILLBY_EXTERNAL_WALLET_MODE='isolated-devnet-only'; $env:TWILLBY_EXTERNAL_WALLET_ORIGIN='http://127.0.0.1:18884'
        $env:TWILLBY_EXTERNAL_WALLET_TOKEN_FILE=Economy-SecretFile 'economyMemberWalletKey'
        $env:TWILLBY_EXTERNAL_WALLET_PROVIDER_KEY='021ecc0d2931f381c57229a9004c3654fb0549f203ef62bd1e088b17c45607bc61'
        $env:TWILLBY_EXTERNAL_WALLET_PROVIDER_CHANNEL=$env:TWILLBY_ECONOMY_PROVIDER_CHANNEL
        $env:TWILLBY_EXTERNAL_WALLET_TREASURY_CHANNEL='0x6e3e27f425b0675dc6f2a77073a89b9e199edb5d3196aa2cabd758ffc92aa198'
        if(-not $env:TWILLBY_EXTERNAL_WALLET_PROVIDER_CHANNEL){ throw 'Inspect the ready member/provider channel and set TWILLBY_ECONOMY_PROVIDER_CHANNEL first.' }
        Start-LocalService 'economy-wallet' 'build/external-wallet-gateway.js' 18416
    }
    'start-provider' {
        Set-DatabaseEnvironment 'twillby_provider_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        $env:PROVIDER_NETWORK = 'explicit-devnet-only'
        $env:PROVIDER_PORT = '18883'
        $env:PROVIDER_FIBER_RPC = 'http://127.0.0.1:18315'
        $env:PROVIDER_FIBER_TOKEN_FILE = Write-SecretFile 'provider-fiber-token.txt' (Unprotect-ForCurrentUser $config.providerRpcToken)
        if(Test-Path -LiteralPath (Join-Path $repo '.runtime/transactions/TW-WO-004-authority-prepare-r2.json')){ $env:PROVIDER_FIBER_TOKEN_FILE='\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo004-authority\secrets\invoice-manager.biscuit' }
        $env:PROVIDER_API_KEY_FILE = Write-SecretFile 'provider-api-key.txt' (Unprotect-ForCurrentUser $config.providerApiKey)
        Start-LocalService 'provider' 'build/provider.js' 18883
    }
    'start-app' {
        Set-DatabaseEnvironment 'twillby_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        Set-OrganizerPaymentEnvironment
        Start-LocalService 'app' 'build/server.js' 18882
        $check = Invoke-RestMethod -Uri "$origin/api/qualification/test-database" -TimeoutSec 5
        if (-not $check.eligible) { throw 'Application did not verify its named disposable test database.' }
        Write-Host "Application database fingerprint: $($check.databaseFingerprint)"
    }
    'qualify' {
        Set-DatabaseEnvironment 'twillby_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        $appCheck = Invoke-RestMethod -Uri "$origin/api/qualification/test-database" -TimeoutSec 5
        if (-not $appCheck.eligible) { throw 'The isolated application is not serving its disposable database.' }
        $env:TWILLBY_TEST_ORIGIN = $origin
        $env:TWILLBY_TEST_PROVIDER_URL = $providerUrl
        $env:TWILLBY_TREASURY_OWNER_EMAIL = $config.organizerEmail
        $runId = 'db20261206-r4'
        $env:TWILLBY_QUALIFICATION_ID = $runId
        $env:TWILLBY_TEST_REUSE_CREDENTIAL_FILE = Join-Path $runtimeDirectory 'qualification-db20261206-r2.credentials.json'
        $env:TWILLBY_TEST_CREDENTIAL_FILE = Join-Path $runtimeDirectory "qualification-$runId.credentials.json"
        $receipt = Join-Path $repo ".runtime\transactions\TW-WO-003-sponsored-devnet-$runId.json"
        if (Test-Path $env:TWILLBY_TEST_CREDENTIAL_FILE) { throw 'Qualification credential receipt already exists; preserving it.' }
        if (Test-Path $receipt) { throw 'Qualification payment receipt already exists; preserving it.' }
        New-Item -ItemType Directory -Path (Split-Path $receipt) -Force | Out-Null
        Run-Npm @('run','qualify:sponsored:devnet','--','--execute-isolated-devnet-sponsored-payment')
    }
}
