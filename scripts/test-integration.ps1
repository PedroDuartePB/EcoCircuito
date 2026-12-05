$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$BackendDir = Join-Path $RepoRoot "backend"
$PytestExe = Join-Path $BackendDir ".venv\Scripts\pytest.exe"
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $PythonExe)) {
    throw "Ambiente virtual Python não encontrado em $PythonExe."
}

# Valida disponibilidade do container/PostgreSQL sem expor credenciais.
$DbStatus = docker inspect -f "{{.State.Health.Status}}" ecocircuito-db 2>$null
if ($LASTEXITCODE -ne 0 -or $DbStatus -ne "healthy") {
    throw "Container ecocircuito-db não está saudável (status atual: '$DbStatus'). Execute 'docker compose up -d db' antes dos testes."
}

# Carrega TEST_DATABASE_URL do .env somente em memória se ainda não estiver definida no ambiente,
# validando estritamente que aponta para ecocircuito_test e mascarando a senha na saída.
$MaskedUrl = & $PythonExe -c @"
import sys
from pathlib import Path
sys.path.insert(0, str(Path(r'$BackendDir')))
from tests.db_guard import mask_database_url, resolve_test_database_url
url = resolve_test_database_url()
print(mask_database_url(url))
"@
if ($LASTEXITCODE -ne 0) {
    throw "Falha na validação de TEST_DATABASE_URL. Verifique se aponta exclusivamente para ecocircuito_test."
}

Write-Host "Banco de testes validado: $MaskedUrl" -ForegroundColor Green

Push-Location $BackendDir
try {
    & $PytestExe -v -o faulthandler_timeout=20 @args
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
