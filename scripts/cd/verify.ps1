param(
    [int]$LocalPort = 18081,
    [int]$AnalyticsTimeout = 90
)

$ErrorActionPreference = "Stop"

if (-not $env:CD_KUBECONFIG) {
    throw "CD Kubernetes credential is missing"
}

if (-not $env:SMOKE_USERNAME -or -not $env:SMOKE_PASSWORD) {
    throw "Application smoke-test credentials are missing"
}

$baseUrl = "http://127.0.0.1:$LocalPort"
$proxyUrl = "$baseUrl/api-proxy"
$apiUrl = "$proxyUrl/api/v1"

$process = $null
$client = $null
$handler = $null

$headers = @{}
$urlId = $null
$refreshToken = $null

$passed = 0
$cleanupFailed = $false

$runId = [Guid]::NewGuid().ToString("N")

$stdout = Join-Path $env:TEMP "linkforge-pf-$runId.out"
$stderr = Join-Path $env:TEMP "linkforge-pf-$runId.err"

function Assert-Check {
    param(
        [bool]$Condition,
        [string]$Message
    )

    if (-not $Condition) {
        throw "Smoke test failed: $Message"
    }

    $script:passed++

    Write-Host "[PASS] $Message"
}

try {

    Write-Host "=== START PORT FORWARD ==="

    $kubectl = (Get-Command kubectl).Source

    $arguments = "--kubeconfig=`"$env:CD_KUBECONFIG`" -n linkforge port-forward --address 127.0.0.1 service/frontend ${LocalPort}:80"

    $process = Start-Process `
        -FilePath $kubectl `
        -ArgumentList $arguments `
        -RedirectStandardOutput $stdout `
        -RedirectStandardError $stderr `
        -PassThru `
        -WindowStyle Hidden

    $ready = $false

    for ($i = 0; $i -lt 30; $i++) {

        Start-Sleep -Seconds 1

        $process.Refresh()

        if ($process.HasExited) {
            throw "Port forwarding process exited"
        }

        if (
            Select-String `
                -Path $stdout `
                -Pattern "Forwarding from 127.0.0.1:$LocalPort" `
                -Quiet
        ) {
            $ready = $true
            break
        }
    }

    Assert-Check $ready "Restricted port forwarding"

    Write-Host "`n=== FRONTEND VERIFICATION ==="

    $frontend = Invoke-WebRequest `
        -Uri "$baseUrl/nginx-health" `
        -UseBasicParsing `
        -TimeoutSec 15

    Assert-Check `
        ($frontend.StatusCode -eq 200 -and
         $frontend.Content.Trim() -eq "healthy") `
        "Frontend health"

    $page = Invoke-WebRequest `
        -Uri "$baseUrl/" `
        -UseBasicParsing `
        -TimeoutSec 15

    Assert-Check `
        ($page.StatusCode -eq 200 -and
         $page.Content -match "<html") `
        "Frontend application"

    Write-Host "`n=== BACKEND HEALTH ==="

    $health = Invoke-RestMethod `
        -Uri "$apiUrl/health" `
        -TimeoutSec 15

    Assert-Check ($health.api -eq "ok") `
        "Backend API health"

    Assert-Check ($health.database -eq "ok") `
        "PostgreSQL connectivity"

    Assert-Check ($health.redis -eq "ok") `
        "Redis connectivity"

    Write-Host "`n=== AUTHENTICATION ==="

    $loginBody = @{
        email = $env:SMOKE_USERNAME
        password = $env:SMOKE_PASSWORD
    } | ConvertTo-Json -Compress

    try {

        $login = Invoke-RestMethod `
            -Uri "$apiUrl/auth/login" `
            -Method Post `
            -ContentType "application/json" `
            -Body $loginBody `
            -TimeoutSec 15

    }
    catch {
        throw "Smoke-test account login failed"
    }
    finally {
        Remove-Variable loginBody -ErrorAction SilentlyContinue
    }

    Assert-Check `
        (-not [string]::IsNullOrWhiteSpace($login.access_token)) `
        "Application login"

    $refreshToken = $login.refresh_token

    $headers = @{
        Authorization = "Bearer $($login.access_token)"
    }

    $user = Invoke-RestMethod `
        -Uri "$apiUrl/auth/me" `
        -Headers $headers `
        -TimeoutSec 15

    Assert-Check `
        ($user.email -eq $env:SMOKE_USERNAME) `
        "Authenticated user identity"

    Write-Host "`n=== URL CREATION ==="

    $destination = "https://example.com/linkforge-cd/$runId"

    $urlBody = @{
        original_url = $destination
        title = "CD smoke test $runId"
        is_public = $true
        expires_at = [DateTimeOffset]::UtcNow.AddHours(1).ToString("o")
    } | ConvertTo-Json -Compress

    $created = Invoke-RestMethod `
        -Uri "$apiUrl/urls" `
        -Method Post `
        -Headers $headers `
        -ContentType "application/json" `
        -Body $urlBody `
        -TimeoutSec 15

    $urlId = $created.id
    $shortCode = $created.short_code

    Assert-Check `
        (-not [string]::IsNullOrWhiteSpace($urlId) -and
         -not [string]::IsNullOrWhiteSpace($shortCode)) `
        "Short URL creation"

    Assert-Check `
        ($created.original_url -eq $destination -and
         $created.click_count -eq 0) `
        "Created URL data"

    $retrieved = Invoke-RestMethod `
        -Uri "$apiUrl/urls/$urlId" `
        -Headers $headers `
        -TimeoutSec 15

    Assert-Check `
        ($retrieved.id -eq $urlId -and
         $retrieved.short_code -eq $shortCode) `
        "URL retrieval"

    Write-Host "`n=== REDIRECT VERIFICATION ==="

    Add-Type -AssemblyName System.Net.Http

    $handler = New-Object System.Net.Http.HttpClientHandler

    $handler.AllowAutoRedirect = $false
    $handler.UseProxy = $false

    $client = New-Object System.Net.Http.HttpClient($handler)

    $client.Timeout = [TimeSpan]::FromSeconds(15)

    $redirectUrl = "$proxyUrl/$shortCode"

    for ($i = 1; $i -le 2; $i++) {

        $response = $client.GetAsync($redirectUrl).
            GetAwaiter().GetResult()

        try {

            $status = [int]$response.StatusCode

            $location = [string]$response.Headers.Location

            Assert-Check `
                ($status -in @(301, 302, 307, 308)) `
                "Redirect $i HTTP status"

            Assert-Check `
                ($location -eq $destination) `
                "Redirect $i destination"

        }
        finally {
            $response.Dispose()
        }
    }

    Write-Host "`n=== ASYNCHRONOUS ANALYTICS ==="

    $deadline = [DateTime]::UtcNow.AddSeconds(
        $AnalyticsTimeout
    )

    $processed = $false

    while ([DateTime]::UtcNow -lt $deadline) {

        $current = Invoke-RestMethod `
            -Uri "$apiUrl/urls/$urlId" `
            -Headers $headers `
            -TimeoutSec 15

        if ($null -eq $current.click_count) {
            throw "URL click count is missing"
        }

        $clickCount = [int]$current.click_count

        Write-Host "Recorded clicks: $clickCount / 2"

        if ($clickCount -gt 2) {
            throw "Unexpected duplicate click count"
        }

        if ($clickCount -eq 2) {
            $processed = $true
            break
        }

        Start-Sleep -Seconds 2
    }

    Assert-Check $processed `
        "Analytics worker processed both clicks"

    $summary = Invoke-RestMethod `
        -Uri "$apiUrl/analytics/$shortCode/summary" `
        -Headers $headers `
        -TimeoutSec 15

    Assert-Check `
        ($summary.short_code -eq $shortCode) `
        "Analytics summary identity"

    Assert-Check `
        ($summary.total_clicks -eq 2) `
        "Analytics total click count"

    $dailyClicks = 0

    foreach ($day in $summary.daily_stats) {
        $dailyClicks += [int]$day.clicks
    }

    Assert-Check `
        ($dailyClicks -eq 2) `
        "Persisted daily analytics events"

    Write-Host "`n=== DELETE TEST URL ==="

    $deleted = Invoke-WebRequest `
        -Uri "$apiUrl/urls/$urlId" `
        -Method Delete `
        -Headers $headers `
        -UseBasicParsing `
        -TimeoutSec 15

    Assert-Check `
        ($deleted.StatusCode -eq 204) `
        "Test URL deletion"

    $urlId = $null

    $response = $client.GetAsync($redirectUrl).
        GetAwaiter().GetResult()

    try {

        Assert-Check `
            ([int]$response.StatusCode -in @(404, 410)) `
            "Deleted URL is no longer accessible"

    }
    finally {
        $response.Dispose()
    }

    Write-Host "`n=== LOGOUT ==="

    if (-not $refreshToken) {
        throw "Refresh token missing"
    }

    $logoutBody = @{
        refresh_token = $refreshToken
    } | ConvertTo-Json -Compress

    $logout = Invoke-WebRequest `
        -Uri "$apiUrl/auth/logout" `
        -Method Post `
        -ContentType "application/json" `
        -Body $logoutBody `
        -UseBasicParsing `
        -TimeoutSec 15

    Assert-Check `
        ($logout.StatusCode -eq 204) `
        "Application logout"

    $refreshToken = $null

}
finally {

    Write-Host "`n=== SMOKE TEST CLEANUP ==="

    if ($urlId -and $headers.Authorization) {

        try {

            Invoke-RestMethod `
                -Uri "$apiUrl/urls/$urlId" `
                -Method Delete `
                -Headers $headers `
                -TimeoutSec 10 | Out-Null

            Write-Host "[PASS] Temporary URL cleanup"

        }
        catch {
            $cleanupFailed = $true
            Write-Warning "Temporary URL cleanup failed"
        }
    }

    if ($refreshToken) {

        try {

            $body = @{
                refresh_token = $refreshToken
            } | ConvertTo-Json -Compress

            Invoke-RestMethod `
                -Uri "$apiUrl/auth/logout" `
                -Method Post `
                -ContentType "application/json" `
                -Body $body `
                -TimeoutSec 10 | Out-Null

        }
        catch {
            $cleanupFailed = $true
            Write-Warning "Session cleanup failed"
        }
    }

    if ($client) {
        $client.Dispose()
    }
    elseif ($handler) {
        $handler.Dispose()
    }

    if ($process) {

        $process.Refresh()

        if (-not $process.HasExited) {

            Stop-Process -Id $process.Id -Force

            $process.WaitForExit()
        }

        Write-Host "[PASS] Port forwarding stopped"
    }

    if (Test-Path $stderr) {

        Get-Content $stderr -ErrorAction SilentlyContinue
    }

    Remove-Item $stdout, $stderr `
        -Force -ErrorAction SilentlyContinue

    Remove-Variable `
        login, headers, refreshToken, logoutBody, body `
        -ErrorAction SilentlyContinue
}

if ($cleanupFailed) {
    throw "Smoke-test cleanup incomplete"
}

Write-Host "`n=== SMOKE TEST SUMMARY ==="
Write-Host "Passed checks: $passed"
Write-Host "POST-DEPLOYMENT SMOKE TEST PASSED"