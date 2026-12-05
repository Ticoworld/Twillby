param(
  [string]$DirectUrl = "https://testnet.ckbapp.dev/",
  [string]$RelayUrl = "http://172.23.32.1:18116/"
)

$ErrorActionPreference = "Stop"

function Invoke-CkbRpc {
  param([string]$Url, [string]$Method, [object[]]$Params)
  $body = @{
    jsonrpc = "2.0"
    id = 1
    method = $Method
    params = @($Params)
  } | ConvertTo-Json -Depth 12 -Compress
  try {
    $response = Invoke-RestMethod -Uri $Url -Method Post -ContentType "application/json" -Body $body -TimeoutSec 30
    if ($response.error) {
      return [pscustomobject]@{ Ok = $false; Result = $null; Error = "RPC $($response.error.code)" }
    }
    return [pscustomobject]@{ Ok = $true; Result = $response.result; Error = "" }
  }
  catch {
    $status = $null
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    $reason = if ($status) { "HTTP $status" } else { $_.Exception.GetType().Name }
    return [pscustomobject]@{ Ok = $false; Result = $null; Error = $reason }
  }
}

$tip = Invoke-CkbRpc -Url $DirectUrl -Method "get_tip_header" -Params @()
if (-not $tip.Ok -or -not $tip.Result.hash -or -not $tip.Result.number) {
  Write-Output "direct_get_tip_header=FAIL ($($tip.Error))"
  exit 1
}
$hash = [string]$tip.Result.hash
$number = [string]$tip.Result.number
Write-Output "direct_get_tip_header=PASS number=$number hash=$hash"

$directMedian = Invoke-CkbRpc -Url $DirectUrl -Method "get_block_median_time" -Params @($hash)
$relayMedian = Invoke-CkbRpc -Url $RelayUrl -Method "get_block_median_time" -Params @($hash)
$directHeader = Invoke-CkbRpc -Url $DirectUrl -Method "get_header_by_number" -Params @($number)
$relayHeader = Invoke-CkbRpc -Url $RelayUrl -Method "get_header_by_number" -Params @($number)

foreach ($entry in @(
  @{ Name = "direct_get_block_median_time"; Call = $directMedian },
  @{ Name = "relay_get_block_median_time"; Call = $relayMedian },
  @{ Name = "direct_get_header_by_number"; Call = $directHeader },
  @{ Name = "relay_get_header_by_number"; Call = $relayHeader }
)) {
  $state = if ($entry.Call.Ok) { "PASS" } else { "FAIL ($($entry.Call.Error))" }
  Write-Output "$($entry.Name)=$state"
}

$headersMatch = $directHeader.Ok -and $relayHeader.Ok -and
  $directHeader.Result.hash -eq $relayHeader.Result.hash -and
  $directHeader.Result.number -eq $relayHeader.Result.number
$mediansMatch = $directMedian.Ok -and $relayMedian.Ok -and
  $directMedian.Result -eq $relayMedian.Result
$passed = $headersMatch -and $mediansMatch
Write-Output "relay_matches_direct=$passed"
if ($passed) { exit 0 } else { exit 1 }
