param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('bootstrap','integration-bootstrap','migrate','inspect-qualification','api-test','reward-test','e2e-test','test','build','start-provider','start-app','qualify')]
    [string] $Action
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$appDirectory = Join-Path $repo 'apps\twillby'
$runtimeDirectory = Join-Path $repo '.runtime\local\twillby-test-20261206'
$configPath = Join-Path $runtimeDirectory 'secrets.dpapi.json'
$logDirectory = Join-Path $repo '.runtime\logs'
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
    'start-provider' {
        Set-DatabaseEnvironment 'twillby_provider_test' 'twillby_app' (Unprotect-ForCurrentUser $config.databaseApp)
        $env:PROVIDER_NETWORK = 'explicit-devnet-only'
        $env:PROVIDER_PORT = '18883'
        $env:PROVIDER_FIBER_RPC = 'http://127.0.0.1:18315'
        $env:PROVIDER_FIBER_TOKEN_FILE = Write-SecretFile 'provider-fiber-token.txt' (Unprotect-ForCurrentUser $config.providerRpcToken)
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
