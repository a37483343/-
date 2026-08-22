<#
.SYNOPSIS
Deploy the current local project to the Rainyun production server.

.DESCRIPTION
This script packages the current working tree, uploads it to the Rainyun
server, creates a timestamped release under /opt/canvas/releases, switches
/opt/canvas/current to that release, rebuilds Docker containers, and verifies
the public health endpoint.

It deploys code only. Production data and secrets remain on the server under
/opt/canvas/shared and Docker volumes.

.EXAMPLE
.\scripts\deploy-rainyun.ps1

.EXAMPLE
.\scripts\deploy-rainyun.ps1 -SkipTests

.EXAMPLE
.\scripts\deploy-rainyun.ps1 -DryRun
#>

[CmdletBinding()]
param(
  [string]$ServerHost = '162.251.94.185',
  [string]$ServerUser = 'root',
  [string]$SshKeyPath = (Join-Path $env:USERPROFILE '.ssh\codex_rainyun_canvas_nopass_ed25519'),
  [string]$RemoteBase = '/opt/canvas',
  [string]$SiteUrl = 'https://anzanz.top',
  [string]$ComposeProject = 'canvasprod',
  [switch]$SkipBuild,
  [switch]$SkipTests,
  [switch]$DryRun,
  [switch]$KeepPackage,
  [switch]$Help
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if ($Help) {
  @"
Usage:
  .\scripts\deploy-rainyun.ps1

Common options:
  -SkipTests       Skip npm run test:business-server.
  -SkipBuild       Skip local npm run build. The server Docker build still runs.
  -DryRun          Build/package locally, but do not upload or deploy.
  -KeepPackage     Keep the temporary package after deployment.

Defaults:
  Server:          root@162.251.94.185
  SSH key:         $SshKeyPath
  Remote base:     /opt/canvas
  Public site:     https://anzanz.top
  Compose project: canvasprod
"@ | Write-Host
  exit 0
}

function Write-Step {
  param([Parameter(Mandatory = $true)][string]$Message)
  Write-Host ''
  Write-Host "==> $Message" -ForegroundColor Cyan
}

function Get-RequiredCommand {
  param([Parameter(Mandatory = $true)][string[]]$Names)
  foreach ($name in $Names) {
    $command = Get-Command $name -ErrorAction SilentlyContinue
    if ($null -ne $command) {
      return $command.Source
    }
  }
  throw "Required command not found: $($Names -join ' or ')"
}

function Invoke-Checked {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$Arguments,
    [string]$FailureMessage = "Command failed"
  )

  & $FilePath @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "$FailureMessage (exit code $LASTEXITCODE): $FilePath $($Arguments -join ' ')"
  }
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$previousLocation = (Get-Location).Path
$timestamp = Get-Date -Format 'yyyyMMddHHmmss'
$releaseName = $timestamp
$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) "canvas-deploy-$timestamp"
$stageDir = Join-Path $tempRoot 'source'
$archivePath = Join-Path $tempRoot "canvas-release-$timestamp.tar.gz"
$preservePackage = [bool]($KeepPackage -or $DryRun)

try {
  Set-Location $repoRoot

  Write-Step "Checking local tools and project files"
  $npm = Get-RequiredCommand @('npm.cmd', 'npm')
  $ssh = Get-RequiredCommand @('ssh.exe', 'ssh')
  $scp = Get-RequiredCommand @('scp.exe', 'scp')
  $tar = Get-RequiredCommand @('tar.exe', 'tar')
  $robocopy = Get-RequiredCommand @('robocopy.exe', 'robocopy')

  foreach ($requiredFile in @('package.json', 'package-lock.json', 'Dockerfile', 'docker-compose.production.yml')) {
    if (-not (Test-Path -LiteralPath (Join-Path $repoRoot $requiredFile))) {
      throw "Missing required project file: $requiredFile"
    }
  }
  if (-not (Test-Path -LiteralPath $SshKeyPath)) {
    throw "SSH key not found: $SshKeyPath"
  }

  if (Test-Path -LiteralPath (Join-Path $repoRoot '.git')) {
    $git = Get-Command git -ErrorAction SilentlyContinue
    if ($null -ne $git) {
      $status = & $git.Source status --short 2>$null
      if ($LASTEXITCODE -eq 0 -and $status) {
        Write-Host 'Working tree changes included in this deployment:' -ForegroundColor Yellow
        $status | Select-Object -First 80 | ForEach-Object { Write-Host "  $_" }
      }
    }
  }

  if (-not $SkipBuild) {
    Write-Step "Running local production build"
    Invoke-Checked -FilePath $npm -Arguments @('run', 'build') -FailureMessage 'Local build failed'
  }

  if (-not $SkipTests) {
    Write-Step "Running business-server tests"
    Invoke-Checked -FilePath $npm -Arguments @('run', 'test:business-server') -FailureMessage 'Business-server tests failed'
  }

  Write-Step "Packaging source tree"
  New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

  $excludeDirs = @(
    (Join-Path $repoRoot '.git'),
    (Join-Path $repoRoot 'node_modules'),
    (Join-Path $repoRoot 'dist'),
    (Join-Path $repoRoot 'release'),
    (Join-Path $repoRoot 'server\data'),
    (Join-Path $repoRoot 'artifacts'),
    (Join-Path $repoRoot 'output'),
    (Join-Path $repoRoot 'backups'),
    (Join-Path $repoRoot '_codex_git_repo'),
    (Join-Path $repoRoot '-'),
    (Join-Path $repoRoot '.npm-cache'),
    (Join-Path $repoRoot 'desktop-dotnet')
  )
  $excludeFiles = @(
    '.env',
    '.env.local',
    '.env.production',
    '*.log',
    '*.pid',
    '*.err.log'
  )

  $robocopyArgs = @(
    $repoRoot,
    $stageDir,
    '/E',
    '/XJ',
    '/R:2',
    '/W:1',
    '/NFL',
    '/NDL',
    '/NJH',
    '/NJS',
    '/NP',
    '/XD'
  ) + $excludeDirs + @('/XF') + $excludeFiles

  & $robocopy @robocopyArgs | Out-Host
  $robocopyExit = $LASTEXITCODE
  if ($robocopyExit -ge 8) {
    throw "Source copy failed with robocopy exit code $robocopyExit"
  }

  Invoke-Checked -FilePath $tar -Arguments @('-C', $stageDir, '-czf', $archivePath, '.') -FailureMessage 'Package creation failed'
  $archiveSizeMb = [Math]::Round((Get-Item -LiteralPath $archivePath).Length / 1MB, 2)
  Write-Host "Package: $archivePath ($archiveSizeMb MB)"

  if ($DryRun) {
    Write-Step "Dry run complete"
    Write-Host 'No files were uploaded and the server was not changed.'
    exit 0
  }

  Write-Step "Testing SSH connection"
  $sshTarget = "$ServerUser@$ServerHost"
  $sshOptions = @(
    '-i', $SshKeyPath,
    '-o', 'BatchMode=yes',
    '-o', 'StrictHostKeyChecking=accept-new',
    '-o', 'ConnectTimeout=15',
    '-o', 'ConnectionAttempts=1',
    '-o', 'ServerAliveInterval=5',
    '-o', 'ServerAliveCountMax=2'
  )
  Write-Host "Connecting to $sshTarget (timeout 15s)..."
  Invoke-Checked -FilePath $ssh -Arguments ($sshOptions + @($sshTarget, 'true')) -FailureMessage 'SSH connection failed'
  Write-Host 'SSH connection OK.' -ForegroundColor Green

  Write-Step "Uploading release package"
  $remoteArchive = "/tmp/canvas-release-$releaseName.tar.gz"
  Invoke-Checked -FilePath $scp -Arguments ($sshOptions + @($archivePath, "${sshTarget}:$remoteArchive")) -FailureMessage 'Upload failed'

  Write-Step "Deploying on server"
  $remoteScript = @'
set -euo pipefail

ARCHIVE="$1"
BASE="$2"
RELEASE="$3"
PROJECT="$4"
SITE_URL="$5"

RELEASE_DIR="${BASE}/releases/${RELEASE}"
SHARED_ENV="${BASE}/shared/.env.production"
RUNTIME_COMPOSE="${RELEASE_DIR}/docker-compose.runtime.yml"
PREVIOUS=""
ROLLED_BACK=0

if [ -L "${BASE}/current" ] || [ -e "${BASE}/current" ]; then
  PREVIOUS="$(readlink -f "${BASE}/current" || true)"
fi

rollback() {
  if [ "${ROLLED_BACK}" = "1" ]; then
    return
  fi
  ROLLED_BACK=1
  if [ -n "${PREVIOUS}" ] && [ -d "${PREVIOUS}" ]; then
    echo "Rolling back to ${PREVIOUS}" >&2
    ln -sfn "${PREVIOUS}" "${BASE}/current.rollback"
    mv -Tf "${BASE}/current.rollback" "${BASE}/current"
    if [ -f "${BASE}/current/docker-compose.runtime.yml" ]; then
      cd "${BASE}/current"
      docker-compose -f docker-compose.runtime.yml -p "${PROJECT}" up -d --build >/tmp/canvas-deploy-rollback.log 2>&1 || {
        echo "Rollback compose failed. Check /tmp/canvas-deploy-rollback.log" >&2
      }
    fi
  else
    echo "No previous release available for rollback." >&2
  fi
}

fail() {
  echo "ERROR: $*" >&2
  rollback
  exit 1
}

for cmd in tar docker docker-compose curl awk sed; do
  command -v "$cmd" >/dev/null 2>&1 || fail "Missing server command: $cmd"
done

[ -f "${ARCHIVE}" ] || fail "Uploaded archive not found: ${ARCHIVE}"
[ -f "${SHARED_ENV}" ] || fail "Production env not found: ${SHARED_ENV}"
[ ! -e "${RELEASE_DIR}" ] || fail "Release directory already exists: ${RELEASE_DIR}"

mkdir -p "${BASE}/releases" "${BASE}/backups"
mkdir -p "${RELEASE_DIR}"
tar -xzf "${ARCHIVE}" -C "${RELEASE_DIR}" || fail "Archive extraction failed"

[ -f "${RELEASE_DIR}/Dockerfile" ] || fail "Dockerfile missing from release"
[ -f "${RELEASE_DIR}/docker-compose.production.yml" ] || fail "docker-compose.production.yml missing from release"

ln -sfn "${SHARED_ENV}" "${RELEASE_DIR}/.env"
mkdir -p "${RELEASE_DIR}/deploy/secrets"

{
  printf '%s\n' 'version: "2.4"'
  awk 'NR==1 && $0 ~ /^name:/ { next } /^version:/ { next } { print }' "${RELEASE_DIR}/docker-compose.production.yml"
} > "${RUNTIME_COMPOSE}"

sed -i 's#- ${CANVAS_ENV_FILE:-.env}#- .env#' "${RUNTIME_COMPOSE}"
sed -i 's#- ${CANVAS_BACKUP_DIRECTORY:-./backups}:/app/backups#- /opt/canvas/backups:/app/backups#' "${RUNTIME_COMPOSE}"

cd "${RELEASE_DIR}"
docker-compose -f docker-compose.runtime.yml -p "${PROJECT}" config >/tmp/canvas-compose-config.log 2>&1 || {
  tail -n 120 /tmp/canvas-compose-config.log >&2 || true
  fail "docker-compose config validation failed"
}

ln -sfn "${RELEASE_DIR}" "${BASE}/current.next"
mv -Tf "${BASE}/current.next" "${BASE}/current"

cd "${BASE}/current"
docker-compose -f docker-compose.runtime.yml -p "${PROJECT}" up -d --build >/tmp/canvas-deploy-${RELEASE}.log 2>&1 || {
  tail -n 120 /tmp/canvas-deploy-${RELEASE}.log >&2 || true
  fail "docker-compose build/start failed"
}

LOCAL_OK=0
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 'http://127.0.0.1:8788/api/health' >/tmp/canvas-health-local.out 2>/tmp/canvas-health-local.err; then
    LOCAL_OK=1
    break
  fi
  sleep 2
done
[ "${LOCAL_OK}" = "1" ] || {
  tail -n 80 /tmp/canvas-deploy-${RELEASE}.log >&2 || true
  fail "Local health check failed"
}

PUBLIC_HEALTH="${SITE_URL%/}/api/health"
curl -kfsS --max-time 10 "${PUBLIC_HEALTH}" >/tmp/canvas-health-public.out || fail "Public health check failed: ${PUBLIC_HEALTH}"

rm -f "${ARCHIVE}"

echo "release=${RELEASE_DIR}"
echo "previous=${PREVIOUS:-none}"
echo "health=$(cat /tmp/canvas-health-public.out)"
docker ps --filter "name=${PROJECT}_canvas-business_1" --format 'container={{.Names}} status={{.Status}} ports={{.Ports}}'
'@
  $remoteScript = $remoteScript -replace "`r", ''
  $remoteCommand = "bash -s -- '$remoteArchive' '$RemoteBase' '$releaseName' '$ComposeProject' '$SiteUrl'"
  $remoteScript | & $ssh @sshOptions $sshTarget $remoteCommand
  if ($LASTEXITCODE -ne 0) {
    throw "Remote deployment failed with exit code $LASTEXITCODE"
  }

  Write-Step "Deployment complete"
  Write-Host "Site: $SiteUrl"
  Write-Host "Release: $RemoteBase/releases/$releaseName"
}
finally {
  Set-Location $previousLocation
  if (-not $preservePackage -and (Test-Path -LiteralPath $tempRoot)) {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force
  }
  elseif ($preservePackage -and (Test-Path -LiteralPath $tempRoot)) {
    Write-Host "Temporary package kept at: $tempRoot"
  }
}
