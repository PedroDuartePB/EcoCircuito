# Planejamento da Sprint 5 - Planning Poker

| ID da User Story | Nome / Tema | Prioridade de acordo com o cliente | Story Point definido com o Planning Poker |
| --- | --- | --- | --- |
| **RF07** | Imparcial no Mapa (Busca e Filtros no GeoDB) | Essencial | **13** (Alta complexidade: requer integração com mapas e algoritmo de distância) |
| **RF06** | Gerenciamento de Capacidade | Essencial | **8** (Média-alta: envolve atualização de banco e reflexo em tempo real no mapa) |
| **RF02** | Acessibilidade e Desempenho (Frontend) | Essencial | **8** (Média-alta: adaptações robustas de UI/UX para aparelhos antigos) |
| **RF01** | Consulta de Materiais Aceitos | Essencial | **5** (Média: requisição simples ao banco de dados e exibição em modal) |
| **RF05** | Privacidade no Registro de Descarte | Importante | **5** (Média: ajustes no backend para gerar UUIDs anônimos sem amarrar chaves primárias de usuário) |
| **RF04** | Registro e Confirmação de Descarte | Importante | **5** (Média: criação de formulário e persistência no banco) |
| **RF03** | Orientações sobre Manuseio de Resíduos | Desejável | **3** (Baixa: exibição de conteúdo estático ou cartilhas) |
| **RNF03** | Segurança das Senhas e Controle de Acesso | Essencial | **8** (Média-alta: implementação de Autenticação, JWT e Hash/Salt) |
| **RNF13** | Recuperação de Dados e Integridade | Importante | **5** (Média: rotinas de backup e validações de transação) |
| **RNF05** | Responsividade | Essencial | **8** (Média-alta: testes e adaptações multiplataforma/navegadores) |

---

## Seleção de Escopo por Sprint (Planning Poker)

### Sprint 5 (Duração: 12 dias | Capacidade Máxima: 13 Story Points)

* **Critério de Seleção:** Conforme a regra da atividade de Planning Poker para um ciclo inicial de 12 dias com capacidade máxima de **13 Story Points**, foi priorizada a entrega de maior valor essencial ao cidadão, selecionando **RF07 — Imparcial no Mapa (13 SP | Prioridade: Essencial)** como núcleo da busca geoespacial com PostGIS, seguida nos incrementos subsequentes (Sprint 5.1) pelas demais histórias essenciais (`RF06`, `RF02`, `RF01`, `RNF03`, `RNF05`).
* **Total Alocado no Recorte Inicial da Sprint 5:** **13 Story Points** (100% da capacidade estipulada).

### Planejamento da Sprint 6 - Planning Poker (Duração: 7 dias)

> **Critério de seleção:** Priorização dos *carry-overs* da Sprint 5 (`RF11` e `RNF13`), fechamento de pendências críticas identificadas na análise estática (`RNF10`, `SE14`, alinhamento de migrations e homologação ponta a ponta) e consolidação das ampliações já iniciadas no código (`SE03/RF04 v2`, `RF06/SE15`). A velocidade de \~58 SP da Sprint 5 não foi adotada como teto automático devido à duração reduzida de 7 dias da Sprint 6.

| ID da User Story | Nome / Tema | Prioridade de acordo com o cliente | Story Point definido com o Planning Poker |
| :--- | :--- | :--- | :---: |
| **RF11 / SE24** | Privacidade no Registro e Vinculação Opcional (ECO + CLM) *(Carry-over)* | Essencial | **5** *(mantido da Sprint 5; validar alinhamento com protocolo ECO/CLM)* |
| **RNF13** | Backup Automatizado e Recuperação de Dados *(Carry-over)* | Essencial | **5** *(rotação automática, restauração ensaiada e validação RPO/RTO)* |
| **RNF10** | Cobertura de Testes (≥ 70%) e Alinhamento de Migrations | Essencial | **5** *(configuração de `pytest-cov`/Vitest coverage e sincronização Alembic)* |
| **SE14** | Confiabilidade e Alerta de Dados Desatualizados | Importante | **5** *(sinalização automática de dado antigo e reporte de divergência)* |
| **SE03 / RF04 v2** | Proteção contra Falsos Registros, Multimaterial e Conferência Presencial | Importante | **5** *(revisão documental + validação funcional dos limites e conferência)* |
| **RF06 / SE15** | Gestão de Solicitações e Sugestão Pública de Pontos (`DRAFT`) | Importante | **3** *(formalização no backlog e validação do fluxo gestor → admin)* |
| **SE13 / SE06 / SE17 / SE20** | Verificação Documental, Contestação, Denúncia e Destinação | Desejável *(Backlog futuro se exceder capacidade)* | **8** *(avaliar entrada parcial ou mover para backlog futuro conforme capacidade dos 7 dias)* |
