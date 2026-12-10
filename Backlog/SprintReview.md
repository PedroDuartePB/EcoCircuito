# EcoCircuito – Sprint Review (Sprints 3, 4, 5 e 5.1)

## 1. Sprint 3 – Requisitos não funcionais e cenários BDD

### Meta (proposta)

Especificar os requisitos não funcionais do EcoCircuito e transformar os cenários de uso (BDD) em histórias funcionais mais objetivas.

### Entregas

| Entrega | Evidência nos artefatos | Observação de qualidade |
| --- | --- | --- |
| Histórias não funcionais RNF01 a RNF14 | 14 histórias com detalhamento e critérios de aceitação, todas com fonte IA | Só 3 têm meta numérica (RNF01: 80% de sucesso em testes, RNF02: 3 segundos, RNF12: 90% das informações corretas). Os demais critérios são qualitativos |
| 7 cenários BDD | Cenários narrativos em formato Dado, Quando, Então: acessibilidade, busca no mapa, consulta de materiais, limite de capacidade, manuseio de resíduos, privacidade no registro e registro de descarte | Cada cenário aponta para um RF. Há erros de digitação nos títulos (Acessiblidade, Refente) |
| US Funcionais v2 | 7 histórias derivadas dos cenários, com critérios de aceitação | Os IDs foram renumerados e colidem com os da v1 (ver abaixo) |

**Colisão de IDs introduzida na v2.** O mesmo código passou a designar histórias diferentes:

| ID | v1 | v2 |
| --- | --- | --- |
| RF01 | Busca com Filtros | Consulta de Materiais Aceitos |
| RF02 | Detalhes do Ponto de Coleta | Acessibilidade e Desempenho |
| RF04 | Histórico de Descartes | Registro e Confirmação de Descarte |
| RF05 | Opção de Descarte | Privacidade no Registro de Descarte |
| RF07 | Rotas no Mapa | Imparcial no Mapa |

**Escopo da v1 que não reaparece.** Histórico de Descartes, Opção de Descarte e Rotas no Mapa não aparecem na v2, na v3, na v4 nem no Planning Poker. Não há decisão registrada sobre se foram adiados ou descartados.

### Demonstração sugerida

Percorrer um cenário BDD completo, do cenário até a história v2 e os requisitos não funcionais relacionados. Por exemplo: cenário Acessibilidade, RF02 da v2, RNF02 e RNF06.

---

## 2. Sprint 4 – Refinamento das histórias (v3) e arquitetura inicial

### Meta (proposta)

Refinar as histórias mais importantes do MVP com requisitos técnicos verificáveis e definir uma arquitetura-alvo.

### Entregas

| Entrega | Evidência nos artefatos | Observação de qualidade |
| --- | --- | --- |
| User Stories v3 (Refinação Sprint 4) | 10 histórias: 1 funcional (RF06), 2 éticas (SE10, SE23), 6 não funcionais e 1 ética/não funcional (RNF09) | A coluna de critérios de aceitação está vazia nas 10 |
| Consolidação dos RNFs | Os 14 RNFs da Sprint 3 viraram 7 histórias: RNF01 e RNF06, RNF02 e RNF14, RNF03 e RNF04, RNF05 e RNF11, RNF07 e RNF13, RNF08 e RNF09, RNF10 | O RNF12 (Confiabilidade das Informações) ficou sem história refinada |
| Metas técnicas | WCAG 2.1 AA, TTFB abaixo de 800 ms, 1.000 usuários simultâneos, JWT/OAuth 2.0, bcrypt ou Argon2, mobile-first de 320 a 1920 px, SLA de 99,5%, RPO de 24 h, RTO de 4 h, cobertura de testes de 70%, ACID e AES-256 | Metas ambiciosas, sem estimativa de esforço nem teste de viabilidade |
| Arquitetura em microsserviços (SeedBase) | App React Native, Gateway/BFF, quatro serviços (Search, Capacity, Registry, Content), três bancos e broker de eventos | A v3 aceita microsserviços **ou** Clean Architecture se monolítico. A decisão ficou em aberto |

**Observação de rastreabilidade.** Na v3, a história de privacidade no registro aparece como SE10 e a de mapa imparcial como SE23. No catálogo de histórias éticas, SE10 é Minimização e Retenção da Localização, e a privacidade do registro é a SE24. Na Sprint 5, essas histórias passaram a usar os códigos RF05 e RF07 (ver seção 3).

### Demonstração sugerida

Mostrar como cada história da v3 se liga a um serviço ou módulo do desenho. Por exemplo: RF06 e CapacityService, SE23 e SearchService, RNF04 e Gateway.

---

## 3. Sprint 5 e Sprint 5.1 (TDD) – Núcleo do MVP

### Meta (proposta)

Entregar o núcleo do MVP: o cidadão encontra pontos no mapa com filtro por material e ordenação imparcial, o responsável atualiza a capacidade e o mapa reflete a mudança, sobre uma base segura e com interface responsiva e acessível. Os itens essenciais seguem desenvolvimento orientado a testes (TDD), com critérios de aceitação escritos em formato Dado, Quando, Então.

### Escopo planejado

A Sprint 5 tinha **10 itens e 68 story points**: 50 essenciais (74%), 15 importantes e 3 desejáveis. O Planning Poker passou a usar os IDs da v2, os mesmos da v4.

| Prioridade do cliente | Itens | Story points |
| --- | --- | --- |
| Essencial | RF07, RF06, RF02, RF01, RNF03, RNF05 | 50 |
| Importante | RF05, RF04, RNF13 | 15 |
| Desejável | RF03 | 3 |

### Refinamento (User Stories v4) e TDD (Sprint 5.1)

A v4 traz **11 critérios de aceitação em formato testável para 6 histórias**, exatamente os 6 itens essenciais (50 pontos). Cada história tem um critério de caminho principal (CA01) e, em cinco delas, um critério de caminho de erro (CA02).

| História v4 | Tipo na v4 | Critérios | Lacunas observadas |
| --- | --- | --- | --- |
| RF07 Imparcial no Mapa | Ética | CA01 filtro e ordenação neutra, CA02 sem resultados compatíveis | Não define desempate entre capacidade e distância |
| RF06 Gerenciamento de Capacidade | Funcional | CA01 lotado a 100% e redirecionamento, CA02 volume negativo | Faltam o estado perto do limite, o alerta ao responsável, a data e hora da última atualização e o volume acima da capacidade |
| RF01 Consulta de Materiais Aceitos | Funcional | CA01 listas de aceitos e não aceitos, CA02 ponto inexistente | Falta o caso de ponto sem materiais cadastrados |
| RNF03 Segurança das Senhas e Controle de Acesso | Não funcional | CA01 hash com salt e login com JWT, CA02 acesso negado sem token | O OAuth 2.0 do texto não é verificado. Faltam senha inválida e token expirado |
| RF02 Acessibilidade e Desempenho | Não funcional | CA01 modo de alto contraste, CA02 carregamento leve em HTML | Sem métrica de tempo ou peso da página e sem WCAG AA, teclado ou leitor de tela |
| RNF05 Responsividade | Não funcional | CA01 320 px a 1920 px sem rolagem horizontal | Os navegadores Chrome, Safari, Firefox e Edge, citados no texto, não têm critério |

Os critérios de RF04, RF03, RF05 e RNF13 (18 pontos) não foram escritos. Os artefatos não incluem o código dos testes nem relatório de cobertura.

### Rastreabilidade da v3 para a v4

| v3 (Sprint 4) | v4 e Planning Poker (Sprint 5) | Situação |
| --- | --- | --- |
| Gerenciamento de Capacidade – RF06 | RF06 | Retomado, com critérios |
| Imparcial no Mapa – SE23 | RF07 | Retomado, com critérios. O ID mudou |
| Segurança das Senhas e Controle de Acesso – RNF04 | RNF03 | Retomado, com critérios. O ID mudou |
| Responsividade e Compatibilidade – RNF11 | RNF05 | Retomado, com critérios. O ID mudou |
| Usabilidade e Acessibilidade – RNF06 (WCAG 2.1 AA) | RF02 | Absorvido em parte: só alto contraste e HTML leve |
| Desempenho e Escalabilidade – RNF14 | RF02 | Absorvido em parte: só carregamento leve |
| Privacidade no Registro – SE10 | RF05 | Planejado, sem critérios |
| Disponibilidade e Recuperação – RNF13 | RNF13 | Planejado, sem critérios |
| Manutenibilidade – RNF10 | – | Sem item na Sprint 5 |
| Privacidade e Integridade – RNF09 | – | Sem item na Sprint 5 |

O RF01 da v4 vem da v2, não da v3.

### Status por item

| ID | Item | SP | O que foi modelado ou prototipado | Critérios v4 | Status |
| --- | --- | --- | --- | --- | --- |
| RF07 | Imparcial no Mapa (no UML, RF09) | 13 | UML: Search Module com GeoSearchRepository (ST_DistanceSphere/Haversine) e Ordenação Imparcial. Protótipo: filtros Tipo de item, Aberto agora e Até 10 km | CA01, CA02 | Implementado |
| RF06 | Gerenciamento de Capacidade | 8 | UML: CapacityService, padrão State (Disponível, Limite, Lotado), persistência ACID e evento CapacityFull assinado pela busca. Protótipo: painel de capacidade | CA01, CA02 | Implementado |
| RNF03 | Segurança das Senhas e Controle de Acesso | 8 | UML: security.py com JWT, bcrypt com salt e RBAC no gateway | CA01, CA02 | Implementado |
| RNF05 | Responsividade | 8 | UML: SSR em HTML5/CSS3, mobile-first | CA01 | Implementado |
| RF02 | Acessibilidade e Desempenho (no UML, RF08) | 8 | UML: alto contraste na camada de apresentação | CA01, CA02 | Implementado. Validar contraste e fonte (ver retrospectiva) |
| RF01 | Consulta de Materiais Aceitos (no UML, RF10) | 5 | UML: previsto no Search Module. Protótipo: tags de materiais nos cards | CA01, CA02 | Implementado |
| RF04 | Registro e Confirmação de Descarte | 5 | Protótipo: card Novo descarte com item, ponto e botão Registrar descarte | Sem critérios | Implementado |
| RF03 | Orientações sobre Manuseio de Resíduos | 3 | Protótipo: seções O que você pode descartar e Por que descartar corretamente | Sem critérios | Implementado. Falta validação de especialistas (SE22) |
| RF05 | Privacidade no Registro de Descarte | 5 | Não foi modelado no UML | Sem critérios | Pendente. Passa para a Sprint 6 |
| RNF13 | Recuperação de Dados e Integridade | 5 | Não foi modelado: o UML mostra só ACID Commit, sem backup nem restauração | Sem critérios | Pendente. Passa para a Sprint 6 |

| Situação | Pontos | Itens |
| --- | --- | --- |
| Implementado | 58 (85%) | RF07, RF06, RNF03, RNF05, RF02, RF01, RF04, RF03 |
| Pendente | 10 (15%) | RF05, RNF13 |

| Prioridade do cliente | Concluído | Planejado |
| --- | --- | --- |
| Essencial | 50 | 50 (100%) |
| Importante | 5 (RF04) | 15 |
| Desejável | 3 (RF03) | 3 (100%) |

**Velocidade da Sprint 5: 58 story points.**

### Mudança de arquitetura

O UML da Sprint 5 substitui os microsserviços do SeedBase por um **monólito modular orientado a eventos**, com Clean Architecture, SSR em Python e FastAPI como gateway. Isso é compatível com o RNF10 da v3 e razoável para cinco pessoas. Pontos em aberto:

- Registry e Content não aparecem no UML. RF03 e RF04 foram implementados sem módulo correspondente no diagrama, e RF05 está pendente.
- O diagrama ainda usa os IDs antigos (RF08, RF09 e RF10), que correspondem a RF02, RF07 e RF01.
- O GeoDB é PostGIS **ou** fallback SQLite. O SQLite não tem ST_DistanceSphere, e o Haversine na aplicação pode pesar no limite de 3 s do RNF02.
- O OAuth 2.0 da v3 virou só JWT no UML.

### Itens da v3 sem cobertura na Sprint 5

Não entraram no Planning Poker nem na v4: WCAG 2.1 AA completo (RNF06), TTFB abaixo de 800 ms e escalabilidade para 1.000 usuários simultâneos (RNF14), cobertura de testes de 70% (RNF10) e criptografia AES-256 em repouso (RNF09). Convém decidir se viram critérios de Definição de Pronto ou itens de uma sprint futura.

### Roteiro de demonstração

A demonstração segue os critérios da v4, executando cada um como teste e mostrando o resultado na tela:

1. **Imparcial no Mapa (RF07).** CA01: o cidadão escolhe Computadores e recebe só pontos compatíveis, ordenados por capacidade e menor distância. CA02: um material sem ponto compatível mostra a mensagem de ausência e permite ajustar o filtro.
2. **Consulta de Materiais Aceitos (RF01).** CA01: ao abrir um ponto, o painel mostra as listas de aceitos e não aceitos. CA02: um ponto inexistente retorna erro.
3. **Segurança e acesso (RNF03).** CA01: login válido emite o token JWT e libera o painel. CA02: usuário comum ou sem token recebe acesso negado.
4. **Capacidade (RF06).** CA01: ao chegar a 100%, o ponto vira Lotado e a busca prioriza alternativas. CA02: volume negativo é rejeitado.
5. **Acessibilidade e desempenho (RF02).** CA01: o modo de alto contraste mantém endereços e botões legíveis. CA02: a página inicial carrega em HTML leve em conexão instável.
6. **Responsividade (RNF05).** CA01: telas de 320 px e 1920 px sem rolagem horizontal.
7. **Registro de descarte (RF04).** O usuário registra o descarte e recebe a mensagem de confirmação. O anonimato (RF05) fica para a próxima sprint.

---

## 4. Feedback dos stakeholders (insumo transversal)

O feedback vem das entrevistas feitas sobre o protótipo de tela e ainda não aparece incorporado nas histórias das Sprints 3 a 5.1. Deve ser reapresentado às três personas com a build da Sprint 5.

| Persona | O que aprovaram | O que falta | Histórias relacionadas |
| --- | --- | --- | --- |
| Gemilson Pereira (cidadão) | Busca no início, filtro Aberto agora, faixas por extenso, consulta sem cadastro | Selo de ponto verificado, passo a passo para apagar dados do aparelho, comprovante de descarte, clareza sobre a guarda da localização, letras maiores e com mais contraste, indicação de quem responde pelo app | SE13, SE18, SE20, SE06, SE10, SE25, RNF06 |
| Gepeto da Silva (ponto comunitário) | Faixas de situação e ícones de item | Botão grande de um toque, funcionamento sem sinal, aviso de que o ponto não abre hoje, orientação em áudio ou foto sobre bateria, cadastro curto com ajuda inicial, direito de resposta, só a faixa pública | SE12, SE17, SE09, SE22, RNF02 |
| Cláudia Moraes (gestão do ponto) | Capacidade por tipo, histórico de volume, lista pública só com faixas | Visão do que está a caminho, exportação do histórico, permissões por perfil, validação de registros falsos, contestação e direito de resposta, verificação do ponto, custos e condições de recebimento | SE03, SE06, SE17, SE13, SE07, RNF04 |

## 5. Backlog para a Sprint 6

**Carry-over:** RF05 e RNF13, critérios de aceitação em formato testável para RF05, RF04, RF03 e RNF13, os itens da v3 sem cobertura e as correções de acessibilidade e de documentação apontadas na retrospectiva.

| Prioridade | Item novo vindo do feedback | Origem |
| --- | --- | --- |
| Alta | Verificação e selo de ponto de coleta (SE13) | Gemilson, Cláudia |
| Alta | Orientação para apagar dados dos aparelhos (SE18) e segurança com baterias (SE22) | Gemilson, Gepeto |
| Alta | Data de atualização e alerta de dado desatualizado (SE14) | Gemilson |
| Alta | Controle de falsos registros (SE03), compatível com o registro anônimo | Cláudia |
| Média | Botão de um toque e funcionamento offline (PWA) | Gepeto |
| Média | Custos e condições de recebimento (SE07) | Gepeto, Cláudia |
| Média | Exportação do histórico e visão do que está a caminho | Cláudia |
| Média | Comprovante de descarte e contestação (SE20, SE06) | Gemilson, Cláudia |
| Média | Registro de acessos aos dados detalhados (SE12) | Cláudia, Gepeto |
| Baixa | Direito de resposta em denúncias (SE17) | Gepeto, Cláudia |

---

## 6. Resumo Consolidado de Homologação e Rastreabilidade (Sprints 5 e 6)

* **Total de Histórias Acompanhadas no Backlog Consolidado:** 15 itens documentados em `Backlog/UserStories.md` e `Backlog/PlaningPoker.md`, com **6 histórias totalmente concluídas (`DONE`)** na base do MVP (`RF07`, `RF06`, `RF02`, `RF01`, `RNF03`, `RNF05` + `RF04` v2 e `RF03` v2), **5 histórias parcialmente concluídas (`Parcial`)** na Sprint 6 (`RF11/SE24`, `RNF10`, `SE14`, `SE03/RF04 v2`, `RF06/SE15`) e **1 pendência operacional (`RNF13` — backup/restore automatizado)**.
* **Evidências Automatizadas Verificadas (`docs/evidencias/sprint6/evidencias-sprint6.md`):**
  * **Backend:** `45/45` testes unitários (`Pytest`), `29/29` testes de integração aprovados em PostgreSQL/PostGIS real (`ecocircuito_test`), `0` erros no `Ruff` e `0` erros no `mypy --strict` (88 arquivos).
  * **Frontend:** `71/71` testes aprovados (`Vitest` + `Testing Library`), `0` erros no `tsc` e `0` erros no `ESLint`.
