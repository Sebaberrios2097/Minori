# Run in PowerShell 7. Persist the local development password in an ignored file.
$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot '.env.local'
if (-not (Test-Path -LiteralPath $envFile)) {
    $password = if ($env:MINORI_DB_PASSWORD) { $env:MINORI_DB_PASSWORD } else { [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)) }
    if ($password -notmatch '^[a-zA-Z0-9_-]+$') { throw 'Use a development password containing only letters, numbers, underscore or hyphen.' }
    Set-Content -LiteralPath $envFile -Encoding utf8 -Value "MINORI_DB_PASSWORD=$password"
}
# Compose gives priority to shell environment over the env file.
Remove-Item Env:MINORI_DB_PASSWORD -ErrorAction SilentlyContinue
docker compose --env-file $envFile -f (Join-Path $PSScriptRoot 'compose.yaml') up -d --build --wait
if ($LASTEXITCODE -ne 0) { throw 'Docker Compose did not start Minori. Check Docker Desktop and the compose logs.' }
Write-Host 'Minori: http://127.0.0.1:5090'
