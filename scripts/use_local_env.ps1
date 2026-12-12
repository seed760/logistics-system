$ErrorActionPreference = 'Stop'
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$TmpDir = Join-Path $ProjectRoot '.tmp'
$CacheDir = Join-Path $ProjectRoot '.cache'

$Dirs = @(
    $TmpDir,
    (Join-Path $TmpDir 'pytest'),
    $CacheDir,
    (Join-Path $CacheDir 'pip'),
    (Join-Path $CacheDir 'uv'),
    (Join-Path $CacheDir 'torch'),
    (Join-Path $CacheDir 'huggingface'),
    (Join-Path $CacheDir 'matplotlib'),
    (Join-Path $CacheDir 'pycache')
)

foreach ($d in $Dirs) {
    if (-not (Test-Path $d)) {
        New-Item -ItemType Directory -Path $d -Force | Out-Null
    }
}

$env:TMP = $TmpDir
$env:TEMP = $TmpDir
$env:PIP_CACHE_DIR = Join-Path $CacheDir 'pip'
$env:UV_CACHE_DIR = Join-Path $CacheDir 'uv'
$env:TORCH_HOME = Join-Path $CacheDir 'torch'
$env:HF_HOME = Join-Path $CacheDir 'huggingface'
$env:MPLCONFIGDIR = Join-Path $CacheDir 'matplotlib'
$env:PYTHONPYCACHEPREFIX = Join-Path $CacheDir 'pycache'
$env:PYTEST_ADDOPTS = "-o cache_dir=$CacheDir\pytest --basetemp=$TmpDir\pytest"

Write-Host "[local-env] TMP/TEMP & caches redirected under $ProjectRoot"
