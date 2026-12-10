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
