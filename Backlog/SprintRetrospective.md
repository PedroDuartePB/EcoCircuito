# EcoCircuito – Sprint Retrospective (Sprints 3, 4, 5 e 5.1)

## 1. Sprint 3 – Requisitos não funcionais e cenários BDD

### O que funcionou bem

- **Cobertura ampla de qualidade.** Os 14 RNFs abrangem usabilidade, desempenho, segurança, disponibilidade, LGPD, manutenibilidade, compatibilidade e escalabilidade.
- **Cenários que viram histórias.** Os 7 cenários BDD deram origem às histórias da v2, com critérios de aceitação ligados a cada cenário.
- **Coluna de fonte.** O registro de quem originou cada história (IA, Time ou Ambos) ajuda a rastrear a origem dos requisitos.
- **Base para a v4.** A v2 virou o padrão de IDs do Planning Poker e dos critérios testáveis da Sprint 5.

### O que não funcionou ou merece atenção

1. **Requisitos sem validação.** Todos os 14 RNFs têm fonte IA, sem revisão registrada pelo time ou pelas personas.
2. **Metas pouco mensuráveis.** Só RNF01, RNF02 e RNF12 têm meta numérica.
3. **Sobreposição entre RNFs.** RNF01 e RNF06 (usabilidade e acessibilidade), RNF02 e RNF14 (desempenho e escalabilidade), RNF03 e RNF04, RNF05 e RNF11, RNF07 e RNF13, RNF08 e RNF09 tratam de assuntos próximos.
4. **Renumeração que gerou colisão de IDs.** RF01, RF02, RF04, RF05 e RF07 passaram a designar histórias diferentes da v1, e as duas versões continuam no mesmo arquivo.
5. **Escopo sumiu sem decisão.** Histórico de Descartes, Opção de Descarte e Rotas no Mapa não reaparecem em nenhum artefato posterior.
6. **Descuido de revisão.** Há erros de digitação nos títulos dos cenários (Acessiblidade, Refente).

### Ações

| # | Ação | Métrica de sucesso | Situação na Sprint 5.1 |
| --- | --- | --- | --- |
| 3.1 | Registrar se Histórico de Descartes, Opção de Descarte e Rotas no Mapa foram adiados ou descartados | Decisão escrita no backlog | Aberta |
| 3.2 | Revisar os RNFs com o time e ao menos uma persona antes de refinar | Revisão registrada em cada RNF | Aberta |
| 3.3 | Corrigir os títulos e a nomenclatura dos cenários BDD | Cenários sem erros e com IDs corretos | Aberta. Os erros continuam no arquivo |

---

## 2. Sprint 4 – Refinamento (v3) e arquitetura inicial

### O que funcionou bem

- **Consolidação dos RNFs.** Os 14 requisitos viraram 7 histórias, eliminando as sobreposições da Sprint 3.
- **Metas verificáveis.** WCAG 2.1 AA, TTFB abaixo de 800 ms, SLA de 99,5%, RPO de 24 h, RTO de 4 h e cobertura de testes de 70% dão critérios objetivos para testar.
- **Foco no que sustenta o MVP.** A única história funcional refinada foi o RF06, e as duas éticas foram privacidade no registro e imparcialidade no mapa. Isso reflete as prioridades das personas.
- **Arquitetura-alvo desenhada.** O SeedBase mostra serviços, bancos e eventos separados por responsabilidade (busca, capacidade, registro e conteúdo).

### O que não funcionou ou merece atenção

1. **Critérios de aceitação vazios.** Nenhuma das 10 histórias da v3 tem critério preenchido, então não há régua objetiva para a Review.
2. **ID trocado.** A privacidade no registro aparece como SE10, mas o código correto no catálogo é SE24.
3. **RNF12 ficou de fora.** Confiabilidade das Informações não foi refinado, embora seja uma das maiores preocupações de Gemilson e Cláudia.
4. **Metas sem viabilidade.** 1.000 usuários simultâneos, SLA de 99,5%, AES-256 e OAuth 2.0 não passaram por estimativa de esforço para uma equipe de cinco pessoas.
5. **Decisão arquitetural em aberto.** A v3 diz microsserviços **ou** monólito com Clean Architecture, e o SeedBase mostra microsserviços. A pergunta só foi resolvida na Sprint 5, com o monólito modular, sem registro da mudança.
6. **Mais navegadores para testar.** A v3 inclui Safari, que não estava na lista de navegadores da Sprint 3.

### Ações

| # | Ação | Métrica de sucesso | Situação na Sprint 5.1 |
| --- | --- | --- | --- |
| 4.1 | Preencher os critérios de aceitação das 10 histórias da v3 em Gherkin | 10 de 10 histórias com critério | Parcial. A v4 tem critérios para 4 delas (RF06, SE23 como RF07, RNF04 como RNF03 e RNF11 como RNF05). RNF06 e RNF14 foram absorvidos em parte pelo RF02. SE10, RNF13, RNF10 e RNF09 seguem sem critério |
| 4.2 | Corrigir os IDs da v3 (por exemplo, SE10 para SE24) e incluir o RNF12 | Nenhum ID divergente do catálogo | Aberta. A v3 não foi corrigida e o RNF12 não entrou na v4 |
| 4.3 | Classificar cada meta técnica por esforço e decidir quais entram como meta e quais viram desejo | Tabela de metas com esforço e decisão | Parcial. A v4 abandonou WCAG AA, TTFB, 1.000 usuários e AES-256 sem decisão registrada |

---

## 3. Sprint 5 e Sprint 5.1 (TDD) – Núcleo do MVP

### O que funcionou bem

- **Entrega do que é essencial.** Os 6 itens essenciais (50 pontos) e o desejável (3 pontos) foram concluídos. No total, 58 dos 68 pontos planejados (85%).
- **TDD com critérios testáveis.** A v4 escreveu 11 critérios em formato Dado, Quando, Então para todos os 6 itens essenciais, com caminho principal (CA01) e, em cinco deles, caminho de erro (CA02): volume negativo, ponto inexistente, sem resultados e acesso negado.
- **IDs unificados na Sprint 5.** O Planning Poker e a v4 usam os mesmos códigos da v2.
- **Estimativa com justificativa.** O Planning Poker registrou o motivo de cada pontuação e manteve a prioridade do cliente em três níveis.
- **Arquitetura rastreável.** O UML liga cada módulo a requisitos, e o padrão State com o evento CapacityFull implementa o cenário BDD de redirecionamento.
- **Imparcialidade no domínio.** A Ordenação Imparcial (SE23) virou componente próprio, e o CA01 do RF07 exige ordenação sem privilégio comercial.
- **Decisão arquitetural coerente com a equipe.** O monólito modular reduz a complexidade que os microsserviços teriam para cinco pessoas.
- **Decisões baseadas em usuários.** O protótipo já aplica faixas de situação em vez de números (SE12) e rotula dados de demonstração (SE16).

### O que não funcionou ou merece atenção

1. **Critérios para só 6 dos 10 itens.** RF04, RF03, RF05 e RNF13 (18 pontos) não têm critérios. RF04 e RF03 foram implementados sem teste escrito antes, o que foge do TDD.
2. **Critérios com lacunas.** O RF06 não testa o estado perto do limite, o alerta ao responsável nem a data da última atualização. O RNF03 não verifica o OAuth 2.0. O RNF05 não testa os quatro navegadores citados. O RF02 não tem métrica de tempo nem WCAG AA. O RF07 não define desempate entre capacidade e distância.
3. **Metas da v3 abandonadas sem decisão.** WCAG AA, TTFB abaixo de 800 ms, 1.000 usuários simultâneos, cobertura de 70% e AES-256 não aparecem na v4 nem no Planning Poker.
4. **IDs ainda divergentes.** A v3 usa SE23, SE10, RNF04 e RNF11 para o que a v4 chama de RF07, RF05, RNF03 e RNF05, e o UML ainda usa RF08, RF09 e RF10 para o que o Planning Poker chama de RF02, RF07 e RF01.
5. **Classificação inconsistente na v4.** O RF07 aparece como Ética e o RF02, que tem código de requisito funcional, como Não funcional. O título da tabela diz "Refinação Sprint e TDD Sprint 5.1", sem número da sprint de refinamento.
6. **Sem evidência dos testes.** Nenhum artefato mostra o código dos testes nem a cobertura, então a meta de 70% do RNF10 não pode ser verificada.
7. **Item grande demais.** O RF07, com 13 pontos, concentra boa parte do risco da sprint e deveria ser quebrado. A velocidade medida foi de 58 pontos.
8. **Requisitos em conflito.** O RF04 da v2 exige registro sem identificação pessoal, mas o protótipo pede login para salvar o registro, e o RF05 (anonimato) ficou pendente. A proteção contra falsos registros (SE03) precisa de algum controle que não quebre o anonimato.
9. **Arquitetura desatualizada.** RF03 e RF04 foram implementados sem módulo correspondente no UML, Registry e Content saíram do desenho sem registro, e RF05 e RNF13 ficaram pendentes.
10. **Acessibilidade implementada, mas não validada.** O protótipo tinha texto pequeno e cinza. Para o WCAG 2.1 AA, o contraste mínimo é 4,5:1 para texto normal.
11. **Risco do fallback SQLite.** Ele muda o algoritmo de distância e o desempenho, e não há critério para escolher entre PostGIS e SQLite.
12. **Papéis e documentação.** No README, todos os integrantes estão com responsabilidade "A definir" e sem link de perfil. Gepeto aparece como Cooperativa/recicladora nas personas e como Responsável por ponto de coleta na entrevista, há variações de nome (Gepeto e Gepeto da Silva, Cláudia Moraes e Cláudia de Moraes) e o typo "Mêdia".
13. **Protótipo sem verificação, comprovante e custos.** O selo de verificação (SE13), o comprovante (SE20) e a informação de custos (SE07) não aparecem, e a tela afirma "Gratuito para cidadãos" sem condições.

### Ações

| # | Ação | Métrica de sucesso |
| --- | --- | --- |
| 5.1 | Adotar os IDs da v2 como padrão e atualizar a v3 e o UML com a matriz de rastreabilidade (v1, v2, v3, v4, Planning Poker, SE, cenário BDD e módulo) | 100% dos itens da Sprint 6 com ID único em todos os documentos |
| 5.2 | Escrever critérios Dado, Quando, Então para RF05, RF04, RF03 e RNF13 antes de implementar, incluindo caminho de erro | 10 de 10 itens da sprint com critério antes do início |
| 5.3 | Completar os critérios com lacunas: estado perto do limite e alerta no RF06, OAuth 2.0 no RNF03, navegadores no RNF05, métricas no RF02 e desempate no RF07 | Cada lacuna com ao menos um critério |
| 5.4 | Decidir o destino de WCAG AA, TTFB, 1.000 usuários, cobertura de 70%, AES-256 e RNF12 (critério de Definição de Pronto, item futuro ou fora do escopo) | Cada meta com destino registrado |
| 5.5 | Escrever a Definition of Done com TDD (teste para cada critério, código revisado, cobertura de 70% no domínio, demonstração, checagem de acessibilidade, responsividade em Chrome, Firefox, Edge e Safari) e publicar o relatório de testes | Documento aprovado pelo time e relatório anexado |
| 5.6 | Quebrar o RF07 em itens de até 8 pontos: proximidade, filtro por material, ordenação imparcial e integração com o mapa | Nenhum item acima de 8 pontos |
| 5.7 | Usar os 58 pontos da Sprint 5 como velocidade de referência e limitar o compromisso da Sprint 6 a ela | Compromisso da Sprint 6 de até 58 pontos e velocidade registrada a cada sprint |
| 5.8 | Registrar ADR da arquitetura (monólito modular, destino de Registry e Content, regra para PostGIS ou SQLite) e atualizar o UML com RF03 e RF04 | 1 ADR por decisão e UML alinhado ao código |
| 5.9 | Decidir o modelo de registro anônimo com proteção contra abuso (UUID anônimo, limite de taxa, verificação de automação), conferir o RF04 implementado e ajustar o protótipo | Decisão documentada, RF04 sem exigir identificação e história ajustada |
| 5.10 | Padronizar a coluna de tipo da v4, corrigir os títulos das tabelas e definir papéis no README (por exemplo, dono por módulo: busca, capacidade, segurança, frontend, registro e conteúdo) | Tipos consistentes e tabela do README preenchida |
| 5.11 | Auditar contraste, tamanho de fonte e navegação por teclado no protótipo e na build | Contraste mínimo de 4,5:1 e navegação completa por teclado |
| 5.12 | Reapresentar a build às três personas e registrar o feedback | Uma sessão realizada, com feedback anexado |

---

## 4. Padrões que atravessam as sprints

| Padrão | Sprint 3 | Sprint 4 | Sprint 5 e 5.1 |
| --- | --- | --- | --- |
| IDs inconsistentes entre documentos | v2 renumera RF01 a RF07 | SE10 no lugar de SE24 | Planning Poker e v4 usam a v2, mas v3 e UML ficam com IDs antigos |
| Critérios de aceitação fracos ou ausentes | 11 de 14 RNFs sem meta numérica | 10 de 10 histórias sem critério | 11 critérios testáveis em 6 de 10 itens, com lacunas |
| Decisões sem registro | Três histórias da v1 somem | Microsserviços ou monólito em aberto | Mudança para monólito, saída de Registry e Content e abandono de metas da v3 |
| Validação com usuários | RNFs sem revisão | Sem validação registrada | Feedback das personas ainda não incorporado |

## 5. Start, Stop, Continue

| Começar | Parar | Continuar |
| --- | --- | --- |
| Escrever critérios Dado, Quando, Então para todo item antes de implementar, incluindo caminho de erro e estados intermediários | Reaproveitar IDs com significados diferentes entre documentos | Estimar com Planning Poker e justificar |
| Medir velocidade e usar como limite de compromisso | Planejar itens maiores que 8 pontos sem quebrar | Usar TDD com critérios CA01 e CA02 |
| Registrar decisões de escopo, metas e arquitetura em ADRs | Abandonar metas ou mudar arquitetura sem registrar a razão | Ligar arquitetura a requisitos e cenários BDD |
| Publicar os testes e a cobertura junto com a Review | Implementar item sem critério escrito | Validar com as personas e priorizar privacidade e transparência |
