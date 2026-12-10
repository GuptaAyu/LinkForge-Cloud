param(
    [Parameter(Mandatory = $true)]
    [string]$ReleaseTag
)

$ErrorActionPreference = "Stop"

if (-not $env:CD_KUBECONFIG) {
    throw "CD Kubernetes credential is missing"
}

if ($ReleaseTag -notmatch '^[a-zA-Z0-9_.-]{1,128}$') {
    throw "Invalid release tag"
}

$namespace = "linkforge"

function Invoke-Kube {
    param([string[]]$Arguments)

    $result = & kubectl `
        --kubeconfig=$env:CD_KUBECONFIG `
        -n $namespace @Arguments

    if ($LASTEXITCODE -ne 0) {
        throw "Kubernetes command failed: $Arguments"
    }

    return $result
}

$targets = @(
    @{
        deployment = "linkforge-backend"
        container = "backend"
        image = "linkforge-api:${ReleaseTag}"
    },
    @{
        deployment = "linkforge-analytics-worker"
        container = "analytics-worker"
        image = "linkforge-api:${ReleaseTag}"
    },
    @{
        deployment = "linkforge-frontend"
        container = "frontend"
        image = "linkforge-frontend:${ReleaseTag}"
    }
)

$snapshotPath = Join-Path $PWD "deployment-snapshot.json"

Write-Host "=== CAPTURE PREVIOUS DEPLOYMENT IMAGES ==="

$snapshot = @()

foreach ($target in $targets) {

    $raw = Invoke-Kube -Arguments @(
        "get", "deployment",
        $target.deployment, "-o", "json"
    )

    $deployment = ($raw -join "`n") | ConvertFrom-Json

    $container = @(
        $deployment.spec.template.spec.containers |
            Where-Object { $_.name -eq $target.container }
    )

    if ($container.Count -ne 1) {
        throw "Expected container not found"
    }

    $snapshot += [PSCustomObject]@{
        deployment = $target.deployment
        container = $target.container
        image = $container[0].image
    }

    Write-Host "$($target.deployment): $($container[0].image)"
}

ConvertTo-Json -InputObject $snapshot -Depth 10 |
    Set-Content $snapshotPath -Encoding UTF8

Write-Host "[PASS] Deployment snapshot saved"

foreach ($target in $targets) {

    Write-Host "`n=== DEPLOY $($target.deployment) ==="

    Invoke-Kube -Arguments @(
        "set", "image",
        "deployment/$($target.deployment)",
        "$($target.container)=$($target.image)"
    )

    Invoke-Kube -Arguments @(
        "rollout", "status",
        "deployment/$($target.deployment)",
        "--timeout=300s"
    )

    Write-Host "[PASS] $($target.deployment) rollout"
}

Write-Host "`nROLLING DEPLOYMENT COMPLETED"