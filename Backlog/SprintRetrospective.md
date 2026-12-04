# EcoCircuito – Sprint Retrospective (Sprint 5)

## 1. O que funcionou bem

- **Estimativa com justificativa.** O Planning Poker registrou o motivo de cada pontuação e manteve a prioridade do cliente em três níveis (Essencial, Importante e Desejável).
- **Arquitetura rastreável.** O UML liga cada módulo a requisitos (RF06, RF09, RF10, RNF03, RF08, RNF05), e o padrão State com o evento CapacityFull implementa o cenário BDD de redirecionamento de descartes.
- **Imparcialidade no domínio.** A Ordenação Imparcial (SE23) virou componente próprio, em vez de ficar escondida na consulta.
- **Decisões baseadas em usuários.** Três personas e entrevistas fundamentaram as histórias éticas, e o protótipo já aplica várias: faixas de situação em vez de números (SE12) e dados de demonstração rotulados (SE16).
- **Requisitos não funcionais mensuráveis.** A v3 trouxe métricas verificáveis: TTFB abaixo de 800 ms, SLA de 99,5%, RPO de 24 h, RTO de 4 h e cobertura de testes de 70% no domínio.

## 2. O que não funcionou ou merece atenção

1. **IDs divergentes entre documentos.** O Planning Poker chama de RF09 o que as User Stories chamam de RF07 (Imparcial no Mapa), enquanto o RF07 original era Rotas no Mapa. RF10 corresponde ao RF01 da v2, RF12 ao RF04, RF11 ao RF05 e RF08 ao RF02. Na v3, SE10 virou Privacidade no Registro, mas no catálogo SE10 é Minimização da Localização e a privacidade do registro é a SE24.
2. **Critérios de aceitação vazios na v3.** Nenhuma das 10 histórias refinadas tem critério preenchido, então a Review não tem régua objetiva.
3. **Carga sem velocidade de referência.** São 68 pontos, 50 deles essenciais, sem velocidade histórica registrada. O RF09, com 13 pontos, é grande demais para um único item.
4. **Requisitos em conflito.** O registro deve ser anônimo (RF11 e SE24), mas o protótipo pede login para salvar o registro. A proteção contra falsos registros (SE03) exige algum controle, que não pode quebrar o anonimato.
5. **Módulos sumiram sem decisão registrada.** Registry e Content saíram do desenho sem justificativa documentada, e RF11, RF12, RF03 e RNF13 ficaram sem lugar na arquitetura.
6. **Acessibilidade ainda não validada.** O protótipo tem texto pequeno e cinza. Para o RNF06 (WCAG 2.1 AA), o contraste mínimo é 4,5:1 para texto normal.
7. **Risco do fallback SQLite.** Ele muda o algoritmo de distância e o desempenho, e não há critério para decidir entre PostGIS e SQLite.
8. **Papéis indefinidos.** No README, todos os integrantes estão com responsabilidade "A definir" e sem link de perfil.
9. **Inconsistências de documentação.** Gepeto aparece como Cooperativa/recicladora nas personas e como Responsável por ponto de coleta na entrevista. Também há variações de nome (Gepeto e Gepeto da Silva, Cláudia Moraes e Cláudia de Moraes) e o typo "Mêdia".
10. **Protótipo ainda sem verificação, comprovante e custos.** O selo de verificação (SE13), o comprovante (SE20) e a informação de custos (SE07) não aparecem, e a tela afirma "Gratuito para cidadãos" sem condições.

## 3. Start, Stop, Continue

| Começar | Parar | Continuar |
| --- | --- | --- |
| Matriz de rastreabilidade única, Definição de Pronto e critérios em Gherkin antes de planejar | Reaproveitar IDs com significados diferentes entre documentos | Estimar com Planning Poker e justificar |
| Medir velocidade e usar como limite de compromisso | Planejar itens maiores que 8 pontos sem quebrar | Ligar arquitetura a requisitos e cenários BDD |
| Registrar decisões em ADRs | Mudar arquitetura sem registrar a razão | Validar com as personas |
| Testar acessibilidade e desempenho em aparelho simples | Tratar protótipo como prova de acessibilidade | Priorizar privacidade e transparência |

## 4. Plano de ação

| # | Ação | Métrica de sucesso |
| --- | --- | --- |
| 1 | Criar matriz de rastreabilidade (ID do Planning, US, SE, cenário BDD e módulo) e padronizar IDs | 100% dos itens da Sprint 6 com ID único em todos os documentos |
| 2 | Preencher critérios de aceitação em Gherkin nas 10 histórias da v3 e adotar Definition of Ready | Nenhum item entra na Sprint sem critério |
| 3 | Escrever Definition of Done (código revisado, testes com 70% no domínio, demonstração, checagem de acessibilidade, responsividade em Chrome, Firefox, Edge e Safari) | Documento aprovado pelo time |
| 4 | Quebrar o RF09 em itens de até 8 pontos: proximidade, filtro por material, ordenação imparcial e integração com o mapa | Nenhum item acima de 8 pontos |
| 5 | Calcular a velocidade da Sprint 5 e limitar o compromisso da Sprint 6 a ela | Velocidade registrada e usada no planejamento |
| 6 | Registrar ADR da arquitetura: monólito modular, destino de Registry e Content, regra para PostGIS ou SQLite | 1 ADR por decisão |
| 7 | Decidir o modelo de registro anônimo com proteção contra abuso (UUID anônimo, limite de taxa, verificação de automação) e ajustar o protótipo | Decisão documentada e US ajustada |
| 8 | Auditar contraste, tamanho de fonte e navegação por teclado no protótipo e na build | Contraste mínimo de 4,5:1 e navegação completa por teclado |
| 9 | Definir papéis (por exemplo, dono por módulo: busca, capacidade, segurança, frontend, registro e conteúdo) e atualizar o README | Tabela do README preenchida |
| 10 | Reapresentar a build às três personas e registrar o feedback | Uma sessão realizada, com feedback anexado |
