
param(
    [string]$SnapshotPath = (Join-Path $PWD "deployment-snapshot.json"),

    [string]$MinikubeProfile = "linkforge",

    [switch]$ValidateOnly
)

$ErrorActionPreference = "Stop"

$namespace = "linkforge"

# --------------------------------------------------
# 1. Read and validate deployment snapshot
# --------------------------------------------------

Write-Host "=== VALIDATE DEPLOYMENT SNAPSHOT ==="

if (-not (Test-Path -LiteralPath $SnapshotPath -PathType Leaf)) {
    throw "Deployment snapshot missing: $SnapshotPath"
}

$rawSnapshot = Get-Content -LiteralPath $SnapshotPath -Raw

try {
    $snapshot = ConvertFrom-Json -InputObject $rawSnapshot
}
catch {
    throw "Invalid snapshot JSON: $($_.Exception.Message)"
}

if ($snapshot -isnot [array]) {
    throw "Deployment snapshot must be a JSON array"
}

$expected = @{
    "linkforge-backend"          = "backend"
    "linkforge-analytics-worker" = "analytics-worker"
    "linkforge-frontend"         = "frontend"
}

$expectedRepositories = @{
    "linkforge-backend"          = "linkforge-api"
    "linkforge-analytics-worker" = "linkforge-api"
    "linkforge-frontend"         = "linkforge-frontend"
}

if ($snapshot.Count -ne $expected.Count) {
    throw "Invalid deployment snapshot count: $($snapshot.Count)"
}

$seen = @{}

foreach ($item in $snapshot) {

    if (
        -not $item.deployment -or
        -not $item.container -or
        -not $item.image
    ) {
        throw "Incomplete rollback target"
    }

    if (-not $expected.ContainsKey($item.deployment)) {
        throw "Unexpected deployment: $($item.deployment)"
    }

    if ($expected[$item.deployment] -cne $item.container) {
        throw "Invalid container: $($item.container)"
    }

    if ($seen.ContainsKey($item.deployment)) {
        throw "Duplicate rollback target: $($item.deployment)"
    }

    $repository = $expectedRepositories[$item.deployment]

    $imagePattern = "^" +
        [regex]::Escape($repository) +
        ":[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$"

    if ($item.image -cnotmatch $imagePattern) {
        throw "Invalid rollback image: $($item.image)"
    }

    $seen[$item.deployment] = $true

    Write-Host "[PASS] $($item.deployment)"
    Write-Host "       Container: $($item.container)"
    Write-Host "       Image: $($item.image)"
}

Write-Host "[PASS] Validated $($snapshot.Count) rollback targets"

# --------------------------------------------------
# 2. Verify rollback images exist in Minikube
# --------------------------------------------------

Write-Host "`n=== VERIFY ROLLBACK IMAGE AVAILABILITY ==="

$availableImages = @(minikube -p $MinikubeProfile image ls)

if ($LASTEXITCODE -ne 0) {
    throw "Unable to inspect Minikube images"
}

$requiredImages = @(
    $snapshot |
        ForEach-Object { $_.image } |
        Sort-Object -Unique
)

foreach ($image in $requiredImages) {

    if (
        ($availableImages -notcontains $image) -and
        ($availableImages -notcontains "docker.io/library/$image")
    ) {
        throw "Rollback image unavailable: $image"
    }

    Write-Host "[PASS] Available: $image"
}

# --------------------------------------------------
# 3. Read-only validation mode
# --------------------------------------------------

if ($ValidateOnly) {

    Write-Host "`n=== VALIDATION SUMMARY ==="
    Write-Host "Deployment targets: $($snapshot.Count)"
    Write-Host "Available rollback images: $($requiredImages.Count)"
    Write-Host "Kubernetes modifications: 0"

    Write-Host "`nROLLBACK SNAPSHOT VALIDATION PASSED"

    return
}

# --------------------------------------------------
# 4. Verify Kubernetes credential
# --------------------------------------------------

if (-not $env:CD_KUBECONFIG) {
    throw "CD Kubernetes credential is missing"
}

if (-not (Test-Path -LiteralPath $env:CD_KUBECONFIG)) {
    throw "CD Kubernetes credential file not found"
}

# --------------------------------------------------
# 5. Kubernetes command helper
# --------------------------------------------------

function Invoke-Kube {

    param(
        [Parameter(Mandatory = $true)]
        [string[]]$Arguments
    )

    $result = & kubectl `
        --kubeconfig=$env:CD_KUBECONFIG `
        -n $namespace @Arguments

    $exitCode = $LASTEXITCODE

    if ($exitCode -ne 0) {
        throw "Kubernetes command failed ($exitCode): $($Arguments -join ' ')"
    }

    return $result
}

# --------------------------------------------------
# 6. Verify deployment targets before rollback
# --------------------------------------------------

Write-Host "`n=== VERIFY LIVE DEPLOYMENT TARGETS ==="

foreach ($item in $snapshot) {

    $raw = Invoke-Kube -Arguments @(
        "get",
        "deployment",
        $item.deployment,
        "-o",
        "json"
    )

    $deployment = ConvertFrom-Json -InputObject ($raw -join "`n")

    $containers = @(
        $deployment.spec.template.spec.containers |
            Where-Object { $_.name -ceq $item.container }
    )

    if ($containers.Count -ne 1) {
        throw "Rollback container not found: $($item.deployment)"
    }

    Write-Host "[PASS] Live target: $($item.deployment)"
    Write-Host "       Current: $($containers[0].image)"
    Write-Host "       Restore: $($item.image)"
}

# --------------------------------------------------
# 7. Restore previous deployment images
# --------------------------------------------------

Write-Host "`n=== AUTOMATIC ROLLBACK ==="

$failed = @()

foreach ($item in $snapshot) {

    Write-Host "`nRestoring $($item.deployment)"
    Write-Host "Previous image: $($item.image)"

    try {

        Invoke-Kube -Arguments @(
            "set",
            "image",
            "deployment/$($item.deployment)",
            "$($item.container)=$($item.image)"
        )

        Write-Host "[PASS] Image restored: $($item.deployment)"
    }
    catch {

        $failed += $item.deployment

        Write-Host "[FAIL] $($item.deployment)"
        Write-Host $_.Exception.Message
    }
}

# --------------------------------------------------
# 8. Verify rollouts and restored image references
# --------------------------------------------------

Write-Host "`n=== VERIFY ROLLBACK ROLLOUTS ==="

$verified = 0

foreach ($item in $snapshot) {

    try {

        Invoke-Kube -Arguments @(
            "rollout",
            "status",
            "deployment/$($item.deployment)",
            "--timeout=300s"
        )

        $raw = Invoke-Kube -Arguments @(
            "get",
            "deployment",
            $item.deployment,
            "-o",
            "json"
        )

        $deployment = ConvertFrom-Json -InputObject ($raw -join "`n")

        $containers = @(
            $deployment.spec.template.spec.containers |
                Where-Object { $_.name -ceq $item.container }
        )

        if ($containers.Count -ne 1) {
            throw "Expected container not found"
        }

        if ($containers[0].image -cne $item.image) {
            throw "Restored image does not match snapshot"
        }

        $verified++

        Write-Host "[PASS] Restored $($item.deployment)"
        Write-Host "       Image: $($containers[0].image)"
    }
    catch {

        $failed += $item.deployment

        Write-Host "[FAIL] Rollback verification: $($item.deployment)"
        Write-Host $_.Exception.Message
    }
}

# --------------------------------------------------
# 9. Final rollback summary
# --------------------------------------------------

$failed = @($failed | Sort-Object -Unique)

Write-Host "`n=== ROLLBACK SUMMARY ==="
Write-Host "Expected deployments: $($snapshot.Count)"
Write-Host "Verified deployments: $verified"
Write-Host "Failed deployments: $($failed.Count)"

if ($failed.Count -gt 0) {
    throw "Rollback failed: $($failed -join ', ')"
}

if ($verified -ne $snapshot.Count) {
    throw "Not all rollback targets were verified"
}

Write-Host "`nROLLBACK COMPLETED SUCCESSFULLY"
