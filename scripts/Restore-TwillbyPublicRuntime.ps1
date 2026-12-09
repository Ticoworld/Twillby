param([Parameter(Mandatory)][string]$ReleaseRoot, [string]$RelayEntry = "examples/sponsor-relay/server.mjs", [string]$RelayConfig = "relay-inventory.private.json")
$ErrorActionPreference = 'Stop'
$ReleaseRoot = (Resolve-Path -LiteralPath $ReleaseRoot).Path
$runtime = Join-Path $ReleaseRoot '.runtime'
$config = Join-Path $runtime 'local/twillby-test-20261206'
$logs = Join-Path $runtime 'logs'
$launcher = Join-Path $ReleaseRoot 'scripts/Invoke-TwillbyTest.ps1'
$node = (Get-Command node.exe).Source
$script:failed = $false
function Ensure-Service([string]$Name, [int]$Port, [scriptblock]$Start) {
    try {
        $probe = [Net.Sockets.TcpClient]::new()
        try { $probe.Connect('127.0.0.1', $Port); return } catch {} finally { $probe.Dispose() }
        & $Start
        Add-Content (Join-Path $logs 'public-supervisor.log') "$([DateTimeOffset]::UtcNow.ToString('o')) start $Name"
    } catch {
        $script:failed = $true
        Add-Content (Join-Path $logs 'public-supervisor.log') "$([DateTimeOffset]::UtcNow.ToString('o')) failed $Name ($($_.Exception.GetType().Name))"
    }
}
function Start-Background([string]$Name,[string]$Binary,[string[]]$Arguments) {
    Start-Process -FilePath $Binary -ArgumentList $Arguments -WorkingDirectory $ReleaseRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs "$Name.supervised.out.log") -RedirectStandardError (Join-Path $logs "$Name.supervised.err.log")
}
Ensure-Service postgres 55433 {
    $base = '/home/timot/.local/opt/twillby-postgres16-16.15-20261206'
    wsl.exe -d Ubuntu -- env "LD_LIBRARY_PATH=$base/deps/usr/lib/x86_64-linux-gnu" "$base/usr/lib/postgresql/16/bin/pg_ctl" -D '/home/timot/.local/share/twillby/pg-test-20261206/data' -l '/home/timot/.local/share/twillby/pg-test-20261206/restart.log' -w start | Out-Null
    if ($LASTEXITCODE) { throw 'Retained database startup failed' }
}
if (!(Get-NetTCPConnection -State Listen -LocalPort 18116 -ErrorAction SilentlyContinue)) {
    if (!(Get-NetIPAddress -IPAddress '172.23.32.1' -ErrorAction SilentlyContinue)) { throw 'Retained WSL adapter address is unavailable' }
    $env:TWILLBY_RELAY_HOST = '172.23.32.1'
    $env:TWILLBY_RELAY_PORT = '18116'
    Start-Background 'chain' $node @((Join-Path $ReleaseRoot 'scripts/pudge-rpc-relay.mjs'))
}
$nativeScript = (Join-Path $PSScriptRoot 'resume-retained-public-fiber.py')
Get-Content -LiteralPath $nativeScript -Raw | wsl.exe -d Ubuntu -- python3 -
if ($LASTEXITCODE) { throw 'Retained Fiber startup failed' }
$renewalScript = Join-Path $PSScriptRoot 'Renew-RetainedPublicFiber.py'
Get-Content -LiteralPath $renewalScript -Raw | wsl.exe -d Ubuntu -- python3 -
if ($LASTEXITCODE) { throw 'Retained Fiber credential renewal failed' }
# Runtime clients read scoped credentials at startup. Restart only this release's
# clients when an RPC credential is newer than their process.
$fiberCredential = '\\wsl.localhost\Ubuntu\home\timot\twillby-work\tw-wo005b-pudge\secrets\observer.biscuit'
$rotatedAt = (Get-Item -LiteralPath $fiberCredential).LastWriteTimeUtc
$reloadPorts = @(18906,18907,18934,18948,18953,18936)
$listeners = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object LocalPort -in $reloadPorts | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($pidToReload in $listeners) {
    $candidate = Get-Process -Id $pidToReload -ErrorAction SilentlyContinue
    if (!$candidate -or $candidate.StartTime.ToUniversalTime() -ge $rotatedAt) { continue }
    $details = Get-CimInstance Win32_Process -Filter "ProcessId=$pidToReload"
    if ($details.Name -eq 'node.exe' -and $details.CommandLine.Contains($ReleaseRoot)) {
        Stop-Process -Id $pidToReload -ErrorAction Stop
    }
}
Ensure-Service commerce-gateway 18907 { & $launcher -Action start-pudge-gateway }
Ensure-Service reward-gateway 18953 { & $launcher -Action start-pudge-reward-gateway }
Ensure-Service provider 18906 { & $launcher -Action start-pudge-provider }
Ensure-Service application 18934 { & $launcher -Action start-pudge-persistent-app }
Ensure-Service ingress 18935 { & $launcher -Action start-pudge-persistent-ingress }
Ensure-Service wallet 18936 { & (Join-Path $ReleaseRoot 'scripts/Start-TwillbyPersistentWallet.ps1') }
Ensure-Service planner 18948 {
    $env:TWILLBY_EXTERNAL_PLANNER_CONFIG = Join-Path $config 'planner-named.private.json'
    Start-Background 'planner' $node @((Join-Path $ReleaseRoot 'apps/twillby/build/external-planner-server.js'))
}
Ensure-Service relay 18964 {
    Start-Background 'relay' $node @((Join-Path $ReleaseRoot 'examples/sponsor-relay/server.mjs'),(Join-Path $config $RelayConfig))
}
Ensure-Service tunnel 18938 {
    Start-Background 'tunnel' (Join-Path $runtime 'tools/cloudflared-2026.12.0/cloudflared.exe') @('tunnel','--config',(Join-Path $config 'twillby-named-tunnel-release.yml'),'--no-autoupdate','run')
}
if ($script:failed) { exit 1 }
