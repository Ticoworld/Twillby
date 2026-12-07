# Load the already-reviewed chain-read allowlist; no Fiber/signer restart.
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$entry=Join-Path $repo 'scripts\pudge-rpc-relay.mjs'
$listener=Get-NetTCPConnection -State Listen -LocalPort 18116 | Select-Object -First 1
if($listener.LocalAddress -ne '172.23.32.1'){throw 'Unexpected relay binding; preserved.'}
$candidate=Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
$knownRelative=$candidate.ProcessId -eq 28704 -and $candidate.CommandLine -match '(?:\s|")scripts/pudge-rpc-relay\.mjs(?:\s|"|$)'
if($candidate.Name -ne 'node.exe' -or ($candidate.CommandLine -notlike "*$entry*" -and -not $knownRelative)){throw 'Unexpected relay process; preserved.'}
$receipt=Join-Path $repo '.runtime/transactions/TW-WO-004-pudge-relay-reload-r1.json'
$stream=[IO.File]::Open($receipt,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write);$stream.Dispose()
$record=@{state='reload-claimed';network='pudge-testnet';beforePid=$candidate.ProcessId;binding=$listener.LocalAddress;nativeNodesRestarted=$false;at=[DateTime]::UtcNow.ToString('o')}
[IO.File]::WriteAllText($receipt,($record|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
$env:TWILLBY_RELAY_HOST=$listener.LocalAddress;$env:TWILLBY_RELAY_PORT='18116'
Stop-Process -Id $candidate.ProcessId
$process=Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList $entry -WorkingDirectory $repo -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $repo '.runtime/logs/pudge-relay-reloaded-r1.out.log') -RedirectStandardError (Join-Path $repo '.runtime/logs/pudge-relay-reloaded-r1.err.log')
for($i=0;$i -lt 20;$i++){if(Get-NetTCPConnection -State Listen -LocalPort 18116 -ErrorAction SilentlyContinue){$record.afterPid=$process.Id;$record.state='relay-reloaded';break};Start-Sleep -Milliseconds 300}
[IO.File]::WriteAllText($receipt,($record|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
if($record.state -ne 'relay-reloaded'){throw 'Relay reload incomplete; inspect its retained receipt.'}
Write-Output ($record|ConvertTo-Json -Compress)
