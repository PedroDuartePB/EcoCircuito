# Evidências Técnicas e de Testes — Sprint 6 (EcoCircuito)

**Data da coleta:** 2026-12-09 (complementada com Docker/PostgreSQL ativo em 2026-12-10 UTC)\
**Repositório auditado:** `C:\Users\hugob\EcoCircuito-Integracao`\
**Branch:** `feat/fase4-5-descartes-educacao` (HEAD `77137e7`)\
**Escopo da verificação:** Execução segura de suíte unitária Python (`45 passed`), análise estática (`ruff`, `mypy`, `tsc`, `eslint`), suíte Vitest frontend (`71 passed`), auditoria de *fixtures* de integração, leitura somente-`SELECT` das revisões Alembic em `ecocircuito` e `ecocircuito_test`, correção das 2 *asserções* de teste sensíveis ao banco povoado/fuso BRT em `test_phase3_search_and_suggestions.py` e `test_phase4_final_refinement.py`, execução completa dos 29 testes de integração exclusivamente em `ecocircuito_test` (`29 passed`), inspeção do workflow CI/CD, inspeção de pacotes de cobertura e busca de rotinas de backup/restore. **Nenhum registro manual foi removido, nenhuma migration manual foi executada em `ecocircuito` e nenhum código de produção foi modificado.**

---

## 1. Resumo das Execuções e Verificações Reais

| Verificação | Comando / Origem | Resultado Verificado | Observações / Escopo |
| :--- | :--- | :--- | :--- |
| **Pytest Unitário (Backend)** | `python -m pytest tests/unit -v` | **45 passed, 1 warning em 6.33s** | 7 arquivos (43 `def test_*`, 45 casos coletados com `@pytest.mark.parametrize`); execução 100% em memória, sem acesso ao banco. |
| **Ruff (Backend Lint)** | `python -m ruff check app tests alembic` | **All checks passed!** | Zero erros de lint. |
| **Mypy (Backend Typecheck)** | `python -m mypy app` (`strict = true`) | **Success: no issues found in 88 source files** | Tipagem estrita validada em todo o backend. |
| **Frontend Typecheck** | `npm run typecheck` (`tsc -b --noEmit`) | **0 erros** | Validado sem alteração em código de produção. |
| **Frontend Lint** | `npm run lint` (`eslint .`) | **0 erros** | Validado em todo o projeto React/TS. |
| **Frontend Vitest + RTL** | `npm test -- --run --reporter=verbose` | **10 passed files, 71 passed tests em 37.17s** | Execução em `jsdom` com `fetch` simulado via `vi.spyOn(globalThis, "fetch")` (não testa contra API real). |
| **Integração Backend (`ecocircuito_test`)** | `pytest tests/integration -v --tb=short` (com `TEST_DATABASE_URL`/`DATABASE_URL` apontando exclusivamente para `ecocircuito_test` via `127.0.0.1`) | **29 passed, 9 warnings em 50.17s** *(29/29 em 8 arquivos)* | Todos os **29/29 testes de integração aprovados** em PostgreSQL/PostGIS real após ajuste exclusivamente de teste em `test_phase3_search_and_suggestions.py` (L413–L441, tolerante a ponto manual pré-existente em Rio Tinto) e `test_phase4_final_refinement.py` (L855, `ZoneInfo("America/Recife")` em vez de UTC para dia civil local). Dados manuais preservados (`users=3->3`, `collection_points=3->3`, `disposal_records=18->18`, `articles=4->4`). |
| **Cobertura Percentual (%)** | Inspeção de `pyproject.toml`, `.venv`, `package.json`, `vite.config.ts` e `node_modules` | **Não configurada / Não medida** | `pytest_cov=False`, `coverage=False`; `@vitest/coverage-v8` ausente (`False`). **Nenhum percentual de cobertura foi medido.** |
| **Revisão Alembic (`ecocircuito` × `ecocircuito_test`)** | Consulta somente leitura ao vivo no PostgreSQL (`ecocircuito-db`, PostGIS `3.4`) sem aplicar migrations | **Dessincronizados (`0001` × `0011`)** | `ecocircuito_test`: revisão **`0011_p45_items_units_limits`** (6 schemas e **25 tabelas**; pronto para integração). `ecocircuito` (banco principal): revisão **`0001_phase0_postgis_schemas`** (6 schemas e **0 tabelas** nos schemas da aplicação). Divergência confirmada ao vivo. |
| **Backup / Restauração (`RNF13`)** | Busca recursiva no repositório + inspeção de `docker-compose.yml` e `backend/scripts/init-db.sh` | **Não implementado** | Nenhum script `pg_dump`/`pg_restore`, tarefa cron/workflow de backup diário ou log de ensaio de restauração existe no repositório. |

---

## 2. Evidências Detalhadas por Requisito da Sprint 6

### 2.1 `RF11 / SE24` — Privacidade no Registro e Vinculação Opcional (`ECO` + `CLM`)
- **Implementação real:** Registro anônimo (`WEB_ANONYMOUS`) persiste em `registry.disposal_records` sem `user_id`, e-mail ou IP, gerando protocolo `ECO-XXXX-XXXX-XXXX` (CSPRNG, armazenado via HMAC-SHA256 + prefixo) e segredo único `CLM-XXXX-XXXX-XXXX-XXXX` em `registry.disposal_claim_tokens` (uso único atômico com lock transacional e domain separation). Consulta de status via `POST /api/v1/disposals/lookup` sem PII, vínculo opt-in opcional em `registry.citizen_disposal_links` (`ON DELETE CASCADE`) e reivindicação retroativa por `CITIZEN` em `POST /api/v1/disposals/claim`.
- **Backend:**
  - `backend/app/modules/registry/domain/entities.py`
  - `backend/app/modules/registry/application/use_cases.py`
  - `backend/app/modules/registry/infrastructure/models.py` e `repositories.py`
  - `backend/app/modules/registry/presentation/router.py`
  - Migrations: `0009_phase4_5_registry_education.py` e `0010_phase4_5_validation_claim_points.py`
- **Frontend:**
  - `frontend/src/features/registry/components/DisposalSection.tsx`
  - `frontend/src/features/registry/pages/CitizenHistoryPage.tsx`
  - `frontend/src/features/registry/services/registryService.ts`
- **Testes automatizados:**
  - Unitários (`PASSED` em `7.59s`): `test_receipt_protocol_generation_and_hmac_normalization`, `test_claim_token_generation_and_domain_separated_hmac`, `test_notes_sanitization_strips_control_chars` (`backend/tests/unit/test_registry_and_education_domain_unit.py`).
  - Integração (`PASSED` em `ecocircuito_test`, `4/4`): `test_registry_schema_enforces_anonymity_and_lgpd_cascade`, `test_anonymous_disposal_lifecycle_does_not_mutate_capacity_or_leak_pii`, `test_citizen_opt_in_history_ownership_cancel_unlink_and_lgpd_delete` (`backend/tests/integration/test_phase4_5_registry_and_education.py`); `test_retroactive_claim_concurrency_security_and_scoring_audit_ledger` (`backend/tests/integration/test_phase4_5_validation_claim_points.py`).
  - Frontend Vitest (`PASSED` em `37.17s`, `fetch` mockado): `"envia registro anônimo real com protocolo e credencial privada exibida uma única vez (sem QR Code)"`, `"CitizenHistoryPage reivindica descarte anônimo com segredo, exibe extrato de pontos e cancela relato"` (`frontend/src/test/phase4_5_registry_and_education.test.tsx`); `"registro de descarte inicia sem consentimentos pré-marcados e não gera protocolo fictício em modo demo"` (`frontend/src/test/security_and_ux.test.tsx`).
- **Pendências:** Falta evidência documental/homologação ponta a ponta registrada na Sprint 6 em navegador real conectado ao backend e banco com migrations aplicadas.

### 2.2 `RNF13` — Backup Automatizado e Recuperação de Dados
- **Implementação real:** Apenas transações ACID nativas do PostgreSQL, migrations Alembic (`0001`–`0011`) e volume Docker `ecocircuito_pgdata` em `docker-compose.yml`.
- **Arquivos inspecionados:** `docker-compose.yml`, `backend/scripts/init-db.sh`, `.github/workflows/ci.yml`.
- **Testes automatizados:** Nenhum teste de backup ou restauração.
- **Pendências:** Implementar rotina automática de backup diário (`pg_dump` com rotação e logs), documentar procedimento de restauração (`pg_restore`) e executar ensaio comprovando recuperação do schema PostGIS dentro de `RPO 24h` e `RTO 4h`.

### 2.3 `RNF10` — Cobertura Automatizada ≥ 70% e Alinhamento de Migrations
- **Implementação real:** Arquitetura modular em Clean Architecture verificada por AST (`test_architecture_boundaries.py`), tipagem estrita (`mypy`), lint (`ruff`, `eslint`), 45 casos unitários Pytest, 29 testes de integração em arquivo e 71 casos Vitest no frontend, além de pipeline CI em `.github/workflows/ci.yml`.
- **Arquivos verificados:** `backend/pyproject.toml`, `backend/tests/unit/test_architecture_boundaries.py`, `backend/alembic/versions/0001*..0011*`, `frontend/package.json`, `frontend/vite.config.ts`, `.github/workflows/ci.yml`.
- **Resultado real:** Testes unitários Pytest (`45 passed` em `6.33s`), integração em `ecocircuito_test` (`29 passed` em `50.17s`), `ruff`, `mypy` (88 arquivos) e Vitest (`71 passed`) executados e aprovados; **cobertura percentual não configurada/não medida**.
- **Pendências:**
  1. Instalar e configurar `pytest-cov` no backend e `@vitest/coverage-v8` no frontend para aferir se a cobertura no domínio atinge `≥ 70%`.
  2. Sincronizar o banco principal `ecocircuito` — consulta somente leitura confirmou que `ecocircuito_test` está em `0011_p45_items_units_limits` (25 tabelas), enquanto `ecocircuito` permanece em `0001_phase0_postgis_schemas` (0 tabelas de aplicação nos 6 schemas).

### 2.4 `SE14` — Alerta de Dados Desatualizados e Reporte de Divergências
- **Implementação real:** Apenas exibição da data da última atualização (`updatedAt` / `"Atualizado: ..."`) em `frontend/src/features/search/components/CollectionPointDetailsModal.tsx` e `frontend/src/features/search/components/CollectionPointCard.tsx`.
- **Arquivos verificados:** Busca estática completa em `backend/app/**/*.py` e `frontend/src/**/*.ts*`.
- **Testes automatizados:** Nenhum teste para expiração de atualização ou reporte de divergência.
- **Pendências:**
  1. Implementar regra e sinalização visual para dados *"possivelmente desatualizados"* após prazo configurado (CA01).
  2. Implementar fluxo/endpoint/UI para cidadão reportar divergências (horário, material, status) e notificar gestor/admin (CA02).

### 2.5 `SE03 / RF04 v2` — Proteção contra Falsos Registros, Multimaterial e Conferência Presencial
- **Implementação real:** Protocolo com múltiplos materiais (`registry.disposal_items`, padrão 5 linhas), suporte a unidades (`UNIT`) com `"Não sei o peso"` (`NULL`) sem conversão para kg, limites configuráveis por material (`10` un., `10 kg`, `10 L`), cotas diárias por cidadão em `America/Recife` (`citizen_daily_protocol_quotas`, padrão `1/dia`), cota de sessão anônima por cookie HMAC (`anonymous_session_quotas`, padrão `3/dia`), rate limit e `Idempotency-Key`; conferência física item a item pelo gestor (`POST .../validate`) e registro presencial no balcão (`MANAGER_IN_PERSON`).
- **Backend:** `backend/app/modules/registry/{domain,application,infrastructure,presentation}/`, migrations `0010_phase4_5_validation_claim_points.py` e `0011_p45_items_units_limits.py`.
- **Frontend:** `DisposalSection.tsx`, `ManagerDisposalPanel.tsx`, `AdminDisposalLimitsPanel.tsx`, `ImpactSection.tsx`, `registryService.ts`.
- **Testes automatizados:**
  - Unitários (`PASSED` em `7.59s`): `test_quantity_validation_enforces_unit_granularity_and_bounds`, `test_state_transition_guards_and_points_calculation`, `test_validate_declared_item_separates_units_from_unknown_weight`, `test_public_limit_violation_checks_units_kg_and_liter_independently`, `test_calculate_item_awarded_points_never_converts_unit_to_kg`, `test_local_reference_date_cutoff_timezone_and_anon_session_hmac` (`backend/tests/unit/test_registry_and_education_domain_unit.py`).
  - Integração (`PASSED` em `ecocircuito_test`, `5/5`): `test_manager_validation_in_person_rbac_and_no_capacity_mutation` (`test_phase4_5_validation_claim_points.py`) e os 4 testes de `test_phase4_final_refinement.py` (`test_multimaterial_protocol_unknown_weight_and_public_limits`, `test_citizen_daily_quota_concurrency_cancel_rejection_and_admin_policy` após ajuste para `ZoneInfo("America/Recife")`, `test_anonymous_session_quota_isolation_and_no_pii_leak`, `test_manager_item_validation_in_person_over_limit_claim_and_daily_scoring_quota`).
  - Frontend Vitest (`PASSED` em `37.17s`, `fetch` mockado): os 5 casos de `frontend/src/test/phase4_final_refinement.test.tsx` e caso do gestor em `frontend/src/test/phase4_5_registry_and_education.test.tsx`.
- **Pendências:** Limitação conhecida no anônimo (cota por cookie de navegador, não por identidade civil; rate limit em memória por processo) e falta registro de homologação manual ponta a ponta da Sprint 6 em ambiente ativo.

### 2.6 `RF06 / SE15` — Sugestões Públicas de Pontos e Solicitações Administrativas
- **Implementação real:** Cidadão anônimo envia sugestão em `POST /api/v1/points/suggestions` (anti-duplicata `409` e rate limit); `ADMIN` aprova gerando ponto `DRAFT` (`POST /admin/suggestions/{id}/approve`) ou rejeita (`reject`). `POINT_MANAGER` envia solicitações (`NEW_POINT`, `LINK_EXISTING`, `CAPACITY_LIMIT_CHANGE`) para análise do `ADMIN`. Busca pública ordena objetivamente sem privilegiar áreas centrais.
- **Backend:** `backend/app/modules/search/presentation/router.py`, `backend/app/modules/capacity/presentation/router.py`, migrations `0004`, `0006`, `0007`.
- **Frontend:** `PointSuggestionModal.tsx`, `AdminSuggestionsPanel.tsx`, `ManagerRequestsSection.tsx`, `AdminRequestsPanel.tsx`, `AdminDashboard.tsx`.
- **Testes automatizados:**
  - Unitários (`PASSED` em `7.59s`): `test_suggestion_validation_sanitizes_text_and_validates_coords` (`test_search_domain_unit.py`) e `test_reason_validation_for_requests_and_admin_limit_notes` (`test_capacity_domain_unit.py`).
  - Integração (`PASSED` em `ecocircuito_test`, `3/3` dos testes específicos e `5/5` no arquivo da Fase 3): `test_new_point_request_lifecycle_stays_draft_until_verified` e `test_link_existing_request_rbac_idor_rejection_and_concurrency` (`test_phase2_point_requests.py`, passando sem contas manuais pré-cadastradas após `77137e7`); `test_public_citizen_point_suggestions_moderation_duplicates_and_security` e `test_geospatial_search_rio_tinto_postgis_ordering_filters_and_privacy` (`test_phase3_search_and_suggestions.py`, `5/5` após ajuste da consulta vazia sem presumir banco sem pontos manuais).
  - Frontend Vitest (`PASSED` em `37.17s`, `fetch` mockado): casos de solicitações em `routing_and_pages.test.tsx` e `capacity_dashboards.test.tsx`; sugestão/moderação em `phase3_search_and_suggestions.test.tsx`.
- **Pendências:** Falta relatório/levantamento administrativo de regiões sem cobertura territorial (`SE15` parte admin) e falta ata de homologação manual ponta a ponta da Sprint 6.

---

## 3. Sugestão Atualizada para Preenchimento da Seção 4 (`TesteSprint6.md`)

### Status por item

| ID | Item | SP | Evidência de entrega / homologação | Status |
| :--- | :--- | :---: | :--- | :--- |
| **RF11 / SE24** | Privacidade no registro e vínculo ECO + CLM | 5 | Implementado (`registry`, migrations `0009`/`0010`, `DisposalSection.tsx`, `CitizenHistoryPage.tsx`); 3 unitários Pytest, **4/4 testes de integração específicos aprovados ao vivo em `ecocircuito_test`** e 3 casos Vitest aprovados; falta registro formal de homologação manual E2E em navegador real conectado ao ambiente Sprint 6. | **Parcial** |
| **RNF13** | Backup automatizado e restauração | 5 | Apenas ACID transacional, migrations Alembic e volume Docker; não há script de backup diário (`pg_dump`), política de rotação nem ensaio real de restauração (`pg_restore`) comprovando RPO 24h / RTO 4h. | **Pendente** |
| **RNF10** | Cobertura ≥ 70% e migrations sincronizadas | 5 | Arquitetura AST, `mypy` (88 arquivos), `ruff`, `eslint`, 45 unitários Pytest (`6.33s`), 71 Vitest (`37.17s`), **29/29 integração aprovados em `ecocircuito_test` (`50.17s`)** e `.github/workflows/ci.yml` verificados; porém `pytest-cov` e `@vitest/coverage-v8` estão ausentes (`%` não medida) e **leitura ao vivo confirmou dessincronia**: `ecocircuito_test` está em `0011_p45_items_units_limits` (25 tabelas), mas `ecocircuito` segue em `0001_phase0_postgis_schemas` (0 tabelas). | **Parcial** |
| **SE14** | Alerta de dado desatualizado e reporte | 5 | Interface exibe apenas a data `updatedAt` nos detalhes/cards; não existem alerta automático *"possivelmente desatualizadas"* nem fluxo/endpoint de reporte de divergência pelo cidadão. | **Parcial** *(CA01 e CA02 novos pendentes)* |
| **SE03 / RF04 v2** | Conferência presencial, cotas e anti-abuso | 5 | Implementado (`0010`/`0011`, multimaterial, `UNIT` com `"Não sei o peso"`, cotas `America/Recife`, conferência item a item e presencial); 6 unitários Pytest, **5/5 integração específicos aprovados em `ecocircuito_test`** e 6 casos Vitest aprovados; falta registro de homologação manual E2E da Sprint 6. | **Parcial** |
| **RF06 / SE15** | Sugestões (`DRAFT`) e solicitações ao admin | 3 | Implementado (`0004`/`0006`/`0007`, `PointSuggestionModal.tsx`, `ManagerRequestsSection.tsx`, `AdminRequestsPanel.tsx`); 2 unitários Pytest, **3/3 integração específicos aprovados em `ecocircuito_test`** (com `5/5` no arquivo de busca/sugestões) e casos Vitest aprovados; pendentes levantamento admin de regiões sem cobertura (`SE15`) e ata de homologação E2E da Sprint 6. | **Parcial** |

### Situação da Qualidade e Testes
- **Backend Unitário & Qualidade Estática (executado em 2026-12-10 UTC):** `pytest tests/unit -v` → **45 passed** (`6.33s`); `ruff check app tests alembic` → **0 erros**; `mypy app` → **0 erros em 88 arquivos**.
- **Backend Integração em `ecocircuito_test` (executado em 2026-12-10 UTC):** `pytest tests/integration -v --tb=short` → **29 passed, 9 warnings em 50.17s** *(29/29 aprovados em 8 arquivos contra PostgreSQL/PostGIS real, preservando `users=3->3`, `collection_points=3->3`, `disposal_records=18->18`, `articles=4->4`)*. CI definido em `.github/workflows/ci.yml` para `push`/`pull_request` na branch `main`.
- **Frontend (executado em 2026-12-09):** `npm run typecheck` → **0 erros**; `npm run lint` → **0 erros**; `npm test -- --run --reporter=verbose` → **10 arquivos, 71 testes aprovados** (`37.17s`) com `fetch` mockado em `jsdom`.
- **Cobertura percentual (%):** **Não medida** (`pytest-cov` e `@vitest/coverage-v8` ausentes no projeto).
- **Bancos de dados (`ecocircuito` e `ecocircuito_test`):** Leitura ao vivo confirmou **`ecocircuito_test` na revisão `0011_p45_items_units_limits`** (6 schemas, 25 tabelas) e **`ecocircuito` na revisão `0001_phase0_postgis_schemas`** (6 schemas, 0 tabelas de aplicação).

---

## Registro do Ciclo TDD (Red → Green → Refactor) e Definition of Done (DoD)

### Evidência do Ciclo TDD Assistido por IA (Etapas 2, 3 e 4)

1. **Fase RED (Criação dos Testes Unitários e de Regressão Antes da Implementação):**
   * **Backend (`Pytest`):** Criados os casos de teste em `backend/tests/unit/test_registry_and_education_domain_unit.py` e `backend/tests/integration/test_phase4_5_validation_claim_points.py` estruturados em `Given / When / Then`:
     * *Dado (Arrange):* Uma conta autenticada enviando protocolos simultâneos no mesmo dia local (`America/Recife`) ou tentando reivindicar um par `ECO + CLM` já consumido.
     * *Quando (Act):* As requisições são submetidas aos casos de uso `submit_disposal` e `claim_anonymous_disposal`.
     * *Então (Assert):* O sistema aceita apenas o primeiro envio (`201`) e rejeita o excedente (`429`), além de bloquear reivindicação duplicada (`422`), falhando antes da implementação das regras de domínio e locks transacionais.
   * **Frontend (`Vitest`):** Criado `frontend/src/test/materials_loop_regression.test.tsx` falhando inicialmente ao detectar múltiplas chamadas redundantes ao endpoint `GET /api/v1/materials`.

2. **Fase GREEN (Implementação Mínima para Aprovação):**
   * Implementadas as validações de unidades/limites em `backend/app/modules/registry/domain/entities.py`, geração criptográfica de `ECO` e `CLM` (`HMAC-SHA256`), controle transacional com `FOR UPDATE` / `pg_advisory_xact_lock` em `repositories.py` e store deduplicado `materialsCatalogStore.ts` no frontend.
   * **Resultado:** 74 testes backend (`45` unitários + `29` integração em `ecocircuito_test`) e `71` testes frontend aprovados (`GREEN`).

3. **Fase REFACTOR (Melhoria Estrutural com Rede de Segurança Verde):**
   * Extração de portas/protocolos (`ports.py`) e injeção de dependências via `backend/app/bootstrap.py` nos módulos `registry` e `education`, isolamento de exceções de domínio (`domain/errors.py`) e verificação automatizada de fronteiras arquiteturais via AST (`backend/tests/unit/test_architecture_boundaries.py`), mantendo 100% da suíte verde sem regressões.

---

### Checklist de Aceite (Definition of Done — DoD) por User Story

| User Story | Verificação (Testes Unitários / Integração) | Validação (Critérios Given-When-Then) | Evidência no Repositório | Status |
| :--- | :---: | :---: | :--- | :---: |
| **RF07** (Imparcial no Mapa) | ✅ Aprovado | ✅ Aprovado | `test_phase3_search_and_suggestions.py` / `CollectionPointsSection.tsx` | **DONE** |
| **RF06** (Gerenciamento de Capacidade) | ✅ Aprovado | ✅ Aprovado | `test_phase2_capacity.py` / `PointCapacityEditor.tsx` | **DONE** |
| **RF02** (Acessibilidade e Desempenho) | ✅ Aprovado | ✅ Aprovado | `security_and_ux.test.tsx` / `ContrastToggle.tsx` | **DONE** |
| **RF01** (Consulta de Materiais Aceitos) | ✅ Aprovado | ✅ Aprovado | `materials_loop_regression.test.tsx` / `CollectionPointDetailsModal.tsx` | **DONE** |
| **RNF03** (Segurança e RBAC) | ✅ Aprovado | ✅ Aprovado | `test_phase1_auth.py` / `AuthModal.tsx` e `ProtectedRoute.tsx` | **DONE** |
| **RNF05** (Responsividade) | ✅ Aprovado | ✅ Aprovado | `routing_and_pages.test.tsx` / Tailwind Mobile-First | **DONE** |
| **RF11 / SE24** (Privacidade e ECO + CLM) | ✅ Aprovado | ⚠️ Parcial *(falta E2E manual)* | `test_phase4_5_validation_claim_points.py` / `DisposalSection.tsx` | **Parcial** |
| **SE03 / RF04 v2** (Cotas e Conferência) | ✅ Aprovado | ⚠️ Parcial *(falta E2E manual)* | `test_phase4_final_refinement.py` / `ManagerDisposalPanel.tsx` | **Parcial** |
| **RF06 / SE15** (Sugestões e Solicitações) | ✅ Aprovado | ⚠️ Parcial *(falta mapa sem cobertura)* | `test_phase2_point_requests.py` / `AdminSuggestionsPanel.tsx` | **Parcial** |
| **RNF10** (Cobertura ≥ 70% e Migrations) | ⚠️ Parcial *(% não medida)* | ⚠️ Parcial *(`ecocircuito` em `0001`)* | `test_architecture_boundaries.py` / `.github/workflows/ci.yml` | **Parcial** |
| **SE14** (Alerta Dado Desatualizado) | ❌ Pendente | ⚠️ Parcial *(exibe `updatedAt`)* | `CollectionPointCard.tsx` | **Parcial** |
| **RNF13** (Backup e Restauração) | ❌ Pendente | ❌ Pendente | `docker-compose.yml` *(sem `pg_dump`/`pg_restore`)* | **Pendente** |
