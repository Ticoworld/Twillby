$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$configDirectory = Join-Path $repo '.runtime\local\twillby-test-20261206'
$configPath = Join-Path $configDirectory 'secrets.dpapi.json'
$wslRoot = '/home/timot/.local/share/twillby/pg-test-20261206'
$data = "$wslRoot/data"
$passFile = "$wslRoot/bootstrap.pgpass"
$port = 55433
$pgRoot = '/home/timot/.local/opt/twillby-postgres16-16.15-20261206'
$libraryPath = "$pgRoot/deps/usr/lib/x86_64-linux-gnu"
$bin = "$pgRoot/usr/lib/postgresql/16/bin"

function Invoke-Wsl([string[]] $LinuxArguments, [string] $StandardInput = $null, [switch] $HideOutput, [switch] $AllowFailure) {
    $wslArguments = @('-d','Ubuntu','--cd','/home/timot','--') + $LinuxArguments
    if ($null -ne $StandardInput) {
        $StandardInput | & wsl.exe @wslArguments | Out-Null
        $captured = @()
    } else {
        $captured = & wsl.exe @wslArguments
    }
    $exitCode = $LASTEXITCODE
    if (-not $HideOutput -and $captured) { $captured | ForEach-Object { Write-Host $_ } }
    if ($exitCode -ne 0 -and -not $AllowFailure) { throw "WSL command failed with exit code $exitCode." }
    return [pscustomobject]@{ ExitCode = $exitCode; Output = ($captured -join "`n") }
}

function New-Secret([int] $Bytes = 32) {
    $buffer = [byte[]]::new($Bytes)
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($buffer) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($buffer).TrimEnd('=').Replace('+','-').Replace('/','_')
}

function Protect-ForCurrentUser([string] $Value) {
    return ConvertFrom-SecureString (ConvertTo-SecureString -String $Value -AsPlainText -Force)
}

function Unprotect-ForCurrentUser([string] $Value) {
    $secure = ConvertTo-SecureString -String $Value
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

function New-ProtectedConfigDirectory {
    New-Item -ItemType Directory -Path $configDirectory | Out-Null
    $acl = Get-Acl -LiteralPath $configDirectory
    $acl.SetAccessRuleProtection($true, $false)
    @($acl.Access) | ForEach-Object { [void]$acl.RemoveAccessRuleAll($_) }
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $rule = [System.Security.AccessControl.FileSystemAccessRule]::new(
        $identity,
        [System.Security.AccessControl.FileSystemRights]::FullControl,
        [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit,
        [System.Security.AccessControl.PropagationFlags]::None,
        [System.Security.AccessControl.AccessControlType]::Allow
    )
    $acl.AddAccessRule($rule)
    Set-Acl -LiteralPath $configDirectory -AclObject $acl
}

if (-not (Test-Path -LiteralPath $configPath)) {
    if (Test-Path -LiteralPath $configDirectory) { throw 'Test configuration directory exists without its DPAPI record; preserving it.' }
    $wslRootState = Invoke-Wsl @('/usr/bin/test','-e',$wslRoot) -HideOutput -AllowFailure
    if ($wslRootState.ExitCode -eq 0) { throw 'The isolated PostgreSQL root already exists without its DPAPI record; preserving it.' }
    if ($wslRootState.ExitCode -ne 1) { throw 'Could not verify the isolated PostgreSQL root.' }

    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $adminPassword = New-Secret 36
    $appPassword = New-Secret 36
    $authSecret = New-Secret 48
    $providerKey = 'twillby-test-' + (New-Secret 36)
    $treasuryRpcToken = New-Secret 36
    $providerRpcToken = New-Secret 36
    $protected = [ordered]@{
        version = 1
        createdFor = $identity
        databaseAdmin = Protect-ForCurrentUser $adminPassword
        databaseApp = Protect-ForCurrentUser $appPassword
        authSecret = Protect-ForCurrentUser $authSecret
        providerApiKey = Protect-ForCurrentUser $providerKey
        treasuryRpcToken = Protect-ForCurrentUser $treasuryRpcToken
        providerRpcToken = Protect-ForCurrentUser $providerRpcToken
        organizerEmail = 'organizer-wo003-20261206@twillby.test.invalid'
    }
    New-ProtectedConfigDirectory
    [System.IO.File]::WriteAllText($configPath, ($protected | ConvertTo-Json), [System.Text.UTF8Encoding]::new($false))
    $config = $protected
} else {
    $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
}

$expectedIdentity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
if ($config.version -ne 1 -or $config.createdFor -ne $expectedIdentity) { throw 'Protected test configuration belongs to another user or version.' }
$folderAcl = Get-Acl -LiteralPath $configDirectory
$rules = @($folderAcl.Access | Where-Object { -not $_.IsInherited })
if (-not $folderAcl.AreAccessRulesProtected -or $rules.Count -ne 1 -or $rules[0].IdentityReference.Value -ne $expectedIdentity -or $rules[0].FileSystemRights -notmatch 'FullControl') {
    throw 'Protected test configuration ACL is not restricted to the current Windows user.'
}
$adminPassword = Unprotect-ForCurrentUser $config.databaseAdmin

foreach ($binary in @("$bin/initdb", "$bin/pg_ctl")) { Invoke-Wsl @('/usr/bin/test','-x',$binary) -HideOutput | Out-Null }

$rootState = Invoke-Wsl @('/usr/bin/test','-e',$wslRoot) -HideOutput -AllowFailure
if ($rootState.ExitCode -eq 1) {
    Invoke-Wsl @('/usr/bin/install','-d','-m','700',$wslRoot) -HideOutput | Out-Null
    Invoke-Wsl @('/usr/bin/install','-m','600','/dev/null',$passFile) -HideOutput | Out-Null
    Invoke-Wsl @('/usr/bin/tee',$passFile) ($adminPassword + "`n") -HideOutput | Out-Null
} elseif ($rootState.ExitCode -ne 0) { throw 'Could not inspect the isolated PostgreSQL root.' }

$dataState = Invoke-Wsl @('/usr/bin/test','-e',$data) -HideOutput -AllowFailure
if ($dataState.ExitCode -eq 0) {
    $existingVersion = Invoke-Wsl @('/usr/bin/test','-s',"$data/PG_VERSION") -HideOutput -AllowFailure
    if ($existingVersion.ExitCode -ne 0) { throw 'The existing PostgreSQL directory is incomplete; preserving it without modification.' }
    $existingStatus = Invoke-Wsl @('/usr/bin/timeout','10s','/usr/bin/env',"LD_LIBRARY_PATH=$libraryPath","$bin/pg_ctl",'-D',$data,'status') -HideOutput -AllowFailure
    if ($existingStatus.ExitCode -eq 0) {
        if (-not (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)) { throw 'The scoped PostgreSQL server is running but its expected port is not visible.' }
        $pwState = Invoke-Wsl @('/usr/bin/test','-e',$passFile) -HideOutput -AllowFailure
        if ($pwState.ExitCode -eq 0) { Invoke-Wsl @('/usr/bin/rm','-f',$passFile) -HideOutput | Out-Null }
        Write-Host 'The isolated PostgreSQL cluster is already running on 127.0.0.1:55433.'
        return
    }
}
if ($dataState.ExitCode -eq 1) {
    $pwState = Invoke-Wsl @('/usr/bin/test','-s',$passFile) -HideOutput -AllowFailure
    if ($pwState.ExitCode -ne 0) { throw 'The protected initdb password file is missing; preserving the cluster directory.' }
    $initdbArguments = @(
        '/usr/bin/timeout','120s','/usr/bin/env',"LD_LIBRARY_PATH=$libraryPath","$bin/initdb",
        "--pgdata=$data",'--username=twillby_test_admin','--auth-host=scram-sha-256',
        '--auth-local=scram-sha-256','--data-checksums','--encoding=UTF8','--locale=C.UTF-8',"--pwfile=$passFile"
    )
    Invoke-Wsl $initdbArguments | Out-Null
} elseif ($dataState.ExitCode -ne 0) { throw 'Could not inspect the isolated PostgreSQL data directory.' }
$versionState = Invoke-Wsl @('/usr/bin/test','-s',"$data/PG_VERSION") -HideOutput -AllowFailure
if ($versionState.ExitCode -ne 0) { throw 'The existing PostgreSQL directory is incomplete; preserving it without modification.' }

$markerState = Invoke-Wsl @('/usr/bin/grep','-Fq','Twillby disposable PostgreSQL test cluster',"$data/postgresql.conf") -HideOutput -AllowFailure
if ($markerState.ExitCode -eq 1) {
$settings = @"

# Twillby disposable PostgreSQL test cluster, isolated on loopback.
listen_addresses = '127.0.0.1'
port = 55433
unix_socket_directories = '/tmp'
password_encryption = 'scram-sha-256'
"@
Invoke-Wsl @('/usr/bin/tee','-a',"$data/postgresql.conf") $settings -HideOutput | Out-Null
} elseif ($markerState.ExitCode -ne 0) { throw 'Could not inspect the existing PostgreSQL configuration.' }

$status = Invoke-Wsl @('/usr/bin/timeout','10s','/usr/bin/env',"LD_LIBRARY_PATH=$libraryPath","$bin/pg_ctl",'-D',$data,'status') -HideOutput -AllowFailure
if ($status.ExitCode -ne 0) {
    $linuxListeners = & wsl.exe -d Ubuntu --cd /home/timot -- /usr/bin/timeout 5s /usr/bin/ss -H -ltn
    if (($linuxListeners -join "`n") -match ':55433\s' -or (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)) { throw 'Port 55433 became occupied; refusing to affect its process.' }
    Invoke-Wsl @('/usr/bin/timeout','90s','/usr/bin/env',"LD_LIBRARY_PATH=$libraryPath","$bin/pg_ctl",'-D',$data,'-l',"$wslRoot/postgres.log",'-w','start')
}
if (-not (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)) { throw 'The isolated cluster did not bind to its configured loopback port.' }
$pwState = Invoke-Wsl @('/usr/bin/test','-e',$passFile) -HideOutput -AllowFailure
if ($pwState.ExitCode -eq 0) { Invoke-Wsl @('/usr/bin/rm','-f',$passFile) -HideOutput | Out-Null }

Write-Host 'Created and started isolated PostgreSQL 16.15 on 127.0.0.1:55433.'
Write-Host "Protected DPAPI configuration: $configPath"
Write-Host 'Existing WSL PostgreSQL on port 55432 was not changed.'
