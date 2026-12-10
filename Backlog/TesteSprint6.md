#### Atualização de Backlog e Escopo — Sprint 6 (Alinhamento Pós-Análise Estática)

> **Nota de rastreabilidade:** Os códigos temporários de rascunho (`PROP-US-01` a `PROP-US-05`) foram avaliados como insumos de revisão. As evoluções abaixo consolidam o que já possui implementação parcial ou total nos módulos (`auth`, `search`, `capacity`, `registry`, `education`) e as pendências priorizadas para fechamento e homologação na Sprint 6 (duração: 7 dias). Sempre que houver ID reutilizado entre versões anteriores, a versão de origem é indicada explicitamente.

| ID / Referência | Nome | Detalhamento | Critério de Aceitação (Gherkin) | Tipo / Origem |
| :--- | :--- | :--- | :--- | :--- |
| **RF11 / SE24** *(Carry-over Sprint 5)* | Privacidade no Registro e Vinculação Opcional (ECO + CLM) | Como cidadão, quero registrar descartes de forma anônima por meio de protocolo (ECO) e, opcionalmente, vinculá-los à minha conta por credencial (CLM) sem expor dados pessoais, garantindo conformidade com a LGPD. | **CA01 (Registro Anônimo):** Dado que o cidadão não está autenticado, quando registrar um descarte informando apenas tipo e quantidade de material, então o sistema deve gerar protocolo ECO sem exigir dados pessoais.<br />**CA02 (Vinculação Opcional):** Dado que o cidadão possui conta opcional (ADR-013) e credencial CLM (ADR-014), quando reivindicar um protocolo ECO, então o descarte deve ser vinculado ao seu histórico privado sem expor identidade pública. | ÉTICA / FUNCIONAL |
| **RNF13** *(Carry-over Sprint 5)* | Backup Automatizado e Recuperação de Dados | Como administrador, quero rotinas automatizadas de backup e procedimento testado de restauração no PostgreSQL/PostGIS, para garantir RPO de 24h e RTO de 4h em caso de falha. | **CA01 (Rotina de Backup):** Dado o banco principal `ecocircuito`, quando o agendamento diário for executado, então um dump íntegro deve ser gerado e armazenado com log de sucesso.<br />**CA02 (Ensaio de Restauração):** Dado um arquivo de backup válido, quando o procedimento de restauração for executado em ambiente de teste, então os dados e o schema PostGIS devem ser recuperados integralmente dentro do RTO previsto. | NÃO-FUNCIONAL |
| **RNF10** | Cobertura de Testes Automatizados e Qualidade | Como desenvolvedor, quero aferir a cobertura automatizada de testes no backend e no frontend e validar os fluxos no banco principal atualizado, para atingir a meta mínima de 70% no domínio e evitar regressões. | **CA01 (Medição de Cobertura):** Dado o ambiente de CI ou local com `pytest-cov` e cobertura Vitest configurados, quando a suíte for executada, então o relatório deve comprovar cobertura ≥ 70% nas regras de negócio do domínio.<br />**CA02 (Alinhamento de Migrations):** Dado o ambiente de execução da aplicação, quando as migrations Alembic forem aplicadas, então o banco principal e o banco de testes devem estar sincronizados na mesma revisão. | NÃO-FUNCIONAL |
| **SE14** | Confiabilidade e Alerta de Dados Desatualizados | Como cidadão, quero visualizar quando as informações de um ponto estão desatualizadas e poder reportar divergências, para não perder a viagem até o local. | **CA01 (Sinalização Automática):** Dado que um ponto de coleta não recebe atualização há mais tempo que o prazo configurado, quando for exibido na busca ou detalhes, então a interface deve sinalizar claramente que os dados estão "possivelmente desatualizados" além de exibir `updatedAt`.<br />**CA02 (Reporte de Divergência):** Dado que o cidadão identifica horário, material ou status incorreto no ponto, quando enviar um reporte de divergência, então o responsável pelo ponto e o administrador devem receber notificação para correção. | ÉTICA |
| **SE03 / RF04 v2** *(Ampliação)* | Proteção contra Falsos Registros, Multimaterial e Conferência Presencial | Como responsável por ponto de coleta, quero registrar descartes multimateriais com cotas/unidades configuradas e confirmar entregas presencialmente, evitando abusos e registros falsos. | **CA01 (Limites e Cotas):** Dado um descarte com múltiplos materiais (ADR-015), quando o cidadão ou gestor registrar o envio, então o sistema deve validar as cotas e limites configurados.<br />**CA02 (Conferência Presencial):** Dado um protocolo pendente, quando o gestor realizar a conferência presencial no painel, então o status do descarte deve ser atualizado e o registro protegido contra envios automatizados repetidos. | ÉTICA / FUNCIONAL |
| **RF06 / SE15** *(Ampliação)* | Gestão de Solicitações e Sugestão Pública de Pontos | Como cidadão ou gestor, quero sugerir novos pontos de coleta e enviar solicitações administrativas de capacidade/horários, mantendo a aprovação controlada pelo administrador. | **CA01 (Sugestão em DRAFT):** Dado que um cidadão envia uma sugestão pública de novo ponto, quando um administrador aprovar a triagem inicial, então o ponto deve iniciar no status `DRAFT` até revisão final antes da publicação.<br />**CA02 (Solicitações de Gestor):** Dado um gestor autenticado, quando solicitar alteração de ponto ou capacidade ao administrador, então a solicitação deve ficar rastreável no painel administrativo. | FUNCIONAL / ÉTICA |
| **SE13 / SE06 / SE17 / SE20** *(Escopo de Evolução / Pendências)* | Verificação Documental, Contestação, Denúncia e Destinação Final | Como cidadão e responsável, quero fluxo documental de verificação, canal de contestação/denúncia com direito de resposta e comprovação da destinação final dos resíduos. | **CA01 (Contestação e Direito de Resposta):** Dado um registro contestado ou uma denúncia protocolada, quando estiver em apuração, então não deve ser exibido como confirmado e o responsável deve poder registrar resposta sem acessar a identidade do denunciante.<br />**CA02 (Destinação e Idoneidade):** Dado um ponto verificado, quando houver comprovação documental de licença ou destinação final, então o sistema deve exibi-la sem expor dados pessoais; na ausência, deve indicar que ainda não foi verificada. | ÉTICA |

### Planejamento da Sprint 6 - Planning Poker (Duração: 7 dias)

> **Critério de seleção:** Priorização dos *carry-overs* da Sprint 5 (`RF11` e `RNF13`), fechamento de pendências críticas identificadas na análise estática (`RNF10`, `SE14`, alinhamento de migrations e homologação ponta a ponta) e consolidação das ampliações já iniciadas no código (`SE03/RF04 v2`, `RF06/RF15`). A velocidade de ~58 SP da Sprint 5 não foi adotada como teto automático devido à duração reduzida de 7 dias da Sprint 6.

| ID da User Story | Nome / Tema | Prioridade | Story Point (Planning Poker) |
| :--- | :--- | :--- | :--- |
| **RF11 / SE24** | Privacidade no Registro e Vinculação Opcional (ECO + CLM) *(Carry-over)* | Essencial | **5** *(mantido da Sprint 5; validar alinhamento com protocolo ECO/CLM)* |
| **RNF13** | Backup Automatizado e Recuperação de Dados *(Carry-over)* | Essencial | **5** *(rotação automática, restauração ensaiada e validação RPO/RTO)* |
| **RNF10** | Cobertura de Testes (≥ 70%) e Alinhamento de Migrations | Essencial | **5** *(configuração de `pytest-cov`/Vitest coverage e sincronização Alembic)* |
| **SE14** | Confiabilidade e Alerta de Dados Desatualizados | Alta | **5** *(sinalização automática de dado antigo e reporte de divergência)* |
| **SE03 / RF04 v2** | Proteção contra Falsos Registros, Multimaterial e Conferência Presencial | Alta | **5** *(revisão documental + validação funcional dos limites e conferência)* |
| **RF06 / SE15** | Gestão de Solicitações e Sugestão Pública de Pontos (`DRAFT`) | Média | **3** *(formalização no backlog e validação do fluxo gestor → admin)* |
| **SE13 / SE06 / SE17 / SE20** | Verificação Documental, Contestação, Denúncia e Destinação | Média / Baixa *(Backlog futuro se exceder capacidade)* | **8** *(avaliar entrada parcial ou mover para backlog futuro conforme capacidade dos 7 dias)* |

#### 4. Sprint 6 – Consolidação do Backlog, Confiabilidade e Homologação

##### Meta (proposta)
Alinhar o Backlog oficial às evoluções já implementadas no repositório, concluir os *carry-overs* da Sprint 5 (`RF11` e `RNF13`), comprovar a cobertura de testes (`RNF10`), implementar os alertas de confiabilidade (`SE14`) e realizar a homologação funcional ponta a ponta em ambiente real.

##### Escopo planejado
A Sprint 6 foi planejada para **7 dias**, considerando a análise estática do repositório como linha de base e evitando comprometer automaticamente a velocidade da Sprint 5 (58 SP).

| Prioridade | Itens selecionados | Observação de partida (Análise Estática) |
| :--- | :--- | :--- |
| Essencial | RF11/SE24, RNF13, RNF10 | `RF11` e `RNF13` vieram da Sprint 5; `RNF10` exige medição real de cobertura (≥ 70%) |
| Alta | SE14, SE03 / RF04 v2 | `SE14` possuía apenas `updatedAt`; `RF04 v2` e `SE03` ampliados via ADR-015 |
| Média | RF06 / SE15 | Sugestão pública iniciando em `DRAFT` e solicitações gestor → admin |

##### Status por item *(Atualizado com base em `docs/evidencias/sprint6/evidencias-sprint6.md`)*

| ID | Item | SP | Evidência de entrega / homologação | Status |
| :--- | :--- | :---: | :--- | :--- |
| RF11 / SE24 | Privacidade no registro e vínculo ECO + CLM | 5 | Implementado sem `user_id`/IP em `disposal_records` (`backend/app/modules/registry/presentation/router.py`, migrations `0009` e `0010`, `frontend/src/features/registry/components/DisposalSection.tsx`, `CitizenHistoryPage.tsx`). Validado por 3 unitários em `backend/tests/unit/test_registry_and_education_domain_unit.py` (45/45 unitários Pytest aprovados) e 3 casos em `frontend/src/test/phase4_5_registry_and_education.test.tsx` e `security_and_ux.test.tsx` (71/71 Vitest aprovados com `fetch` mockado); 4 testes de integração em `test_phase4_5_registry_and_education.py` e `test_phase4_5_validation_claim_points.py`. Falta registro de homologação ponta a ponta em navegador real com backend ativo. | **Parcial** |
| RNF13 | Backup automatizado e restauração | 5 | Apenas transações ACID nativas, migrations Alembic (`0001`–`0011`) e volume Docker em `docker-compose.yml` (verificados também `backend/scripts/init-db.sh` e `.github/workflows/ci.yml`). Não existem script/agendamento diário de `pg_dump`, política de rotação, log de backup nem ensaio real de restauração (`pg_restore`) comprovando RPO 24h / RTO 4h. | **Pendente** |
| RNF10 | Cobertura ≥ 70% e migrations sincronizadas | 5 | Arquitetura modular verificada por AST (`backend/tests/unit/test_architecture_boundaries.py`), `ruff` (`0` erros), `mypy` (`0` erros em 88 arquivos), `tsc --noEmit` (`0` erros), `eslint` (`0` erros), 45 unitários Pytest (`7.59s`), 71 Vitest (`37.17s`), 29 testes de integração em `backend/tests/integration/` e `.github/workflows/ci.yml`. Porém `pytest-cov`/`coverage` e `@vitest/coverage-v8` não estão configurados (cobertura `%` não medida) e `ecocircuito`/`ecocircuito_test` estavam inacessíveis com Docker parado para confirmar sincronização ao vivo em `0011_p45_items_units_limits`. | **Parcial** |
| SE14 | Alerta de dado desatualizado e reporte | 5 | Exibe apenas a data `updatedAt` em `frontend/src/features/search/components/CollectionPointDetailsModal.tsx` e `CollectionPointCard.tsx`. Busca estática em `backend/app/` e `frontend/src/` confirmou ausência de regra/sinalização para dados *"possivelmente desatualizadas"* (CA01) e ausência de fluxo/endpoint de reporte de divergências pelo cidadão (CA02). | **Parcial** |
| SE03 / RF04 v2 | Conferência presencial, cotas e anti-abuso | 5 | Implementado em `backend/app/modules/registry/` (migrations `0010` e `0011`, multimaterial em `disposal_items`, `UNIT` com `"Não sei o peso"`, cotas em `America/Recife`, sessão anônima via cookie HMAC e conferência presencial `MANAGER_IN_PERSON`), `ManagerDisposalPanel.tsx` e `AdminDisposalLimitsPanel.tsx`. Validado por 6 unitários em `test_registry_and_education_domain_unit.py` e 6 casos Vitest (`phase4_final_refinement.test.tsx`, `phase4_5_registry_and_education.test.tsx`); 5 testes de integração em arquivo (`test_phase4_5_validation_claim_points.py` e `test_phase4_final_refinement.py`). Falta homologação ponta a ponta em ambiente ativo. | **Parcial** |
| RF06 / SE15 | Sugestões (`DRAFT`) e solicitações ao admin | 3 | Implementado em `backend/app/modules/search/presentation/router.py`, `capacity/presentation/router.py` (migrations `0004`, `0006`, `0007`), `PointSuggestionModal.tsx`, `AdminSuggestionsPanel.tsx`, `ManagerRequestsSection.tsx` e `AdminRequestsPanel.tsx`. Validado por 2 unitários (`test_search_domain_unit.py`, `test_capacity_domain_unit.py`) e casos Vitest (`routing_and_pages.test.tsx`, `capacity_dashboards.test.tsx`, `phase3_search_and_suggestions.test.tsx`); 3 testes de integração em `test_phase2_point_requests.py` (atualizado no commit `77137e7`) e `test_phase3_search_and_suggestions.py`. Faltam levantamento admin de regiões sem cobertura (`SE15`) e homologação ponta a ponta em navegador real. | **Parcial** |

##### Situação da Qualidade e Testes
* **Evidências consolidadas em:** `docs/evidencias/sprint6/evidencias-sprint6.md`.
* **Backend (executado em 2026-12-09):** `pytest tests/unit -v` → **45 casos unitários Pytest aprovados** (7 arquivos em `backend/tests/unit/`, `7.59s`, sem acesso ao banco); `ruff check app tests alembic` → **0 erros**; `mypy app` → **0 erros em 88 arquivos**. Em `backend/tests/integration/` há **29 funções `def test_*`** em 8 arquivos contra `ecocircuito_test` (não reexecutadas nesta sessão com Docker inativo e preservação dos dados). Pipeline CI em `.github/workflows/ci.yml`.
* **Frontend (executado em 2026-12-09):** `npm run typecheck` e `npm run lint` → **0 erros**; `npm test -- --run --reporter=verbose` → **71 testes Vitest aprovados** em 10 arquivos de `frontend/src/test/` (`37.17s`, `jsdom` com `fetch` mockado via `vi.spyOn`).
* **Cobertura percentual e bancos:** Percentual de cobertura **não medido** (`pytest-cov` / `coverage` ausentes em `backend/pyproject.toml` e `@vitest/coverage-v8` ausente em `frontend/package.json`). Leitura ao vivo de `public.alembic_version` em `ecocircuito` e `ecocircuito_test` bloqueada nesta sessão porque o Docker Desktop estava parado (`0011_p45_items_units_limits` é a revisão mais recente no código).

##### Pendências remanescentes
* **Cobertura percentual (`RNF10`):** instalar e configurar `pytest-cov` e `@vitest/coverage-v8` para comprovar numericamente a meta `≥ 70%` no domínio.
* **Alinhamento de migrations (`RNF10`):** iniciar o Docker Desktop e verificar/sincronizar `ecocircuito` e `ecocircuito_test` na revisão `0011_p45_items_units_limits`.
* **Backup automatizado e restauração (`RNF13`):** criar rotina automática diária (`pg_dump` com rotação e logs) e executar ensaio documentado de `pg_restore` em ambiente de teste comprovando RPO 24h / RTO 4h.
* **Confiabilidade e reporte (`SE14`) e cobertura territorial admin (`SE15`):** implementar alerta automático *"possivelmente desatualizadas"*, fluxo de reporte de divergências pelo cidadão e levantamento administrativo de regiões sem cobertura.
* **Homologação ponta a ponta real:** executar e registrar fluxo completo em navegador real contra API + PostgreSQL/PostGIS ativos (não apenas mocks Vitest ou `ecocircuito_test`).
* **Itens de evolução / backlog futuro:** verificação documental de licenças (`SE13`), contestação formal (`SE06`), canal de denúncia com direito de resposta (`SE17`), comprovação de destinação final (`SE20`), validação empírica com usuários/especialistas (`SE22`) e testes de carga/desempenho (`RNF02`/`RNF14`).

##### Roteiro de demonstração
1. **Fluxo cidadão completo (Busca e Educação):** Buscar ponto com filtro por material, verificar selo/data de atualização (`SE14`) e consultar orientações ambientais.
2. **Registro anônimo e vínculo opcional (`RF11 / SE24`):** Registrar descarte multimaterial gerando protocolo ECO sem login e vincular opcionalmente via credencial CLM.
3. **Painel do gestor e conferência presencial (`RF06` e `RF04 v2`):** Atualizar capacidade, conferir protocolo presencialmente e enviar solicitação ao administrador.
4. **Painel administrativo (`SE15` e módulo de pontuação):** Revisar sugestão pública de ponto (`DRAFT`), gerenciar horários/limites e demonstrar o estado do módulo de pontuação (inativo por padrão, se aplicável).
5. **Recuperação de dados (`RNF13`):** Apresentar evidência do backup automatizado e do ensaio de restauração.

#### 4. Sprint 6 – Alinhamento, Qualidade e Encerramento do Ciclo

##### O que funcionou bem
* **Diagnóstico por análise estática antes do planejamento.** O levantamento comparando código, migrations, testes e `Backlog/` evitou retrabalho e expôs funcionalidades já implementadas (ADRs 013, 014 e 015) que não constavam nas User Stories.
* **Cautela na definição de escopo.** Reconhecer que a velocidade da Sprint 5 (58 SP) não deveria ser replicada automaticamente em uma sprint de 7 dias reduziu o risco de supercomprometimento.
* **Distinção entre implementação e homologação.** Ficou claro para o time que testes isolados com banco de teste (`ecocircuito_test`) ou mocks de frontend não substituem o ensaio funcional ponta a ponta.
* *[Adicionar outros pontos positivos observados pelo time durante os 7 dias da Sprint 6].*

##### O que não funcionou ou merece atenção
1. **Descompasso entre código e documentação.** Evoluções importantes (conta opcional, ECO + CLM, multimaterial, pontuação e sugestões) surgiram no código e nas ADRs sem atualização simultânea em `UserStories.md` e `PlaningPoker.md`.
2. **Lacunas de verificação de RNFs.** A ausência inicial de medição de cobertura (`pytest-cov` / Vitest coverage), de testes automatizados em navegadores reais (`RNF11`) e de ensaio de backup/restore (`RNF13`) dificultou a comprovação objetiva das metas da v3.
3. **Divergência de ambiente local.** A diferença de versão Alembic entre o banco de testes (`0011`) e o banco principal (`0001`) mostrou risco operacional em testes manuais.
4. **Limitações funcionais remanescentes.** Pendências como fluxo documental de licenças (`SE13`), contestação formal (`SE06`), denúncias com direito de resposta (`SE17`), comprovação de destinação final (`SE20`) e validação empírica com usuários/especialistas (`SE22`) exigem atenção contínua.
5. *[Registrar eventuais impedimentos ocorridos durante a execução da Sprint 6].*

##### Ações

| # | Ação | Métrica de sucesso |
| :--- | :--- | :--- |
| 6.1 | Manter `UserStories.md` e `PlaningPoker.md` sincronizados a cada nova ADR ou PR de funcionalidade | 100% das PRs com referência a ID oficial do Backlog |
| 6.2 | Exigir relatório de cobertura (`pytest-cov` e Vitest) e revisão de migrations igualada entre `ecocircuito` e `ecocircuito_test` antes da Review | Cobertura ≥ 70% registrada no CI e bancos na mesma revisão Alembic |
| 6.3 | Executar checklist de homologação ponta a ponta em ambiente ativo (não apenas mocks) antes de marcar item como concluído | Ata da Review com evidência de execução real |
| 6.4 | Planejar em ciclo futuro a validação empírica com as personas e especialistas ambientais (`SE22`) | Sessão de validação registrada no repositório |
