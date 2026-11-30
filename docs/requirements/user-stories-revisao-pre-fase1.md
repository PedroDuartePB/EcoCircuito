# Revisão de User Stories, Backlog e Planning Poker (Pré-Fase 1)

**Status:** Proposta formal pré-Fase 1 — pendente aprovação da equipe  
**Arquivos preservados intactos:** [Backlog/UserStories.md](../../Backlog/UserStories.md) e [Backlog/PlaningPoker.md](../../Backlog/PlaningPoker.md)  
**ADRs relacionadas:** [ADR-013](../../docs/architecture/ADR-013-contas-opcionais-cidadao-e-historico.md)

---

## 1. Auditoria de Conflitos nos Artefatos Originais

Ao cruzar `Backlog/UserStories.md` (v1, US Éticas, BDD, v2 e v3), `Backlog/PlaningPoker.md` e `EcoCircuito_Pacote_Arquitetura/` (`01_ANALISE_DOS_ARTEFATOS.md` e `05_RASTREABILIDADE_E_TESTES.md`), foram encontrados os seguintes conflitos que precisam ser resolvidos antes da Fase 1:

| Conflito | Onde ocorre | Descrição do problema | Resolução adotada nesta revisão |
| :--- | :--- | :--- | :--- |
| **1. `RF04` vs. `RF11` / `01_ANALISE_DOS_ARTEFATOS.md`** | `UserStories.md` (v1 linha 7 vs. v2 linha 71) | `RF04` exige histórico pessoal do usuário, mas a v2 (`RF11`) definiu descarte 100% anônimo e o pacote arquitetural deixou `RF04` e o papel `CITIZEN` fora do MVP. | Reintroduz **`RF04-REV`** como fluxo **opcional** para contas `CITIZEN`, mantendo **`RF11-REV`** (visitante anônimo sem conta e sem `user_id` em `disposal_records`). |
| **2. US Ética de exclusão de conta do cidadão sem perfil `CITIZEN`** | `UserStories.md` linha 26 | A US Ética *"Autonomia e Exclusão Definitiva de Conta e Histórico"* previa cidadão excluindo conta/histórico, o que ficava órfão sem `CITIZEN`. | Passa a ser formalmente coberta por **`RF-AUTH-01`** (`DELETE /api/v1/auth/me`) e **`RF04-REV`** (`DELETE /api/v1/disposals/history/{id}`). |
| **3. Escopo de `RF06` ("Gerenciamento de Ponto de Coleta")** | `UserStories.md` v1 vs. v2 vs. v3 | Em v1 (linha 9), `RF06` trata de CRUD/gestão de pontos; em v2/v3 (linhas 68 e 98), foca atualização de capacidade/status por gestores. | **`RF06-REF`** consolida cadastro autenticado de gestor/admin + atualização de capacidade e disponibilidade com ownership em `point_managers`, mantendo separação clara entre `CITIZEN` e `POINT_MANAGER`. |
| **4. Ausência de `RF04` e Auth de Cidadão no `PlaningPoker.md`** | `Backlog/PlaningPoker.md` | O Planning Poker da Sprint 5 soma **68 SP** (`RF09`: 13, `RF06`: 8, `RF08`: 8, `RF10`: 5, `RF11`: 5, `RF12`: 5, `RF03`: 3, `RNF03`: 8, `RNF13`: 5, `RNF05`: 8) e **não inclui** `RF04`, cadastro de cidadão, exclusão de conta nem página de histórico. | `Backlog/PlaningPoker.md` foi preservado intacto. Recomenda-se re-estimativa formal da equipe antes de abrir a Fase 1/4 (ver Seção 3). |
| **5. Nomenclatura de status "Descarte confirmado" vs. autodeclaração** | `UserStories.md` v2 (`RF12`) e BDD | O termo "confirmado" no registro inicial pode induzir à falsa ideia de verificação física/reciclagem garantida (ou base indevida para recompensas). | **`RF12-REV`** separa explicitamente **confirmação do registro do protocolo** (`REPORTED_UNVERIFIED`) da **confirmação física futura** (`VERIFIED_RECEIPT` / `RECYCLED_VERIFIED`). |

---

## 2. User Stories Revisadas e Novas Histórias (Pré-Fase 1)

### `RF-AUTH-01` — Conta Opcional de Cidadão (Cadastro, Sessão e Exclusão LGPD)
- **Ator:** Visitante / Cidadão cadastrado (`CITIZEN`).
- **Objetivo:** Criar voluntariamente uma conta de cidadão com consentimento explícito, autenticar-se com segurança, encerrar sessão e solicitar exclusão definitiva da conta.
- **Benefício:** Permitir acompanhamento pessoal de descartes quando o cidadão desejar, mantendo uso livre e anônimo para quem preferir não se cadastrar.
- **Critérios de Aceitação Verificáveis:**
  1. **Dado** um visitante na tela de autenticação, **quando** acessa o cadastro opcional, **então** o sistema informa que criar conta é opcional e permite fechar o modal e continuar pesquisando e descartando sem login.
  2. **Dado** o formulário de cadastro `CITIZEN`, **então** apenas `email`, `password` (mínimo forte) e `display_name` opcional são solicitados (sem CPF, telefone ou endereço residencial), e a caixa de consentimento de privacidade vem **desmarcada por padrão**.
  3. **Dado** um payload enviado para `POST /api/v1/auth/register` contendo qualquer tentativa de definir `role` (`ADMIN` ou `POINT_MANAGER`), **então** a API rejeita o campo (`422 Unprocessable Entity`) ou força `CITIZEN` sem jamais conceder privilégio de gestor/admin.
  4. **Dado** um `CITIZEN` autenticado, **quando** confirma exclusão definitiva em `DELETE /api/v1/auth/me`, **então** suas sessões são revogadas, os vínculos em `registry.citizen_disposal_links` são removidos (`ON DELETE CASCADE`) e os dados pessoais em `auth.users` são removidos/anonimizados, preservando registros operacionais anônimos e métricas agregadas consistentes.
- **Dependências:** `RNF03` (hash+salt), `RNF04` (RBAC), `RNF09` (LGPD).
- **Prioridade:** Alta (Fase 1).
- **Impacto no escopo MVP:** **Novo no MVP** (não constava na Fase 0 original).

---

### `RF11-REV` — Uso e Registro 100% Anônimos Preservados
- **Ator:** Visitante anônimo (ou cidadão logado que opte por não vincular).
- **Objetivo:** Buscar pontos, consultar materiais e registrar descartes sem criar conta nem associar dados pessoais ao registro.
- **Benefício:** Garantir acesso universal sem barreiras de cadastro e proteger a privacidade (persona *Gemilson* em `ModelosPersona.md`).
- **Critérios de Aceitação Verificáveis:**
  1. **Dado** um usuário sem sessão ativa, **quando** submete `POST /api/v1/disposals` com ponto, material e quantidade válidos, **então** a requisição é aceita (`201 Created`), gera registro em `registry.disposal_records` **sem** linha em `citizen_disposal_links`, e retorna protocolo único para consulta posterior.
  2. **Dado** um `CITIZEN` logado na tela de descarte, **quando** desmarca a opção de salvar no histórico (`link_to_account: false`), **então** o registro é persistido de forma puramente anônima, sem entrada em `citizen_disposal_links`.
  3. **Dado** qualquer consulta pública ou envio anônimo no frontend, **então** a aplicação não coleta localização precisa além da busca autorizada, não grava `localStorage` com histórico sensível sem consentimento e orienta a não inserir PII no campo de observações.
- **Dependências:** `RF09`, `RF10`, `RNF09`.
- **Prioridade:** Crítica (Must-Have MVP).
- **Impacto no escopo MVP:** **Mantido e reforçado.**

---

### `RF12-REV` — Registro de Descarte com Diferenciação Clara de Status
- **Ator:** Visitante anônimo ou Cidadão cadastrado (`CITIZEN`).
- **Objetivo:** Registrar a entrega/intenção de descarte recebendo protocolo de acompanhamento e status honesto sobre a etapa do processo.
- **Benefício:** Permitir rastreabilidade transparente sem apresentar autodeclaração como reciclagem fisicamente comprovada.
- **Critérios de Aceitação Verificáveis:**
  1. **Dado** envio válido em `POST /api/v1/disposals`, **então** o registro inicia obrigatoriamente com `status = 'REPORTED_UNVERIFIED'` e a interface exibe rótulo claro: *"Registro criado — aguardando confirmação física"*.
  2. **Dado** o protocolo retornado uma única vez na criação anônima, **quando** o visitante consulta via `POST /api/v1/disposals/lookup` informando o protocolo no corpo JSON, **então** visualiza ponto, material, quantidade, data e status sem expor dados pessoais.
  3. **Dado** o registro ainda no status `REPORTED_UNVERIFIED`, **quando** o autor solicita cancelamento (autenticado via vínculo ou anônimo via protocolo), **então** o status passa para `CANCELLED` e deixa de contar em estatísticas válidas.
- **Dependências:** `RF11-REV`, `RF09`, `RF10`.
- **Prioridade:** Crítica (Must-Have MVP).
- **Impacto no escopo MVP:** **Refinado no MVP** (transição para `VERIFIED_RECEIPT` / `RECYCLED_VERIFIED` por gestor fica preparada no modelo, com fluxo completo de confirmação física e pontos fora do MVP inicial).

---

### `RF04-REV` — Histórico Pessoal Opcional do Cidadão
- **Ator:** Cidadão cadastrado (`CITIZEN`).
- **Objetivo:** Listar, filtrar, detalhar e desvincular descartes associados voluntariamente à sua conta.
- **Benefício:** Dar visibilidade ao histórico individual (resgatando `RF04` da v1) sem comprometer o anonimato de registros não vinculados.
- **Critérios de Aceitação Verificáveis:**
  1. **Dado** um `CITIZEN` autenticado com descartes vinculados, **quando** acessa `GET /api/v1/disposals/history`, **então** visualiza apenas registros presentes em `registry.citizen_disposal_links` com `user_id = current_user.id`, ordenados por data, exibindo ponto, material, quantidade, status (`REPORTED_UNVERIFIED`, etc.) e timestamp.
  2. **Dado** um usuário tentando acessar `GET /api/v1/disposals/history/{id}` de outro cidadão, **então** o servidor retorna `404 Not Found` (anti-IDOR, sem vazar existência do registro).
  3. **Dado** um `POINT_MANAGER` ou `ADMIN` tentando consultar histórico nominal pessoal de um cidadão via endpoints comuns, **então** o acesso é negado (`403 Forbidden`).
  4. **Dado** um `CITIZEN` que clica em *"Remover do meu histórico"* (`DELETE /api/v1/disposals/history/{disposal_id}`), **então** a linha correspondente em `registry.citizen_disposal_links` é excluída sem apagar a consistência estatística de `disposal_records`.
- **Dependências:** `RF-AUTH-01`, `RF12-REV`, `RNF04`.
- **Prioridade:** Alta (Fase 4 após Auth e Registry base).
- **Impacto no escopo MVP:** **Resgatado e reintegrado ao MVP (Fase 4).**

---

### `RF06-REF` — Gestão Autenticada de Pontos, Capacidade e Disponibilidade
- **Ator:** Responsável de Ponto (`POINT_MANAGER`) e Administrador (`ADMIN`).
- **Objetivo:** Autenticar-se via conta provisionada/aprovada, manter informações dos seus pontos vinculados e atualizar capacidade operacional (`AVAILABLE`, `NEAR_CAPACITY`, `FULL`, `TEMPORARILY_CLOSED`) sem expor números brutos internos ao público.
- **Benefício:** Manter informações confiáveis de capacidade para o cidadão (persona *Cláudia Moraes*) com controle estrito de autoria e ownership.
- **Critérios de Aceitação Verificáveis:**
  1. **Dado** um usuário `CITIZEN` tentando acessar endpoints de gestão (`/api/v1/management/**` ou `PATCH /api/v1/points/{id}/capacity`), **então** recebe `403 Forbidden`.
  2. **Dado** um `POINT_MANAGER` tentando alterar ponto que não consta em `location.point_managers` para seu `user_id`, **então** recebe `403 Forbidden` (ownership verificado no backend).
  3. **Dado** atualização bem-sucedida de capacidade, **então** um evento de domínio é gravado atomicamente em `shared.outbox_events` e o público continua vendo apenas o indicador categórico (`AVAILABLE`, `NEAR_CAPACITY`, `FULL`, etc.), nunca o estoque numérico bruto interno.
  4. **Dado** criação/aprovação de conta `POINT_MANAGER`, **então** ocorre exclusivamente via `ADMIN` / fluxo administrativo controlado — jamais por autocadastro público.
- **Dependências:** `RF-AUTH-01` (núcleo `auth` compartilhado com RBAC), `RNF04`.
- **Prioridade:** Crítica (Fase 1 e Fase 2).
- **Impacto no escopo MVP:** **Refinado** para coexistir com `CITIZEN` em `auth.users` com isolamento estrito de privilégios.

---

## 3. Cobertura Obrigatória dos Fluxos A–F

| Fluxo | Ator(es) | Endpoints propostos principais | Comportamento esperado |
| :--- | :--- | :--- | :--- |
| **A. Visitante anônimo** | Sem login | `GET /api/v1/points/search`, `POST /api/v1/disposals`, `POST /api/v1/disposals/lookup` | Pesquisa pontos, registra descarte sem conta, recebe protocolo único e consulta por protocolo; zero linhas em `citizen_disposal_links`. |
| **B. Cidadão que cria conta** | `Visitante` -> `CITIZEN` | `GET /api/v1/auth/csrf`, `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout` | Cadastro voluntário com consentimento não pré-marcado, `role` fixada em `CITIZEN`, sessão em cookies `HttpOnly`. |
| **C. Cidadão autenticado que registra e acompanha histórico** | `CITIZEN` | `POST /api/v1/disposals` (`link_to_account: true`), `GET /api/v1/disposals/history` | Cria `disposal_record` + linha em `citizen_disposal_links` na mesma transação; lista histórico próprio com status real (`REPORTED_UNVERIFIED` etc.). |
| **D. Desvinculação / Exclusão de conta (LGPD)** | `CITIZEN` | `DELETE /api/v1/disposals/history/{disposal_id}`, `DELETE /api/v1/auth/me` | Remove vínculo individual ou exclui conta + sessões + todos os vínculos, preservando `disposal_records` como registros anônimos para integridade estatística. |
| **E. Gestor / Administrador** | `POINT_MANAGER`, `ADMIN` | `POST /api/v1/auth/login`, endpoints de gestão/capacidade (Fase 2) | Login sem autocadastro, verificação RBAC + `point_managers`, bloqueio total ao histórico pessoal de cidadãos. |
| **F. Preparação para futuras recompensas** | Pós-MVP (`rewards`) | Eventos internos via `shared.outbox_events` + `rewards.point_ledger` (futuro) | **Não implementado no MVP.** Pontos futuros dependerão exclusivamente de confirmação física (`VERIFIED_RECEIPT` / `RECYCLED_VERIFIED`) e regras antifraude. |

---

## 4. Impacto no `PlaningPoker.md` (Estimativa Original vs. Escopo Revisado)

O arquivo `Backlog/PlaningPoker.md` totaliza **68 Story Points** na Sprint 5 original e **não contempla**:
- `RF-AUTH-01` (cadastro opcional `CITIZEN`, consentimento LGPD, exclusão definitiva de conta `DELETE /api/v1/auth/me`);
- `RF04-REV` (tabela `citizen_disposal_links`, paginação de histórico e desvinculação individual);
- Ajustes no frontend (`AuthModal`, toggle opt-in em `DisposalSection`, página `/historico` e tela de privacidade/exclusão da conta).

**Recomendação de governança:** não alterar os números históricos de `Backlog/PlaningPoker.md` unilateralmente. Submeter na próxima reunião de Planning da equipe a re-estimativa formal dos novos itens antes do início da codificação da Fase 1 (estimativa preliminar sugerida para discussão: acréscimo de ~13 a 21 SP divididos entre Fase 1 — Auth `CITIZEN` + LGPD — e Fase 4 — Histórico Pessoal).
