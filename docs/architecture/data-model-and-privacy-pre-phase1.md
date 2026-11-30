# Modelo de Dados, Ciclo de Vida e Privacidade (Proposta Pré-Fase 1)

**Status:** Proposta formal pré-Fase 1 — pendente validação da equipe antes das migrações Alembic  
**Referência arquitetural:** [ADR-013](ADR-013-contas-opcionais-cidadao-e-historico.md), [module-boundaries.md](module-boundaries.md), [uml-er-proposto.mmd](uml-er-proposto.mmd)

> [!IMPORTANT]
> Nenhuma tabela de negócio das Fases 1–5 foi migrada ainda no banco de dados. Na Fase 0 (`Fase-0-do-projeto`), existem apenas a extensão `postgis`, os seis schemas lógicos (`auth`, `location`, `geo`, `registry`, `education`, `shared`) e a tabela `alembic_version`. Tudo abaixo constitui o **contrato proposto** para revisão antes da implementação.

---

## 1. Princípios de Modelagem (LGPD e Preservação do Anonimato)

1. **Uma única instância física PostgreSQL 16 + PostGIS** com seis schemas lógicos mantidos sem alteração (`auth`, `location`, `geo`, `registry`, `education`, `shared`), preservando **ADR-001** e **ADR-002**.
2. **`registry.disposal_records` não possui `user_id`**, `email`, `session_id`, `ip_address` nem qualquer identificador pessoal direto ou indireto.
3. **Separação física de vínculo opcional:** o histórico de um cidadão autenticado (`CITIZEN`) é modelado pela tabela separada `registry.citizen_disposal_links`, criada apenas quando o usuário autenticado escolhe vincular o descarte ao seu histórico (`link_to_account = true`).
4. **Agregados públicos sem identificação nominal:** estatísticas ambientais de impacto e volumes agregados leem exclusivamente dados não nominais (`registry.disposal_records` ou `shared`/projeções agregadas) e nunca expõem `citizen_disposal_links` nem números brutos internos da gestão de capacidade (`location.point_capacities`).
5. **Segregação contra visualização de gestores:** `POINT_MANAGER` gerencia capacidade e eventuais confirmações de seu ponto, mas não possui acesso de leitura à tabela `registry.citizen_disposal_links` nem ao histórico pessoal dos cidadãos.

---

## 2. Esquema Proposto (Schemas `auth` e `registry`)

### 2.1 Schema `auth`

#### `auth.users`
Armazena contas de todos os papéis (`CITIZEN`, `POINT_MANAGER`, `ADMIN`), com diferenciação explícita por `role`:

| Coluna | Tipo proposto | Restrições / Regras |
| :--- | :--- | :--- |
| `id` | `UUID` | PK (`gen_random_uuid()` ou UUIDv7) |
| `email` | `CITEXT` | `NOT NULL`, `UNIQUE` (para contas ativas; ver política de exclusão LGPD) |
| `password_hash` | `TEXT` | `NOT NULL` (Argon2id com salt único por usuário) |
| `display_name` | `VARCHAR(120)` | Opcional (`NULLABLE`), sem exigir nome civil completo para `CITIZEN` |
| `role` | `auth.user_role` | `NOT NULL`: `'CITIZEN' | 'POINT_MANAGER' | 'ADMIN'` |
| `active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` |
| `consent_privacy_at` | `TIMESTAMPTZ` | `NULLABLE` para seed administrativo; obrigatório (`NOT NULL` na regra de aplicação) no cadastro `CITIZEN` |
| `email_verified_at` | `TIMESTAMPTZ` | `NULLABLE` (preparado para confirmação de e-mail — ver seção de questões em aberto) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `deleted_at` | `TIMESTAMPTZ` | `NULLABLE` (suporte a anonimização / soft-delete auditável ou hard-delete conforme política LGPD) |

> **Coleta mínima LGPD:** para `CITIZEN`, **não** coletar CPF, RG, telefone, data de nascimento ou endereço residencial.

#### `auth.auth_sessions`
Controla refresh tokens rotativos e famílias de sessão:

| Coluna | Tipo proposto | Restrições / Regras |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | `NOT NULL`, FK -> `auth.users(id)` `ON DELETE CASCADE` |
| `refresh_hash` | `TEXT` | `NOT NULL`, `UNIQUE` (hash criptográfico SHA-256/HMAC do refresh token, nunca texto puro) |
| `refresh_family_id` | `UUID` | `NOT NULL` (identifica família de rotação para detecção de reuso) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` |
| `revoked_at` | `TIMESTAMPTZ` | `NULLABLE` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

#### `location.point_managers` (vínculo de ownership do gestor)
Mantido conforme `02_ARQUITETURA_E_PASTAS.md` / `03_SEGURANCA_AUTH_COOKIES.md`:
- `point_id UUID FK -> location.collection_points(id)` + `user_id UUID FK -> auth.users(id)`, PK composta `(point_id, user_id)`.
- Regra de domínio: apenas usuários com `role = 'POINT_MANAGER'` podem ser vinculados em `point_managers`. Um usuário `CITIZEN` nunca aparece nessa tabela.

---

### 2.2 Schema `registry`

#### `registry.disposal_records` (100% livre de `user_id`)
| Coluna | Tipo proposto | Restrições / Regras |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `point_id` | `UUID` | `NOT NULL`, FK -> `location.collection_points(id)` `ON DELETE RESTRICT` |
| `material_id` | `UUID` | `NOT NULL`, FK -> `location.materials(id)` `ON DELETE RESTRICT` |
| `quantity` | `NUMERIC(10, 2)` | `NOT NULL CHECK (quantity > 0)` |
| `unit` | `VARCHAR(16)` | `NOT NULL` (`'UNIT' | 'KG'`, alinhado ao catálogo de materiais) |
| `receipt_hash` | `CHAR(64)` | `NOT NULL`, `UNIQUE` (SHA-256 HMAC com pepper do servidor sobre o código de protocolo exibido uma única vez ao usuário) |
| `receipt_prefix` | `VARCHAR(12)` | Opcional apenas para suporte/UX se necessário, nunca revelando o código completo |
| `status` | `registry.disposal_status` | `NOT NULL DEFAULT 'REPORTED_UNVERIFIED'` |
| `notes` | `VARCHAR(280)` | `NULLABLE` (observação opcional sanitizada; orientação explícita na UI para não inserir dados pessoais) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

#### `registry.citizen_disposal_links` (vínculo opcional isolado)
| Coluna | Tipo proposto | Restrições / Regras |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | `NOT NULL`, FK -> `auth.users(id)` `ON DELETE CASCADE` |
| `disposal_record_id` | `UUID` | `NOT NULL`, `UNIQUE`, FK -> `registry.disposal_records(id)` `ON DELETE RESTRICT` |
| `linked_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `link_origin` | `registry.disposal_link_origin` | `NOT NULL DEFAULT 'AUTHENTICATED_SUBMIT'` (`'AUTHENTICATED_SUBMIT'` no MVP; `'PROTOCOL_CLAIM'` reservado e desabilitado no MVP) |

**Restrições críticas:**
- `UNIQUE (disposal_record_id)`: impede que um mesmo descarte seja vinculado a duas contas diferentes.
- `INDEX idx_citizen_links_user_created ON registry.citizen_disposal_links (user_id, linked_at DESC)`: acelera a listagem paginada do histórico pessoal.
- `ON DELETE CASCADE` em `user_id` e `ON DELETE RESTRICT` em `disposal_record_id`: se a conta do cidadão for excluída, os registros em `citizen_disposal_links` são apagados automaticamente sem apagar nem corromper `disposal_records`.

#### `registry.disposal_idempotency`
Preservada da especificação original (`04_CONTRATOS_API_E_DADOS.md`) para evitar envios duplicados por clique repetido ou instabilidade de rede:
- `(idempotency_key TEXT PRIMARY KEY, request_hash TEXT NOT NULL, disposal_record_id UUID REFERENCES registry.disposal_records(id), created_at TIMESTAMPTZ NOT NULL, expires_at TIMESTAMPTZ NOT NULL)`.

---

## 3. Fluxos e Ciclo de Vida dos Registros

### 3.1 Registro Anônimo (Visitante sem conta)
1. Usuário pesquisa ponto e seleciona material/quantidade.
2. Frontend envia `POST /api/v1/disposals` sem credenciais (`credentials: "omit"`).
3. Backend grava **apenas** em `registry.disposal_records` com `status = 'REPORTED_UNVERIFIED'` e gera protocolo aleatório de alta entropia (ex.: `ECO-XXXX-XXXX-XXXX`, >= 64–128 bits de entropia efetiva ou token criptográfico associado ao `receipt_hash`).
4. Backend retorna o protocolo **apenas na resposta de criação** (`201 Created`) e grava apenas `receipt_hash = HMAC_SHA256(pepper, normalized_protocol)` no banco.
5. **Nenhuma linha** é criada em `registry.citizen_disposal_links`.
6. Para consultar ou disputar posteriormente sem conta, o visitante usa `POST /api/v1/disposals/lookup` informando o protocolo em texto no corpo JSON (nunca na URL/query string para evitar vazamento em logs de acesso e histórico de navegador), limitado por rate limit estrito.

### 3.2 Registro Autenticado (`CITIZEN`)
1. Usuário faz login voluntário como `CITIZEN` (cookie `HttpOnly`).
2. Na tela de descarte, existe opção explícita: **"Salvar este descarte no meu histórico pessoal"** (`link_to_account: boolean`).
   - Se `link_to_account = true`: na mesma transação ACID do `POST /api/v1/disposals`, o backend insere em `registry.disposal_records` **e** em `registry.citizen_disposal_links` (`link_origin = 'AUTHENTICATED_SUBMIT'`).
   - Se `link_to_account = false`: grava apenas em `registry.disposal_records`, respeitando o direito de registrar anonimamente mesmo estando logado.
3. O cidadão consulta seu histórico em `GET /api/v1/disposals/history` com escopo estrito `WHERE cdl.user_id = current_user.id`.

### 3.3 Desvinculação Individual vs. Exclusão de Conta (LGPD)

| Ação do cidadão | Efeito em `auth.users` e `auth.auth_sessions` | Efeito em `registry.citizen_disposal_links` | Efeito em `registry.disposal_records` | Efeito nas métricas agregadas públicas |
| :--- | :--- | :--- | :--- | :--- |
| **Desvincular um registro (`DELETE /api/v1/disposals/history/{disposal_id}`)** | Nenhum | **Remove (`DELETE`)** a linha onde `disposal_record_id = :id AND user_id = current_user.id` | Preserva o registro operacional sem qualquer ligação com usuário; status permanece inalterado | Nenhum impacto (registro anônimo continua contabilizado em agregados anônimos se aplicável) |
| **Cancelar registro próprio (`POST /api/v1/disposals/history/{disposal_id}/cancel` ou via protocolo anônimo)** | Nenhum | Mantém ou permite desvincular em seguida conforme escolha do cidadão | Muda `status` para `'CANCELLED'` (se ainda em `'REPORTED_UNVERIFIED'`; não permitido após verificação física) | Registros `'CANCELLED'` são **excluídos** dos somatórios de descarte válido/impacto |
| **Excluir conta definitivamente (`DELETE /api/v1/auth/me`)** | Revoga todas as `auth_sessions`, remove `CITIZEN_DISPOSAL_LINKS` e remove/anonimiza `auth.users` (`email` substituído por hash/tombstone único irreversível ou hard-delete se não houver obrigações de auditoria) | **Remove (`DELETE CASCADE`)** todos os vínculos daquele `user_id` | **Intactos e permanentemente anônimos** (impossível reconstituir autoria após remoção do vínculo) | Nenhum impacto indevido nem perda de consistência histórica |

### 3.4 Vinculação Retroativa por Protocolo (`PROTOCOL_CLAIM`) — Análise de Riscos
- **Problema:** se qualquer conta `CITIZEN` pudesse reivindicar um protocolo anônimo já existente apenas digitando o código do recibo:
  1. **Risco de sequestro por terceiros / enumeração:** códigos curtos poderiam sofrer força bruta, permitindo roubo de registros alheios e futura apropriação de pontos.
  2. **Risco de gestor capturar pontos:** um gestor ou operador que tenha acesso visual ao comprovante do visitante poderia vincular o registro à própria conta pessoal.
  3. **Inconsistência LGPD:** um registro originalmente criado sob promessa de anonimato passaria a ser correlacionado retroativamente a uma conta sem prova de posse original.
- **Decisão recomendada para o MVP:** **NÃO habilitar vinculação retroativa (`PROTOCOL_CLAIM`) no MVP.** Apenas descartes submetidos já autenticado com `link_to_account = true` geram linha em `citizen_disposal_links`. Caso a equipe decida habilitar `PROTOCOL_CLAIM` pós-MVP, exigir:
  - protocolo de >= 128 bits de entropia **mais** token/PIN secundário impresso no recibo;
  - janela máxima curta (ex.: 24 horas);
  - `UNIQUE(disposal_record_id)` bloqueando qualquer registro já vinculado;
  - bloqueio de contas associadas a `POINT_MANAGER` e auditoria antifraude.

---

## 4. Estados do Descarte (`registry.disposal_status`)

Para evitar que relatos não verificados sejam exibidos como impacto ambiental confirmado ou futuramente gerem pontos indevidos, os estados devem ser estritamente diferenciados:

| Estado | Significado | Quem pode transicionar | Exibe no histórico do cidadão? | Entra em métricas públicas? | Elegível a futuras recompensas (pós-MVP)? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `REPORTED_UNVERIFIED` | Autodeclaração registrada no app/web pelo cidadão ou visitante anônimo, sem validação presencial. | Sistema na criação (`POST /api/v1/disposals`) | Sim, rotulado claramente como **"Registrado (aguardando verificação)"** | **Não** como impacto reciclado verificado (no máximo contagem separada de registros declarados, se explicitado) | **NUNCA** |
| `VERIFIED_RECEIPT` | Recebimento físico confirmado presencialmente pelo ponto autorizado no momento da entrega. | Somente `POINT_MANAGER` vinculado ao `point_id` (ou `ADMIN` auditado) — **escopo pós-MVP / Fase 4b** | Sim (**"Recebimento confirmado"**) | Sim (volume recebido confirmado) | Elegível apenas se houver regra antifraude adicional |
| `SENT_TO_RECYCLING` | Lote/item encaminhado pelo ponto para recicladora/destinação final registrada. | Somente `POINT_MANAGER` autorizado — **pós-MVP** | Sim (**"Encaminhado para reciclagem"**) | Sim | Elegível |
| `RECYCLED_VERIFIED` | Destinação/reciclagem final auditada/comprovada. | Somente `POINT_MANAGER` / `ADMIN` mediante evidência — **pós-MVP** | Sim (**"Reciclagem verificada"**) | Sim (métrica oficial verificável) | **Sim (evento principal)** |
| `CANCELLED` | Registro invalidado pelo autor (enquanto `REPORTED_UNVERIFIED`) ou rejeitado por inconsistência. | Autor (por vínculo autenticado ou prova do protocolo) enquanto `REPORTED_UNVERIFIED`, ou `ADMIN` | Sim se vinculado (até desvincular), rotulado como **"Cancelado"** | **Não** | **NUNCA** |

> **Regra de honestidade de dados:** no MVP inicial (enquanto não existir fluxo operacional de confirmação presencial `VERIFIED_RECEIPT`), a UI e a API não devem apresentar registros `REPORTED_UNVERIFIED` como "kg efetivamente reciclados". O rótulo deve permanecer explícito: *"Registro autodeclarado — confirmação presencial pendente"*.

---

## 5. Evolução Futura — Sistema de Pontos e Recompensas (Fora do MVP)

> [!NOTE]
> **Esta seção documenta apenas preparação arquitetural. Nenhuma tabela, rota, cálculo de pontuação ou UI de recompensas será implementada no MVP.**

### 5.1 Princípio Inegociável: Pontos Apenas por Confirmação Física
- **Nunca** conceder pontos no momento do `POST /api/v1/disposals` (`REPORTED_UNVERIFIED`), pois qualquer usuário poderia gerar milhares de autodeclarações falsas.
- Pontos só poderão nascer em resposta a **eventos de domínio de confirmação física ou destinação verificada** (ex.: `DisposalPhysicallyVerified` ou `DisposalRecycledVerified`), emitidos via `shared.outbox_events` após transição autorizada de estado em `registry.disposal_records`.

### 5.2 Arquitetura Futura Sugerida (Módulo `rewards`, schema dedicado ou `registry`/`shared`)
Quando o módulo `rewards` for priorizado após o MVP:
1. **Ledger imutável (`rewards.point_ledger`):**
   - `id UUID PK`, `user_id UUID FK -> auth.users(id)`, `disposal_record_id UUID FK -> registry.disposal_records(id)`, `event_type` (`EARN_PHYSICAL_VERIFY`, `REDEEM`, `REVERSAL`, `EXPIRE`), `points_delta INTEGER`, `idempotency_key TEXT UNIQUE`, `created_at TIMESTAMPTZ`.
   - Índice único parcial `UNIQUE (disposal_record_id) WHERE event_type = 'EARN_PHYSICAL_VERIFY'` garante **idempotência**: o mesmo descarte nunca pontua duas vezes, e um registro desvinculado antes da verificação ou sem conta `CITIZEN` elegível não gera crédito retroativo arbitrário.
2. **Controles antifraude obrigatórios antes de lançar recompensas:**
   - Um gestor (`POINT_MANAGER`) **não pode** confirmar descartes vinculados à própria conta pessoal (`link.user_id != verifier_user_id`), nem atuar em conluio sem trilha de auditoria (`shared.audit_log`).
   - Limites diários/semanais por usuário, por ponto e por tipo de material (teto físico compatível com capacidade).
   - Confirmação presencial ligada a código QR / token de entrega validado no ponto físico.
   - Reversão automática (`REVERSAL`) se um registro confirmado for contestado/anulado em auditoria.
3. **Efeito da exclusão de conta LGPD em um futuro programa de recompensas:**
   - Ao excluir conta (`DELETE /api/v1/auth/me`), saldo ativo e vínculos pessoais são encerrados/anonimizados conforme termos de uso do programa, preservando apenas registros fiscais/auditoria agregada estritamente exigidos sem expor identidade em métricas públicas.
