# EcoCircuito – Sprint Retrospective (Sprints 3, 4, 5, 5.1 e 6)

## 1. Sprint 3 – Requisitos e cenários BDD

### O que funcionou bem

* **Derivar histórias da v2 a partir dos cenários BDD.** Escrever primeiro a situação do usuário (na rua, no sol, diante da bateria estufada) deu contexto claro para os critérios de aceitação.
* **Mapear cada cenário para um RF.** Isso deixou explícito como cada cena se relaciona com o backlog.

### O que não funcionou

1. **Renumerar os códigos na v2 gerou colisão com a v1.** RF01, RF02, RF04, RF05 e RF07 passaram a ter dois significados no mesmo documento.
2. **Histórias da v1 sumiram sem decisão registrada.** Histórico de descartes (RF04 v1), escolha entre reutilização/doação/reparo/reciclagem (RF05 v1) e rotas no mapa (RF07 v1) deixaram de aparecer sem registro de adiamento ou descarte.
3. **Critérios dos RNFs sem meta verificável.** Dos 14 RNFs, 11 ficaram só com adjetivos ("simples", "rápido", "consistente").
4. **Origem não informada nas histórias.** A coluna Fonte diz "IA", "Time" ou "AMBOS", mas não liga as histórias às entrevistas com as personas.

### Ações

| \# | Ação | Métrica de sucesso |
| --- | --- | --- |
| 3.1 | Manter um código único por história e nunca reutilizar códigos | Zero IDs duplicados entre versões |
| 3.2 | Registrar a decisão (adiado, descartado ou absorvido) quando um item sair do escopo | 100% dos itens da v1 rastreados |
| 3.3 | Escrever metas mensuráveis nos RNFs (tempo, taxa, percentual) | Nenhum RNF novo sem métrica |

---

## 2. Sprint 4 – Refinamento (v3) e arquitetura

### O que funcionou bem

* **Consolidar 14 RNFs em 7 histórias.** Reduziu repetição e agrupou temas próximos, como usabilidade e acessibilidade (RNF06) e desempenho e escalabilidade (RNF14).
* **Explicitar metas técnicas.** Definir WCAG 2.1 AA, TTFB abaixo de 800 ms, 1.000 usuários simultâneos, RPO de 24 h, RTO de 4 h e cobertura de 70% deu referência objetiva para a arquitetura.
* **Amarrar cada história a um serviço no diagrama.** Facilitou dividir responsabilidades por módulo.

### O que não funcionou

1. **Coluna de critérios de aceitação ficou vazia nas 10 histórias da v3.** As metas ficaram só no texto do detalhamento.
2. **Códigos éticos trocados.** SE10 e SE23 foram usados com o conteúdo de SE24 e uma mistura de SE23 com RF07.
3. **RNF12 ficou sem história refinada.** A confiabilidade das informações (SE14) saiu do radar da Sprint 4.
4. **Metas técnicas sem validação de esforço ou custo.** OAuth 2.0, AES-256, SLA de 99,5% e três bancos separados eram pesados para o escopo.

### Ações

| \# | Ação | Métrica de sucesso |
| --- | --- | --- |
| 4.1 | Não aprovar história refinada com critérios de aceitação em branco | 100% das histórias refinadas com CA |
| 4.2 | Conferir os códigos do catálogo ético antes de publicar | Zero divergência de código SE |
| 4.3 | Validar viabilidade técnica das metas antes de fechar a sprint | Revisão técnica registrada antes do Planning |

---

## 3. Sprint 5 e Sprint 5.1 – Núcleo do MVP e TDD

### O que funcionou bem

* **Priorizar pelo valor do cliente.** Todos os 50 pontos essenciais (100%) e o item desejável de educação ambiental (3 pontos) foram concluídos.
* **Escrever critérios em formato Dado, Quando, Então na v4.** Os 11 critérios das 6 histórias essenciais são verificáveis e orientaram a demonstração.
* **Simplificar a arquitetura para monólito modular.** Trocar microsserviços por módulos em Clean Architecture reduziu complexidade operacional e manteve a separação entre busca, capacidade e segurança.
* **Protótipo de tela coerente com as prioridades.** A interface já reúne busca, faixas de capacidade, guia de descarte e registro rápido.

### O que não funcionou

1. **Os 4 itens não essenciais da Sprint 5 ficaram sem critérios na v4.** RF04, RF03, RF05 e RNF13 (18 pontos) entraram na sprint sem critério testável. Dois deles (RF05 e RNF13, 10 pontos) não foram concluídos.
2. **O feedback das entrevistas ainda não entrou no backlog.** As três personas apontaram necessidades importantes sobre o protótipo (selo de verificação, apagar dados do aparelho, comprovante, data de atualização, funcionamento offline, controle de falsos registros) que não aparecem nas histórias das Sprints 3 a 5.1.
3. **Lacunas no protótipo de tela frente às histórias e ao feedback:**
   * **Acessibilidade (RF02 / RNF06).** Texto secundário em cinza claro (`#9e9e9e` e `#6c757d`) tem baixo contraste sobre fundo claro, rótulos de status usam 10–11 px e não há botão visível para o modo de alto contraste.
   * **Proximidade (RF07).** Os cartões mostram "5 km de distância" como número fixo, mesmo quando o filtro diz "Até 10 km" e a localização está desligada.
   * **Transparência (RF02 / SE14).** Falta a data da última atualização nos pontos.
   * **Educação (RF03 / SE22).** Faltam a fonte ou validação por especialista e o alerta de segurança para baterias estufadas.
   * **Privacidade (RF05).** O protótipo não mostra o protocolo ou comprovante anônimo que permite consultar ou contestar o registro depois (SE06).
4. **Diagrama UML desatualizado em relação ao código.** Registry e Content ficaram fora do diagrama, os IDs antigos (RF08, RF09, RF10) não foram atualizados e o fallback SQLite contraria o PostGIS necessário para consultas espaciais.
5. **Testes e cobertura sem evidência no repositório.** Os arquivos de teste TDD e o relatório de cobertura (meta de 70% no RNF10) não foram anexados aos artefatos.

### Ações

| \# | Ação | Métrica de sucesso |
| --- | --- | --- |
| 5.1 | Escrever critérios Dado, Quando, Então para todos os itens da Sprint 6 antes de iniciar o desenvolvimento, começando por RF05 e RNF13 | 100% dos itens da Sprint 6 com CA antes do início |
| 5.2 | Incorporar os itens de alta prioridade do feedback das personas ao backlog da Sprint 6 (SE13, SE14, SE18, SE22, SE03) | 5 itens do feedback priorizados no Planning 6 |
| 5.3 | Corrigir contraste, tamanho de fonte, botão de alto contraste, data de atualização e distância dinâmica no protótipo e na interface | Checklist de acessibilidade e UI aprovado |
| 5.4 | Atualizar o UML com os módulos Registry e Content, os IDs vigentes e a decisão sobre PostGIS | Diagrama revisado no repositório |
| 5.5 | Versionar a suíte de testes e publicar o relatório de cobertura no repositório | Cobertura de domínio ≥ 70% registrada |

## 1. Checklist de Aceite (Definition of Done - DoD) por User Story

### RF07 — Imparcial no Mapa (13 Story Points | Ética)
*Critérios de Aceitação: CA01 (Filtro e Ordenação Neutra), CA02 (Sem Resultados Compatíveis)*

* **Critérios Funcionais e de Aceitação:**
  * [x] **CA01:** Filtra pontos compatíveis por tipo de resíduo e ordena estritamente por critérios objetivos (capacidade disponível e menor distância geográfica via PostGIS `ST_DistanceSphere`), sem privilégio comercial (`search/infrastructure/repositories.py`).
  * [x] **CA02:** Quando não há pontos compatíveis no raio/filtro selecionado, exibe mensagem informativa clara e oferece ajustes de busca sem inventar pontos fictícios (`CollectionPointsSection.tsx`).
* **Qualidade Técnica e TDD:**
  * [x] Testes unitários implementados e aprovados (`test_search_domain_unit.py`).
  * [x] Testes de integração em PostgreSQL/PostGIS real aprovados (`test_geospatial_search_rio_tinto_postgis_ordering_filters_and_privacy`).
  * [x] Testes de interface (Vitest + RTL) aprovados (`phase3_search_and_suggestions.test.tsx`, `security_and_ux.test.tsx`).
  * [x] Lint e tipagem estrita aprovados (`ruff`, `mypy --strict`, `tsc`, `eslint`).
  * [ ] Relatório percentual de cobertura (`pytest-cov` / `@vitest/coverage-v8`) gerado e validado ≥ 70%.
* **Homologação e Entrega:**
  * [x] Implementado e validado na Sprint 5 / 5.1 (`Status: Concluída (DONE)` no Backlog).
  * [ ] Evidência formal de execução manual E2E registrada em navegador real conectado ao banco principal sincronizado (`0011`).

---

### RF06 — Gerenciamento de Capacidade (8 Story Points | Funcional)
*Critérios de Aceitação: CA01 (Atualização para Lotado e Redirecionamento), CA02 (Valor Inválido)*

* **Critérios Funcionais e de Aceitação:**
  * [x] **CA01:** Atualização do volume de armazenamento altera imediatamente o status para `"Lotado"` (100%) e reflete na busca pública, priorizando outros pontos disponíveis na região (`capacity/application/use_cases.py` + evento outbox).
  * [x] **CA02:** Valores negativos ou inválidos são bloqueados e rejeitados com mensagem de erro (`test_capacity_validation_rejects_invalid_numbers_zero_and_negatives`).
* **Qualidade Técnica e TDD:**
  * [x] Testes unitários implementados e aprovados (`test_capacity_domain_unit.py` — 6 testes).
  * [x] Testes de integração com concorrência e bloqueio rígido aprovados (`test_phase2_capacity.py`).
  * [x] Testes de frontend do painel do gestor aprovados (`capacity_dashboards.test.tsx` — `ManagerDashboard` e `PointCapacityEditor`).
  * [x] Lint e tipagem estrita aprovados (`ruff`, `mypy --strict`, `tsc`, `eslint`).
  * [ ] Relatório percentual de cobertura (`pytest-cov` / `@vitest/coverage-v8`) gerado e validado ≥ 70%.
* **Homologação e Entrega:**
  * [x] Implementado e validado na Sprint 5 / 5.1 (`Status: Concluída (DONE)` no Backlog).
  * [ ] Evidência formal de execução manual E2E registrada em navegador real conectado ao banco principal sincronizado (`0011`).

---

### RF01 — Consulta de Materiais Aceitos (5 Story Points | Funcional)
*Critérios de Aceitação: CA01 (Exibição de Listas Compatíveis e Incompatíveis), CA02 (Ponto Inexistente)*

* **Critérios Funcionais e de Aceitação:**
  * [x] **CA01:** Ao consultar os detalhes de um ponto de coleta, o modal/painel exibe separadamente os materiais aceitos cadastrados para o estabelecimento (`CollectionPointDetailsModal.tsx`, `CollectionPointCard.tsx`).
  * [x] **CA02:** Consulta a identificador de ponto inexistente/inválido retorna erro controlado (`404` / not found) sem expor detalhes internos.
* **Qualidade Técnica e TDD:**
  * [x] Testes unitários e de integração aprovados (`test_phase3_search_and_suggestions.py`).
  * [x] Testes de frontend e regressão do catálogo de materiais aprovados (`materials_loop_regression.test.tsx` — 6 testes).
  * [x] Lint e tipagem estrita aprovados (`ruff`, `mypy --strict`, `tsc`, `eslint`).
  * [ ] Relatório percentual de cobertura (`pytest-cov` / `@vitest/coverage-v8`) gerado e validado ≥ 70%.
* **Homologação e Entrega:**
  * [x] Implementado e validado na Sprint 5 / 5.1 (`Status: Concluída (DONE)` no Backlog).
  * [ ] Evidência formal de execução manual E2E registrada em navegador real conectado ao banco principal sincronizado (`0011`).

---

### RNF03 — Segurança das Senhas e Controle de Acesso (8 Story Points | Não-Funcional)
*Critérios de Aceitação: CA01 (Armazenamento Seguro e Login Válido), CA02 (Bloqueio de Acesso Não Autorizado)*

* **Critérios Funcionais e de Aceitação:**
  * [x] **CA01:** Senhas armazenadas com hash **Argon2id** com salt dinâmico (`auth/infrastructure/security.py`), nunca em texto puro; login válido emite token JWT e cookies seguros (`HttpOnly` / CSRF).
  * [x] **CA02:** Rotas privadas (`/gestor`, `/admin` e endpoints de gestão de capacidade) bloqueiam acesso anônimo ou de perfil `CITIZEN` via RBAC (`ProtectedRoute.tsx` e `auth/presentation/dependencies.py`).
* **Qualidade Técnica e TDD:**
  * [x] Testes unitários de segurança aprovados (`test_auth_security_unit.py` — 9 testes cobrindo Argon2id, JWT, expiração, CSRF e rate limit).
  * [x] Testes de integração de autenticação, rotação de refresh token e RBAC aprovados (`test_phase1_auth.py` — 8 testes).
  * [x] Testes de integração frontend aprovados (`auth_integration.test.tsx`, `routing_and_pages.test.tsx`, `client.test.ts`).
  * [x] Lint e tipagem estrita aprovados (`ruff`, `mypy --strict`, `tsc`, `eslint`).
  * [ ] Relatório percentual de cobertura (`pytest-cov` / `@vitest/coverage-v8`) gerado e validado ≥ 70%.
* **Homologação e Entrega:**
  * [x] Implementado e validado na Sprint 5 / 5.1 (`Status: Concluída (DONE)` no Backlog).
  * [ ] Evidência formal de execução manual E2E registrada em navegador real conectado ao banco principal sincronizado (`0011`).

---

### RF02 — Acessibilidade e Desempenho (8 Story Points | Não-Funcional)
*Critérios de Aceitação: CA01 (Ativação do Modo Alto Contraste), CA02 (Carregamento Leve)*

* **Critérios Funcionais e de Aceitação:**
  * [x] **CA01:** Modo `"Alto Contraste"` (`ContrastToggle.tsx`, `data-contrast="high"`, tokens WCAG 2.1 AA ≥ 4.5:1 em `tokens.css`) e modais acessíveis (`AccessibleModal.tsx` com fechamento via `Escape` e atributos ARIA) implementados.
  * [x] **CA02:** Carregamento leve otimizado com deduplicação de chamadas de catálogo (`materialsCatalogStore.ts`) e fallback honesto sem travamento em conexões instáveis.
* **Qualidade Técnica e TDD:**
  * [x] Testes automatizados de contraste WCAG 2.1 AA e atributos ARIA aprovados (`App.test.tsx`, `security_and_ux.test.tsx`).
  * [x] Lint e tipagem estrita aprovados (`tsc`, `eslint`).
  * [ ] Medição formal de tempo de carregamento (< 3s em 3G/4G) e peso de bundle documentada.
* **Homologação e Entrega:**
  * [x] Implementado e validado na Sprint 5 / 5.1 (`Status: Concluída (DONE)` no Backlog).
  * [ ] Evidência formal de execução manual E2E registrada em navegador real conectado ao banco principal sincronizado (`0011`).

---

### RNF05 — Responsividade (8 Story Points | Não-Funcional)
*Critérios de Aceitação: CA01 (Adaptação Mobile-First sem Rolagem Horizontal)*

* **Critérios Funcionais e de Aceitação:**
  * [x] **CA01:** Layout construído em abordagem Mobile-First (Tailwind CSS + tokens responsivos) adaptando-se de `320px` a `1920px` sem rolagem horizontal (`WorkspaceLayout.tsx`, `Header.tsx`, `CollectionPointsSection.tsx`).
* **Qualidade Técnica e TDD:**
  * [x] Testes de renderização e layout de páginas aprovados (`routing_and_pages.test.tsx`, `App.test.tsx`).
  * [x] Lint e tipagem estrita aprovados (`tsc`, `eslint`).
* **Homologação e Entrega:**
  * [x] Implementado e validado na Sprint 5 / 5.1 (`Status: Concluída (DONE)` no Backlog).
  * [ ] Evidência formal de inspeção visual multi-viewport (`320px` e `1920px`) e cross-browser (Chrome, Firefox, Edge, Safari) registrada em ata E2E.

---

## 2. Roteiro de Testes de Aceitação (User Stories v4 — Sprint 5.1)

| Caso de Teste | História / CA | Passo a Passo (Ação) | Resultado Esperado | Status |
| :--- | :---: | :--- | :--- | :---: |
| **CTA-01** | RF07 (CA01) | Acessar a busca pública e filtrar pontos por um material específico (ex.: `Computadores`). | Exibe apenas pontos compatíveis ordenados objetivamente por disponibilidade de capacidade e menor distância. | [x] Automatizado *(Pendente E2E)* |
| **CTA-02** | RF07 (CA02) | Filtrar por um material sem pontos compatíveis no raio atual. | Exibe mensagem clara de ausência de resultados e opções para ampliar o raio ou trocar a cidade, sem dados fictícios. | [x] Automatizado *(Pendente E2E)* |
| **CTA-03** | RF06 (CA01) | Como `POINT_MANAGER`, atualizar a capacidade de um ponto para 100% no `ManagerDashboard`. | Status muda imediatamente para `"Lotado"` e a busca pública passa a priorizar pontos alternativos disponíveis. | [x] Automatizado *(Pendente E2E)* |
| **CTA-04** | RF06 (CA02) | Tentar enviar um valor de volume negativo ou acima do limite rígido no painel de capacidade. | Sistema rejeita a operação e exibe mensagem de erro sem persistir alteração inválida. | [x] Automatizado *(Pendente E2E)* |
| **CTA-05** | RF01 (CA01/02) | Abrir os detalhes de um ponto válido na busca e, em seguida, consultar um ID inexistente na API. | Ponto válido exibe materiais aceitos; ID inexistente retorna erro `404` controlado. | [x] Automatizado *(Pendente E2E)* |
| **CTA-06** | RNF03 (CA01/02) | Autenticar com credenciais válidas de gestor e tentar acessar `/admin` ou `/gestor` sem token ou como `CITIZEN`. | Login válido libera painel via JWT/cookie seguro; acessos não autorizados são bloqueados (401/403). | [x] Automatizado *(Pendente E2E)* |
| **CTA-07** | RF02 (CA01) | Acionar o botão `"Alto Contraste"` no cabeçalho da aplicação. | Paleta de alto contraste (`data-contrast="high"`, razão ≥ 4.5:1) é aplicada mantendo textos e botões legíveis. | [x] Automatizado *(Pendente E2E)* |
| **CTA-08** | RNF05 (CA01) | Redimensionar a viewport para `320px` (mobile) e `1920px` (desktop). | Todos os cartões, modais e formulários ajustam-se sem rolagem horizontal ou quebra de layout. | [x] Automatizado *(Pendente E2E)* |

---

## 4. Sprint 6 – Alinhamento, Qualidade e Encerramento do Ciclo

### O que funcionou bem

* **Diagnóstico por análise estática antes do planejamento.** O levantamento comparando código, migrations, testes e `Backlog/` evitou retrabalho e expôs funcionalidades já implementadas (ADRs 013, 014 e 015) que não constavam nas User Stories.
* **Cautela na definição de escopo.** Reconhecer que a velocidade da Sprint 5 (58 SP) não deveria ser replicada automaticamente em uma sprint de 7 dias reduziu o risco de supercomprometimento.
* **Distinção entre implementação e homologação.** Ficou claro para o time que testes isolados com banco de teste (`ecocircuito_test`) ou mocks de frontend não substituem o ensaio funcional ponta a ponta.
* **Rastreabilidade de testes e qualidade estática.** A suíte de 45 testes unitários no backend, 29 de integração em PostgreSQL/PostGIS real e 71 no frontend, somada a `Ruff`, `mypy --strict`, `ESLint` e `tsc` sem erros, garantiu estabilidade durante os ajustes finais.

### O que não funcionou ou merece atenção

1. **Descompasso entre código e documentação.** Evoluções importantes (conta opcional, ECO + CLM, multimaterial, pontuação e sugestões) surgiram no código e nas ADRs sem atualização simultânea em `UserStories.md` e `PlaningPoker.md`.
2. **Lacunas de verificação de RNFs.** A ausência inicial de medição de cobertura (`pytest-cov` / Vitest coverage), de testes automatizados em navegadores reais (`RNF11`) e de ensaio de backup/restore (`RNF13`) dificultou a comprovação objetiva das metas da v3.
3. **Divergência de ambiente local.** A diferença de versão Alembic entre o banco de testes (`0011`) e o banco principal (`0001`) mostrou risco operacional em testes manuais.
4. **Limitações funcionais remanescentes.** Pendências como fluxo documental de licenças (`SE13`), contestação formal (`SE06`), denúncias com direito de resposta (`SE17`), comprovação de destinação final (`SE20`) e validação empírica com usuários/especialistas (`SE22`) exigem atenção contínua.
5. **Tempo reduzido da Sprint 6 (7 dias).** O prazo curto restringiu a implementação completa das rotinas operacionais de backup automatizado (`RNF13`) e do fluxo completo de reporte de divergências (`SE14`).

### Ações

| \# | Ação | Métrica de sucesso |
| :--- | :--- | :--- |
| 6.1 | Manter `UserStories.md` e `PlaningPoker.md` sincronizados a cada nova ADR ou PR de funcionalidade | 100% das PRs com referência a ID oficial do Backlog |
| 6.2 | Exigir relatório de cobertura (`pytest-cov` e Vitest) e revisão de migrations igualada entre `ecocircuito` e `ecocircuito_test` antes da Review | Cobertura ≥ 70% registrada no CI e bancos na mesma revisão Alembic |
| 6.3 | Executar checklist de homologação ponta a ponta em ambiente ativo (não apenas mocks) antes de marcar item como concluído | Ata da Review com evidência de execução real |
| 6.4 | Planejar em ciclo futuro a validação empírica com as personas e especialistas ambientais (`SE22`) | Sessão de validação registrada no repositório |
