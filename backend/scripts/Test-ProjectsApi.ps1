param([string]$BaseUrl = 'http://localhost:5096')
$ErrorActionPreference = 'Stop'
$api = "$BaseUrl/api/projects"
$testName = 'Kiểm thử API dự án ' + [guid]::NewGuid().ToString('N').Substring(0, 10)
$payload = @{
    year = 2099; name = $testName
    owner = 'Test'
    targetName = 'Test'; startMonth = 1
    description = @{ type = 'doc'; content = @() }; templateId = $null
}
function Assert-Status([scriptblock]$Action, [int]$Expected) {
    try { & $Action | Out-Null }
    catch {
        if ([int]$_.Exception.Response.StatusCode -eq $Expected) { return }
        throw
    }
    throw "Expected HTTP $Expected"
}
$created = $null
$second = $null
try {
    $created = Invoke-RestMethod $api -Method Post -ContentType 'application/json; charset=utf-8' -Body ($payload | ConvertTo-Json -Depth 10)
    if (!$created.id -or !$created.version) { throw 'Missing server ID/version' }
    $read = Invoke-RestMethod "$api/$($created.id)"
    if ($read.name -ne $testName -or $read.PSObject.Properties.Name -contains 'code') { throw 'Project must use name and have no project code' }
    $second = Invoke-RestMethod $api -Method Post -ContentType 'application/json; charset=utf-8' -Body ($payload | ConvertTo-Json -Depth 10)
    if ($second.id -eq $created.id -or $second.name -ne $created.name) { throw 'Projects with the same name must have different IDs' }
    $payload.version = $created.version
    $payload.owner = 'Updated'
    $saved = Invoke-RestMethod "$api/$($created.id)" -Method Put -ContentType 'application/json; charset=utf-8' -Body ($payload | ConvertTo-Json -Depth 10)
    $staleVersion = $created.version
    $created = $saved
    if ($saved.owner -ne 'Updated' -or $saved.version -eq $staleVersion) { throw 'Update/version failed' }
    Assert-Status { Invoke-RestMethod "$api/$($created.id)" -Method Put -ContentType 'application/json; charset=utf-8' -Body ($payload | ConvertTo-Json -Depth 10) } 409
    Assert-Status { Invoke-RestMethod "$api/$($created.id)" -Method Delete -Headers @{ 'If-Match' = '"' + $staleVersion + '"' } } 409
    $payload.version = $saved.version; $payload.startMonth = 13
    Assert-Status { Invoke-RestMethod "$api/$($created.id)" -Method Put -ContentType 'application/json; charset=utf-8' -Body ($payload | ConvertTo-Json -Depth 10) } 400
    Invoke-RestMethod "$api/$($created.id)" -Method Delete -Headers @{ 'If-Match' = '"' + $created.version + '"' } | Out-Null
    Assert-Status { Invoke-RestMethod "$api/$($created.id)" } 404
    $listed = Invoke-RestMethod "${api}?year=2099"
    if ($listed.id -contains $created.id) { throw 'Deleted project remains in list' }
    $created = $null
    Write-Output 'PASS: create/read/update, duplicate project names with distinct IDs, stale version, validation, soft delete and year filter.'
} finally {
    if ($second) {
        Invoke-RestMethod "$api/$($second.id)" -Method Delete -Headers @{ 'If-Match' = '"' + $second.version + '"' } | Out-Null
    }
    if ($created) {
        Invoke-RestMethod "$api/$($created.id)" -Method Delete -Headers @{ 'If-Match' = '"' + $created.version + '"' } | Out-Null
    }
}
