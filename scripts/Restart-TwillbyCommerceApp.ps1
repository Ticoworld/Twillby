# Deliberate local application interruption for held-payment recovery qualification.
# Does not stop native Fiber, LiveKit, provider, PostgreSQL or any signer.
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$listener=Get-NetTCPConnection -State Listen -LocalPort 18884
$process=Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
$entry=Join-Path $repo 'apps\twillby\build\server.js'
if($process.Name -ne 'node.exe' -or $process.CommandLine -notlike "*$entry*"){throw 'Unexpected process; refusing interruption.'}
$before=$process.ProcessId
Stop-Process -Id $before
& (Join-Path $PSScriptRoot 'Invoke-TwillbyTest.ps1') -Action start-economy-app
$after=(Get-NetTCPConnection -State Listen -LocalPort 18884).OwningProcess
Write-Output (ConvertTo-Json -Compress @{beforePid=$before;afterPid=$after;interruptedService='product-and-reconciliation-worker';nativeNodesRestarted=$false})
