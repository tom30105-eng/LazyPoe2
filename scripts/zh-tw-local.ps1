# Personal-use source acquisition for the four reviewed categories. No credentials, retries,
# rate-limit bypass, redistribution or runtime scraping. Existing source files are preserved.
param(
    [Parameter(Mandatory)][string]$SourceDir,
    [Parameter(Mandatory)][string]$ObservedOn
)
$ErrorActionPreference = 'Stop'
$checkout = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$directory = [System.IO.Path]::GetFullPath($SourceDir)
if ($directory -eq $checkout -or $directory.StartsWith($checkout + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'Source directory must be outside the checkout.'
}
if ($ObservedOn -notmatch '^\d{4}-\d{2}-\d{2}$') { throw 'Use the source observation date YYYY-MM-DD.' }
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$directory = (Resolve-Path -LiteralPath $directory).Path
if ($directory -eq $checkout -or $directory.StartsWith($checkout + '\', [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Source directory resolves inside checkout.' }
function Get-Source($url, $name) {
    $dest = Join-Path $directory $name
    if (Test-Path -LiteralPath $dest) { return }
    $response = Invoke-WebRequest -Uri $url -TimeoutSec 60
    if ($name.EndsWith('.html') -and $response.Content -notmatch 'new ModsView\(') { throw "Missing ModsView: $url" }
    [System.IO.File]::WriteAllText($dest, $response.Content, [System.Text.UTF8Encoding]::new($false))
}
foreach ($category in @('Bows', 'Body_Armours_str', 'Rings', 'Quivers')) {
    foreach ($locale in @('us', 'tw')) {
        Get-Source "https://poe2db.tw/$locale/$category" "$category-$locale.html"
    }
}
$repoe = 'https://raw.githubusercontent.com/repoe-fork/poe2/6e752dda80a771424015c815def302642758bf30/data'
foreach ($class in @('Bow', 'Body Armour', 'Ring', 'Quiver')) {
    Get-Source "$repoe/base_items/$([uri]::EscapeDataString($class)).json" "$class.json"
}
Get-Source "$repoe/mods.json" 'mods.json'
$output = Join-Path $directory 'zh-tw-local-source.json'
& node (Join-Path $PSScriptRoot 'build-zh-tw-poe2db.mjs') $directory $output $ObservedOn
if ($LASTEXITCODE -ne 0) { throw 'Local source validation failed.' }
Write-Host "Local import: $output"
