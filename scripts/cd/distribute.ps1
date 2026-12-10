param(
    [string]$MetadataPath = "release-metadata.json",
    [string]$MinikubeProfile = "linkforge"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $MetadataPath)) {
    throw "CI release metadata not found"
}

$metadata = Get-Content $MetadataPath -Raw |
    ConvertFrom-Json

$release = [string]$metadata.release_tag

if ($release -notmatch '^[a-zA-Z0-9_.-]{1,128}$') {
    throw "Invalid release tag"
}

$repositories = @(
    "linkforge-api",
    "linkforge-frontend"
)

$expectedImages = @{
    "linkforge-api" = [string]$metadata.api_image_id
    "linkforge-frontend" = [string]$metadata.frontend_image_id
}

function Normalize-Object {
    param($Value)

    if ($null -eq $Value) {
        return $null
    }

    if ($Value -is [System.Management.Automation.PSCustomObject]) {

        $result = [ordered]@{}

        foreach ($property in (
            $Value.PSObject.Properties | Sort-Object Name
        )) {
            $result[$property.Name] = Normalize-Object $property.Value
        }

        return $result
    }

    if ($Value -is [array]) {

        $items = @()

        foreach ($item in $Value) {
            $items += ,(Normalize-Object $item)
        }

        return ,$items
    }

    return $Value
}

function Compare-Configuration {
    param($Source, $Target)

    $sourceJson = Normalize-Object $Source |
        ConvertTo-Json -Depth 50 -Compress

    $targetJson = Normalize-Object $Target |
        ConvertTo-Json -Depth 50 -Compress

    return ($sourceJson -ceq $targetJson)
}

Write-Host "=== CI RELEASE VERIFICATION ==="
Write-Host "Release: $release"

$sourceImages = @{}

foreach ($repository in $repositories) {

    $image = "${repository}:${release}"
    $expectedId = $expectedImages[$repository]

    if ($expectedId -notmatch '^sha256:[a-f0-9]{64}$') {
        throw "Invalid expected image ID: $repository"
    }

    $raw = docker image inspect $image

    if ($LASTEXITCODE -ne 0) {
        throw "CI image missing: $image"
    }

    $source = @(($raw -join "`n") | ConvertFrom-Json)[0]

    if ($source.Id -cne $expectedId) {
        throw "CI image identity mismatch: $image"
    }

    $sourceImages[$repository] = $source

    Write-Host "[PASS] CI image identity: $image"
}

Write-Host "`n=== MINIKUBE STATUS ==="

minikube status -p $MinikubeProfile

if ($LASTEXITCODE -ne 0) {
    throw "Minikube is not healthy"
}

Write-Host "`n=== IMAGE DISTRIBUTION ==="

foreach ($repository in $repositories) {

    $image = "${repository}:${release}"

    minikube -p $MinikubeProfile image load $image --overwrite=true

    if ($LASTEXITCODE -ne 0) {
        throw "Image distribution failed: $image"
    }

    Write-Host "[PASS] Loaded $image"
}

Write-Host "`n=== RUNTIME CONTENT VERIFICATION ==="

$verifiedImages = 0
$verifiedLayers = 0

foreach ($repository in $repositories) {

    $image = "docker.io/library/${repository}:${release}"
    $source = $sourceImages[$repository]

    $runtimeJson = minikube -p $MinikubeProfile ssh -- "sudo crictl inspecti $image"

    if ($LASTEXITCODE -ne 0) {
        throw "Runtime image inspection failed: $image"
    }

    $runtime = ($runtimeJson -join "`n") |
        ConvertFrom-Json

    $spec = $runtime.info.imageSpec

    if ($null -eq $spec) {
        throw "Runtime image specification missing"
    }

    if ($runtime.status.repoTags -cnotcontains $image) {
        throw "Runtime image tag mismatch"
    }

    if (
        $source.Os -cne $spec.os -or
        $source.Architecture -cne $spec.architecture
    ) {
        throw "Runtime platform mismatch: $image"
    }

    $sourceLayers = @($source.RootFS.Layers)
    $runtimeLayers = @($spec.rootfs.diff_ids)

    if (
        $sourceLayers.Count -eq 0 -or
        $sourceLayers.Count -ne $runtimeLayers.Count
    ) {
        throw "Filesystem layer count mismatch: $image"
    }

    for ($i = 0; $i -lt $sourceLayers.Count; $i++) {

        if ($sourceLayers[$i] -cne $runtimeLayers[$i]) {
            throw "Filesystem layer mismatch at index $i"
        }

        $verifiedLayers++
    }

    Write-Host "[PASS] All $($sourceLayers.Count) filesystem layers"

    if (-not (Compare-Configuration $source.Config $spec.config)) {
        throw "Runtime configuration mismatch: $image"
    }

    Write-Host "[PASS] Runtime configuration"

    $sourceCreated = [DateTimeOffset]::Parse(
        [string]$source.Created
    )

    $runtimeCreated = [DateTimeOffset]::Parse(
        [string]$spec.created
    )

    if ($sourceCreated -ne $runtimeCreated) {
        throw "Image creation timestamp mismatch"
    }

    $verifiedImages++

    Write-Host "[PASS] Runtime content: $image"
}

Write-Host "`n=== FINAL SOURCE IMAGE CHECK ==="

foreach ($repository in $repositories) {

    $currentId = docker image inspect `
        "${repository}:${release}" --format '{{.Id}}'

    if (
        $LASTEXITCODE -ne 0 -or
        $currentId -cne $expectedImages[$repository]
    ) {
        throw "Source image changed during distribution"
    }
}

if ($verifiedImages -ne 2) {
    throw "Incomplete image verification"
}

Write-Host "`n=== DISTRIBUTION SUMMARY ==="
Write-Host "Release: $release"
Write-Host "Verified images: $verifiedImages / 2"
Write-Host "Verified filesystem layers: $verifiedLayers"
Write-Host "IMAGE DISTRIBUTION PASSED"