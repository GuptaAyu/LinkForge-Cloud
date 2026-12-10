$ErrorActionPreference = "Stop"

if (-not $env:CD_KUBECONFIG) {
    throw "CD Kubernetes credential is missing"
}

$snapshotPath = Join-Path $PWD "deployment-snapshot.json"

if (-not (Test-Path $snapshotPath)) {
    throw "Deployment snapshot missing"
}

$snapshot = @(
    Get-Content $snapshotPath -Raw | ConvertFrom-Json
)

$expected = @{
    "linkforge-backend" = "backend"
    "linkforge-analytics-worker" = "analytics-worker"
    "linkforge-frontend" = "frontend"
}

if ($snapshot.Count -ne 3) {
    throw "Invalid deployment snapshot"
}

$seen = @{}

foreach ($item in $snapshot) {

    if (
        -not $expected.ContainsKey($item.deployment) -or
        $expected[$item.deployment] -ne $item.container -or
        $seen.ContainsKey($item.deployment) -or
        -not $item.image
    ) {
        throw "Invalid rollback target"
    }

    $seen[$item.deployment] = $true
}

Write-Host "=== AUTOMATIC ROLLBACK ==="

$failed = @()

foreach ($item in $snapshot) {

    Write-Host "Restoring $($item.deployment)"
    Write-Host "Previous image: $($item.image)"

    kubectl --kubeconfig=$env:CD_KUBECONFIG `
        -n linkforge set image `
        "deployment/$($item.deployment)" `
        "$($item.container)=$($item.image)"

    if ($LASTEXITCODE -ne 0) {
        $failed += $item.deployment
    }
}

foreach ($item in $snapshot) {

    kubectl --kubeconfig=$env:CD_KUBECONFIG `
        -n linkforge rollout status `
        "deployment/$($item.deployment)" `
        --timeout=300s

    if ($LASTEXITCODE -ne 0) {
        $failed += $item.deployment
        continue
    }

    $raw = kubectl --kubeconfig=$env:CD_KUBECONFIG `
        -n linkforge get deployment `
        $item.deployment -o json

    if ($LASTEXITCODE -ne 0) {
        $failed += $item.deployment
        continue
    }

    $deployment = ($raw -join "`n") | ConvertFrom-Json

    $container = $deployment.spec.template.spec.containers |
        Where-Object { $_.name -eq $item.container }

    if ($container.image -cne $item.image) {
        $failed += $item.deployment
        continue
    }

    Write-Host "[PASS] Restored $($item.deployment)"
}

if ($failed.Count -gt 0) {
    throw "Rollback failed: $($failed -join ', ')"
}

Write-Host "ROLLBACK COMPLETED SUCCESSFULLY"