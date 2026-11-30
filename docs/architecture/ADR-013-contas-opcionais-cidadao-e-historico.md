# ADR-013 — Contas opcionais para cidadãos e histórico pessoal de descartes, preservando o registro anônimo

**Status:** Proposta formal pré-Fase 1 — pendente aprovação da equipe  
**Data:** 30/11/2026  
**Relação com ADRs anteriores:** Emenda parcialmente **ADR-005** e **ADR-007** sem apagar o histórico original; preserva integralmente **ADR-001**, **ADR-003**, **ADR-004**, **ADR-006**, **ADR-008** e **ADR-009**.

---

## 1. Contexto
Na Fase 0 (`docs/architecture/ADRs.md` e pacote arquitetural original `01_ANALISE_DOS_ARTEFATOS.md` / `03_SEGURANCA_AUTH_COOKIES.md`), o papel autenticado `CITIZEN` foi deixado fora do MVP para priorizar o registro anônimo (`RF11` / `RF12`) e evitar o conflito direto com `RF04` ("Histórico de Descartes" em `Backlog/UserStories.md`).  
Após a conclusão da Etapa 0.5 (`feat/integracao-frontend-base`, commit `b045e86`), definiu-se uma nova decisão de produto: permitir que cidadãos criem **contas opcionais** para acompanhar seu histórico pessoal de descartes e preparar a base estrutural para um futuro sistema de pontos/recompensas (que **não** será implementado neste MVP).

## 2. Problema
Como introduzir contas opcionais de cidadão (`CITIZEN`) e histórico pessoal rastreável (`RF04`) no mesmo monólito modular e banco PostgreSQL **sem**:
1. Quebrar o fluxo de consulta pública e registro verdadeiramente anônimo (`RF11`, `ModelosPersona.md` — persona Gemilson);
2. Adicionar `user_id` obrigatório em `registry.disposal_records`, o que contaminaria registros anônimos com estrutura identitária ou facilitaria correlação indevida;
3. Permitir autocadastro de gestores/administradores ou atribuição de recompensas por autodeclaração (`REPORTED_UNVERIFIED`).

## 3. Alternativas Avaliadas
- **Alternativa A — Coluna `user_id NULLABLE` diretamente em `registry.disposal_records`:**
  - *Vantagens:* menor número de tabelas.
  - *Desvantagens:* mistura dados identificáveis (FK para `auth.users`) dentro da tabela projetada para registros anônimos, aumentando risco de vazamento em queries agregadas, exigindo `UPDATE` direto em `disposal_records` durante exclusão/desvinculação LGPD e dificultando auditoria separada de vínculo. **Rejeitada.**
- **Alternativa B — Tabela de vínculo opcional isolada `registry.citizen_disposal_links` (ESCOLHIDA):**
  - `registry.disposal_records` permanece **100% livre de `user_id`**, IP, e-mail ou `session_id`.
  - Uma tabela separada `registry.citizen_disposal_links(id, user_id, disposal_record_id, linked_at, link_origin)` associa exclusivamente registros de cidadãos autenticados que optarem pelo vínculo.
  - *Vantagens:* separação física entre dado operacional/estatístico anônimo e vínculo pessoal; exclusão LGPD remove apenas os vínculos sem destruir ou adulterar métricas agregadas; `UNIQUE(disposal_record_id)` impede que o mesmo descarte seja reivindicado por mais de uma conta (base antifraude para futuras recompensas).
- **Alternativa C — Manter cidadão 100% sem conta no MVP:**
  - *Desvantagens:* não atende à nova decisão de produto nem resgata `RF04` e a US Ética de exclusão de conta/histórico do cidadão. **Rejeitada.**

## 4. Decisão Proposta
Adotar o papel opcional **`CITIZEN`** em `auth.users` com cadastro público restrito exclusivamente a `CITIZEN`, mantendo **Visitante Anônimo** como fluxo padrão sem login e modelando o histórico pessoal através da tabela separada **`registry.citizen_disposal_links`** (proposta sujeita à aprovação da equipe antes da migração da Fase 1/4).

## 5. Justificativa
A separação em `registry.citizen_disposal_links` preserva a garantia ética e técnica de que nenhum dado pessoal reside em `registry.disposal_records`, simplifica a conformidade com a LGPD (desvinculação e exclusão de conta) e cria uma fronteira limpa para futuras recompensas baseadas apenas em eventos confirmados fisicamente.

## 6. Consequências Positivas
- Visitantes anônimos continuam pesquisando e registrando descartes sem login nem criação de vínculo pessoal.
- Cidadãos cadastrados acompanham o status real de seus registros (`REPORTED_UNVERIFIED` e futuras evoluções de verificação).
- Exclusão de conta ou desvinculação remove o laço pessoal sem perder consistência referencial nem inflar/apagar totais agregados anônimos.
- Impede duplicação de vínculo sobre o mesmo `disposal_record_id` (`UNIQUE`).

## 7. Riscos e Mitigações
1. **Risco de escalonamento de privilégio no cadastro público (`POST /api/v1/auth/register`):** mitigado ignorando/rejeitando qualquer campo `role` no payload (`extra="forbid"`) e atribuindo `CITIZEN` no backend.
2. **Risco de vinculação indevida / apropriação de protocolo anônimo:** caso no futuro se permita vincular um protocolo anônimo a uma conta, terceiros (ou gestores que visualizem o código) poderiam reivindicá-lo. **Decisão conservadora para o MVP:** novos descartes autenticados criam o vínculo atomicamente no `POST /api/v1/disposals` (mediante opt-in explícito); **vinculação retroativa por protocolo anônimo fica fora do MVP** (ou exige segredo secundário de posse e janela curta pós-MVP).
3. **Risco de gestor consultar histórico nominal de cidadãos:** mitigado bloqueando acesso de `POINT_MANAGER` a `registry.citizen_disposal_links` e mantendo rotas de histórico estritamente com ownership `link.user_id == current_user.id`.
4. **Risco de impacto no cronograma da Fase 1 e 4:** cadastro de `CITIZEN`, exclusão LGPD e histórico ampliam o escopo além dos 68 SP originais do Planning Poker.

## 8. Controles de Privacidade (LGPD)
- Cadastro voluntário com consentimento explícito (checkbox nunca pré-marcado) e coleta mínima (`email`, `password_hash`, `display_name` opcional/mínimo — sem CPF, telefone ou endereço residencial).
- `POST /api/v1/disposals` exige intenção explícita para vincular à conta autenticada (`link_to_account: true`) quando houver sessão `CITIZEN`; registros anônimos usam `credentials: "omit"` e não geram linha em `citizen_disposal_links`.
- Exclusão de vínculo individual (`DELETE /api/v1/disposals/history/{disposal_id}`) apaga apenas a linha em `citizen_disposal_links`.
- Exclusão de conta (`DELETE /api/v1/auth/me`) revoga todas as sessões, apaga vínculos em `citizen_disposal_links` e apaga/anonimiza PII em `auth.users`.

## 9. Impacto nas User Stories
- Resgata **`RF04`** (Histórico de Descartes) de forma compatível com **`RF11`** (Privacidade no Registro) e **`RF12`** (Registro e Confirmação), sem manter `RF04` em conflito silencioso.
- Atende às US Éticas de *Autonomia e Exclusão Definitiva de Conta e Histórico* e *Consentimento e Controle sobre os Dados Pessoais* também para o perfil `CITIZEN`.

## 10. Impacto no Backend e Frontend
- **Backend:** adiciona papel `CITIZEN` em `auth.users`, endpoint `POST /api/v1/auth/register` (restrito a `CITIZEN`), `DELETE /api/v1/auth/me`, tabela `registry.citizen_disposal_links` e endpoints de histórico do cidadão (Fase 4).
- **Frontend:** adapta `AuthModal.tsx` (cadastro/login opcional de cidadão separado de login institucional do responsável), `Header.tsx`, `DisposalSection.tsx` (toggle opt-in quando autenticado como `CITIZEN`) e futura página `/historico`.

## 11. Reversibilidade
**Alta.** Como `registry.citizen_disposal_links` é uma tabela isolada e `registry.disposal_records` não carrega `user_id`, é possível desativar o cadastro/histórico de `CITIZEN` sem migração destrutiva nos registros centrais de descarte.

## 12. Questões Pendentes de Aprovação da Equipe
1. Aprovação formal da criação do endpoint `POST /api/v1/auth/register` (apenas `CITIZEN`) na Fase 1 e re-estimativa dos Story Points além dos 68 SP originais de `Backlog/PlaningPoker.md`.
2. Política de confirmação de e-mail e recuperação de senha para o MVP vs pós-MVP.
3. Confirmação de que vinculação retroativa de protocolo anônimo (`PROTOCOL_CLAIM`) fica adiada para pós-MVP.
4. Confirmação de que `VERIFIED_RECEIPT` (confirmação física pelo gestor) fica fora da Fase 1/MVP inicial até definição de controles antifraude.
