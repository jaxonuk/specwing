<#
  Publishes release\<version>\ to GitHub Releases for jaxonuk/specwing.

  Needs the GitHub CLI:   winget install --id GitHub.cli
  and a sign-in:          gh auth login

  Usage (from the repository root):
    powershell -ExecutionPolicy Bypass -File scripts\publish-release.ps1          # version from package.json, pre-release
    powershell -ExecutionPolicy Bypass -File scripts\publish-release.ps1 -Stable  # normal (latest) release
#>
param(
  [string]$Version = (Get-Content package.json -Raw | ConvertFrom-Json).version,
  [string]$Repo = 'jaxonuk/specwing',
  [switch]$Stable
)
$ErrorActionPreference = 'Stop'

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw 'GitHub CLI not found. Install it with: winget install --id GitHub.cli' }
gh auth status --hostname github.com | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Not signed in to GitHub. Run: gh auth login' }

$tag   = "v$Version"
$dir   = Join-Path 'release' $Version
$notes = Join-Path 'docs/releases' "$tag.md"
$files = @(
  "Specwing-$Version-win-x64-setup.exe",
  "Specwing-$Version-win-x64-setup.exe.blockmap",
  "Specwing-$Version-win-x64-portable.exe"
) | ForEach-Object { Join-Path $dir $_ }
$files += Join-Path $dir 'release-manifest.json'

foreach ($f in $files) { if (-not (Test-Path $f)) { throw "Missing $f. Build first with: pnpm package" } }
if (-not (Test-Path $notes)) { throw "Missing release notes: $notes" }

# Check every file against the hashes recorded at build time.
$manifest = Get-Content (Join-Path $dir 'release-manifest.json') -Raw | ConvertFrom-Json
foreach ($o in $manifest.outputs) {
  $h = (Get-FileHash (Join-Path $dir $o.file) -Algorithm SHA256).Hash.ToLower()
  if ($h -ne $o.sha256) { throw "Hash mismatch for $($o.file): $h (manifest says $($o.sha256))" }
  Write-Host "ok  $($o.file)  $h"
}

# The release points at what is on GitHub, so local commits must be pushed first.
git fetch origin --quiet
$local = git rev-parse HEAD; $remote = git rev-parse origin/main
if ($local -ne $remote) { throw 'Your main is not the same as origin/main. Commit and push first (git push), then run this again.' }

gh release view $tag --repo $Repo *> $null
if ($LASTEXITCODE -eq 0) {
  Write-Host "Release $tag exists; replacing its files and notes."
  gh release upload $tag @files --repo $Repo --clobber
  gh release edit $tag --repo $Repo --notes-file $notes
} else {
  $ghArgs = @($tag) + $files + @('--repo', $Repo, '--target', 'main', '--title', "Specwing $Version beta", '--notes-file', $notes)
  if (-not $Stable) { $ghArgs += '--prerelease' }
  gh release create @args
}

Write-Host ''
Write-Host "Release page: https://github.com/$Repo/releases/tag/$tag"
Write-Host "Installer:    https://github.com/$Repo/releases/download/$tag/Specwing-$Version-win-x64-setup.exe"
Write-Host "Portable:     https://github.com/$Repo/releases/download/$tag/Specwing-$Version-win-x64-portable.exe"
