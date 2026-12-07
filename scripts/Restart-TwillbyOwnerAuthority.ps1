# Deliberately interrupt only the new owner HTTP authority during a funded hold.
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$receipt=Join-Path $repo '.runtime/transactions/TW-WO-004-owner-restart-r1.json'
$stream=[IO.File]::Open($receipt,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
$stream.Dispose()
$listener=Get-NetTCPConnection -State Listen -LocalPort 18419
$candidate=Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
$entry=Join-Path $repo 'apps\twillby\build\owner-wallet-server.js'
if($candidate.Name -ne 'node.exe' -or $candidate.CommandLine -notlike "*$entry*"){throw 'Unexpected owner listener; preserved.'}
$record=@{network='isolated-devnet';stage='interruption-claimed';beforePid=$candidate.ProcessId;nativeNodesRestarted=$false;at=[DateTime]::UtcNow.ToString('o')}
[IO.File]::WriteAllText($receipt,($record|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
Stop-Process -Id $candidate.ProcessId
& (Join-Path $PSScriptRoot 'Invoke-TwillbyTest.ps1') -Action start-owner-authority
$record.afterPid=(Get-NetTCPConnection -State Listen -LocalPort 18419).OwningProcess
$record.stage='owner-authority-restarted'
[IO.File]::WriteAllText($receipt,($record|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
Write-Output ($record|ConvertTo-Json -Compress)
