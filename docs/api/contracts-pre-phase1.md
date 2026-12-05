# Contratos de API e Matriz de Permissões (Proposta Pré-Fase 1)

**Status:** Proposta formal pré-Fase 1 — pendente aprovação antes da implementação  
**Referências:** [ADR-013](../architecture/ADR-013-contas-opcionais-cidadao-e-historico.md), [data-model-and-privacy-pre-phase1.md](../architecture/data-model-and-privacy-pre-phase1.md), [04_CONTRATOS_API_E_DADOS.md](../../../EcoCircuito/EcoCircuito_Pacote_Arquitetura/04_CONTRATOS_API_E_DADOS.md)

---

## 1. Inventário de Rotas: Implementadas vs. Propostas

> [!NOTE]
> **Atualização Pós-Implementação da Fase 1 (`feat/fase1-autenticacao`):** As rotas de health da Fase 0 e os endpoints `/api/v1/auth/*` descritos abaixo estão **implementados e testados** contra PostgreSQL (`ecocircuito_test`). As rotas de capacidade (Fase 2), busca geográfica (Fase 3), descarte/histórico (Fase 4) e educação (Fase 5) permanecem como **propostas não implementadas**.

| Rota | Estado atual | Fase alvo |
| :--- | :--- | :--- |
| `GET /api/v1/health/live` | **Implementada (Fase 0)** | Fase 0 |
| `GET /api/v1/health/ready` | **Implementada (Fase 0)** | Fase 0 |
| `GET /api/v1/auth/csrf` | **Implementada e Testada (Fase 1)** | Fase 1 |
| `POST /api/v1/auth/register` | **Implementada e Testada (Fase 1 — apenas `CITIZEN`)** | Fase 1 |
| `POST /api/v1/auth/login` | **Implementada e Testada (Fase 1)** | Fase 1 |
| `POST /api/v1/auth/logout` | **Implementada e Testada (Fase 1)** | Fase 1 |
| `POST /api/v1/auth/refresh` | **Implementada e Testada (Fase 1)** | Fase 1 |
| `GET /api/v1/auth/me` | **Implementada e Testada (Fase 1)** | Fase 1 |
| `DELETE /api/v1/auth/me` | **Implementada e Testada (Fase 1 — LGPD `CITIZEN`)** | Fase 1 |
| `GET /api/v1/points/search`, `GET /api/v1/points/{id}` | **Proposta (busca geoespacial completa)** | Fase 3 |
| `GET /api/v1/materials`, `GET /api/v1/points/availability`, `GET /api/v1/points/{id}/availability` | **Implementada e Testada (Fase 2)** | Fase 2 |
| `GET /api/v1/manager/points`, `GET /api/v1/manager/points/directory`, `GET /api/v1/manager/points/{id}/capacity`, `PATCH /api/v1/points/{id}/capacity` | **Implementada e Testada (Fase 2)** | Fase 2 |
| `GET /api/v1/manager/requests`, `POST /api/v1/manager/requests/new-point`, `POST /api/v1/manager/requests/link-existing` | **Implementada e Testada (Fase 2b)** | Fase 2 |
| `GET/POST /api/v1/admin/points`, `PATCH /api/v1/admin/points/{id}/verification`, `GET /api/v1/admin/managers`, `POST/DELETE /api/v1/admin/points/{id}/managers` | **Implementada e Testada (Fase 2)** | Fase 2 |
| `GET /api/v1/admin/requests`, `POST /api/v1/admin/requests/{id}/approve`, `POST /api/v1/admin/requests/{id}/reject` | **Implementada e Testada (Fase 2b)** | Fase 2 |
| `POST /api/v1/disposals`, `POST /api/v1/disposals/lookup` | **Proposta** | Fase 4 |
| `GET /api/v1/disposals/history`, `GET /api/v1/disposals/history/{id}`, `DELETE /api/v1/disposals/history/{id}` | **Proposta (nova decisão `RF04-REV`)** | Fase 4 |
| `GET /api/v1/education/articles` | **Proposta** | Fase 5 |

---

## 2. Contratos Propostos — Autenticação (`auth`)

### `GET /api/v1/auth/csrf`
- **Acesso:** Público.
- **Comportamento:** Define cookie `csrf_token` (`SameSite=Lax`, `Secure` em produção, legível por JS apenas se double-submit, ou devolvido no body para header `X-CSRF-Token`).
- **Resposta `200 OK`:** `{ "csrf_token": "<token>" }`.

### `POST /api/v1/auth/register` (restrito exclusivamente a `CITIZEN`)
- **Acesso:** Público (protegido por `Origin` + `X-CSRF-Token` + rate limit estrito por IP).
- **Schema Pydantic (`extra="forbid"`):**
  ```json
  {
    "email": "cidadao@exemplo.com",
    "password": "SenhaForte!2026",
    "display_name": "Ana",
    "consent_privacy": true
  }
  ```
- **Regras obrigatórias:**
  - Qualquer envio de `role`, `is_admin`, `point_ids` ou campos desconhecidos retorna **`422 Unprocessable Entity`** (`extra="forbid"`).
  - O backend fixa `role = "CITIZEN"`. **Nunca** cria `POINT_MANAGER` nem `ADMIN`.
  - `consent_privacy` deve ser obrigatoriamente `true`; se `false`, retorna `422`.
  - Para mitigar enumeração de e-mails, avaliar resposta genérica ou retorno controlado com throttle; se retornar conflito no MVP, manter rate limit + mensagem neutra sem confirmar dados adicionais da conta.
- **Resposta `201 Created`:** define cookies `HttpOnly` de sessão (`access_token`, `refresh_token`) e retorna `{ "id": "...", "role": "CITIZEN", "display_name": "Ana", "email_verified": false }` (sem retornar `password_hash`).

### `POST /api/v1/auth/login`
- **Acesso:** Público (com rate limit por IP + e-mail normalizado).
- **Payload:** `{ "email": "...", "password": "..." }`.
- **Comportamento:** valida Argon2id em tempo seguro, gera `access_token` (15 min, `HttpOnly`) e `refresh_token` rotativo associado a `refresh_family_id` (`auth.auth_sessions`), aplicável a `CITIZEN`, `POINT_MANAGER` e `ADMIN`.
- **Resposta `200 OK`:** `{ "id": "...", "role": "CITIZEN|POINT_MANAGER|ADMIN", "display_name": "...", "managed_point_ids": [...] }` (`managed_point_ids` vazio para `CITIZEN`).

### `POST /api/v1/auth/refresh`
- **Acesso:** Usuário com cookie de refresh válido + validação de `Origin`/`X-CSRF-Token`.
- **Comportamento:** rotaciona `refresh_token`; se detectar reuso de token já rotacionado/revogado, **revoga toda a família (`refresh_family_id`)** e retorna `401 Unauthorized`.

### `POST /api/v1/auth/logout`
- **Acesso:** Autenticado (`X-CSRF-Token`).
- **Comportamento:** revoga a sessão atual em `auth.auth_sessions` e limpa os cookies de autenticação (`Max-Age=0`).

### `GET /api/v1/auth/me`
- **Acesso:** Autenticado (`CITIZEN`, `POINT_MANAGER`, `ADMIN`).
- **Resposta `200 OK`:** `{ "id": "...", "email": "...", "display_name": "...", "role": "...", "email_verified": false, "managed_point_ids": [...] }`.

### `DELETE /api/v1/auth/me` (Exclusão definitiva LGPD)
- **Acesso:** Autenticado como `CITIZEN` (para `POINT_MANAGER`/`ADMIN`, exigir desligamento administrativo prévio de pontos vinculados ou fluxo próprio para evitar deixar pontos ativos órfãos).
- **Regras de segurança:** exigir **reautenticação recente** ou confirmação explícita de senha no corpo (`{ "current_password": "...", "confirm_deletion": true }`) + `X-CSRF-Token`.
- **Efeito transacional:**
  1. Revoga todas as linhas do usuário em `auth.auth_sessions`.
  2. Exclui todos os vínculos pessoais em `registry.citizen_disposal_links` (`ON DELETE CASCADE`).
  3. Remove/anonimiza dados pessoais em `auth.users`.
  4. **Preserva** `registry.disposal_records` intactos e sem qualquer identificador pessoal.
  5. Limpa cookies e retorna `204 No Content`.

---

## 3. Contratos Propostos — Descarte e Histórico (`registry`)

### `POST /api/v1/disposals`
- **Acesso:** Visitante anônimo **ou** `CITIZEN` autenticado. (Opcionalmente aceita header `Idempotency-Key`.)
- **Payload:**
  ```json
  {
    "point_id": "uuid",
    "material_id": "uuid",
    "quantity": 2.0,
    "unit": "UNIT",
    "notes": "Monitor LCD sem cabo",
    "link_to_account": false
  }
  ```
- **Regras:**
  - Se não houver usuário autenticado (ou `link_to_account` for `false`): grava **somente** em `registry.disposal_records` com `status = "REPORTED_UNVERIFIED"` e retorna `receipt_protocol` **uma única vez**.
  - Se houver usuário autenticado com papel `CITIZEN` **e** `link_to_account === true`: na mesma transação, grava `registry.disposal_records` e cria registro em `registry.citizen_disposal_links(user_id, disposal_record_id, link_origin='AUTHENTICATED_SUBMIT')`.
  - Se um `POINT_MANAGER` autenticado tentar usar `link_to_account: true` em ponto que ele mesmo gerencia, **bloquear ou impedir mistura de papéis operacionais** (ou exigir que gestor use conta pessoal separada caso queira histórico como cidadão — decisão a confirmar com a equipe).
- **Resposta `201 Created`:**
  ```json
  {
    "disposal_id": "uuid",
    "status": "REPORTED_UNVERIFIED",
    "linked_to_account": false,
    "receipt_protocol": "ECO-9F3K-7M2P-4Q8X",
    "created_at": "2026-11-30T21:00:00Z"
  }
  ```

### `POST /api/v1/disposals/lookup`
- **Acesso:** Público (rate limit rigoroso por IP para impedir brute-force de protocolos).
- **Por que `POST` em vez de `GET ?protocol=...`?** Evita que o código do protocolo apareça em URLs, logs de proxy, histórico do navegador e headers `Referer`.
- **Payload:** `{ "receipt_protocol": "ECO-9F3K-7M2P-4Q8X" }`.
- **Resposta `200 OK`:** retorna resumo **não pessoal** (`point_name`, `material_name`, `quantity`, `unit`, `status`, `created_at`). Retorna `404` genérico se inválido.

### `GET /api/v1/disposals/history`
- **Acesso:** Exclusivo `CITIZEN` autenticado (`403` para `POINT_MANAGER` ou `ADMIN` nesta rota pessoal, ou escopo estrito ao próprio `user_id` sem jamais permitir parâmetro `?user_id=...`).
- **Query params permitidos:** `page`, `page_size`, `status` (filtro opcional). **Nunca** aceitar `user_id` na query string.
- **Resposta `200 OK`:** lista paginada somente dos registros em `registry.citizen_disposal_links WHERE user_id = current_user.id`.

### `GET /api/v1/disposals/history/{disposal_id}`
- **Acesso:** Exclusivo `CITIZEN` dono do vínculo. Se não existir vínculo para `(current_user.id, disposal_id)`, retornar **`404 Not Found`** (anti-IDOR).

### `DELETE /api/v1/disposals/history/{disposal_id}`
- **Acesso:** Exclusivo `CITIZEN` dono do vínculo (`X-CSRF-Token`).
- **Comportamento:** executa `DELETE FROM registry.citizen_disposal_links WHERE user_id = current_user.id AND disposal_record_id = :disposal_id`. Não apaga o `disposal_record`. Retorna `204 No Content`.

---

## 4. Matriz de Permissões (RBAC + Ownership)

| Ação / Recurso | `ANONYMOUS` | `CITIZEN` | `POINT_MANAGER` | `ADMIN` |
| :--- | :---: | :---: | :---: | :---: |
| Buscar pontos públicos (`/points/search`, `/points/{id}`, `/materials`) | Permitido | Permitido | Permitido | Permitido |
| Enviar sugestão pública de ponto (`POST /points/suggestions`) | Permitido (CSRF + rate limit) | Permitido (sem promover papel) | Permitido (sem vínculo gestor) | Permitido |
| Consultar estatísticas públicas agregadas | Permitido | Permitido | Permitido | Permitido |
| Registrar descarte anônimo (`link_to_account=false`) | Permitido | Permitido | Permitido (sem vínculo) | Permitido (sem vínculo) |
| Consultar descarte por protocolo (`POST /disposals/lookup`) | Permitido | Permitido | Permitido | Permitido |
| Criar conta via `POST /api/v1/auth/register` (`CITIZEN`) | Permitido | N/A | N/A | N/A |
| Registrar descarte vinculado (`link_to_account=true`) | Negado (`401`) | Permitido | Negado (`403` recomendado) | Negado (`403` recomendado) |
| Ler / desvincular próprio histórico (`GET/DELETE /disposals/history*`) | Negado (`401`) | Somente próprio (`user_id == sub`) | Negado (`403`) | Negado (`403`) |
| Ler histórico pessoal de outro cidadão | Negado (`401`) | Negado (`404` anti-IDOR) | Negado (`403/404`) | Negado (`403` por padrão) |
| Excluir própria conta cidadão (`DELETE /api/v1/auth/me`) | Negado (`401`) | Permitido | Fluxo admin específico | Fluxo admin específico |
| Atualizar capacidade/status de ponto (`PATCH /points/{id}/capacity`) | Negado (`401`) | Negado (`403`) | Somente pontos em `point_managers` (sem alterar `max_capacity` já configurado) | Permitido (auditado, respeitando limite rígido) |
| Criar/verificar pontos, ajustar `max_capacity` ou localização (`/admin/points/*`), moderar solicitações e sugestões (`/admin/requests*`, `/admin/suggestions*`) | Negado (`401`) | Negado (`403`) | Negado (`403`) | Permitido (auditado) |
| Solicitar cadastro de novo ponto, vínculo ou alteração de `max_capacity` (`/manager/requests*`) | Negado (`401`) | Negado (`403`) | Somente próprias solicitações (`requester_user_id == sub`) | Negado (`403`) |
| Visualizar números brutos internos de capacidade de um ponto | Negado | Negado | Somente próprios pontos | Permitido |

---

## 5. Questão Arquitetural em Aberto: Confirmação de E-mail e Recuperação de Senha

| Mecanismo | Risco se omitido | Custo no MVP | Decisão recomendada |
| :--- | :--- | :--- | :--- |
| **Confirmação de e-mail (`email_verified_at`)** | Alguém pode cadastrar e-mail de terceiro e bloquear aquele e-mail na tabela `auth.users`, além de não haver canal verificado para recuperação. | Exige provedor SMTP/transacional + tokens de verificação + tela de reenvio. | **No MVP acadêmico:** manter coluna `email_verified_at` no schema desde a Fase 1, mas permitir login inicial se não houver servidor SMTP configurado em ambiente local/acadêmico (ou habilitar flag `AUTH_REQUIRE_EMAIL_VERIFICATION=false` em dev/MVP e `true` quando SMTP estiver disponível). **Decisão pendente de aprovação da equipe.** |
| **Recuperação de senha ("Esqueci minha senha")** | Usuários que esquecerem a senha perdem acesso ao histórico pessoal e precisam criar outra conta. | Exige envio seguro de e-mail com token temporário hashado de uso único (nunca link previsível). | **Post-MVP (ou Fase 1b se houver SMTP):** documentar endpoint `POST /api/v1/auth/password-reset/request` e `/confirm` sem implementar SMTP fake no MVP; em ambiente acadêmico controlado sem SMTP, administrador não deve "ler senhas" — no máximo acionar reset seguro ou desativação. |

- `PATCH /api/v1/points/{point_id}/capacity` — **Exclusivo `POINT_MANAGER` vinculado ou `ADMIN`** + `Origin` + `X-CSRF-Token`. Recebe `{ "material_id", "unit", "max_capacity", "current_volume", "expected_version", "confirm_overcapacity": false, "overcapacity_reason": null }` (`extra="forbid"`).
  - **Regra rígida:** qualquer tentativa de gravar `current_volume > max_capacity` fora de uma redução corretiva de sobrecarga histórica pré-existente é rejeitada com **`422 CAPACITY_LIMIT_EXCEEDED`** (`"A quantidade informada ultrapassa a capacidade máxima permitida para este material."`), inclusive quando campos legados `confirm_overcapacity` ou `overcapacity_reason` são informados.
  - Em registros históricos pré-existentes com `previous_volume > previous_max_capacity`, aumentos (`new_volume > previous_volume`) e reenvios sem redução (`new_volume == previous_volume`) retornam `422 CAPACITY_LIMIT_EXCEEDED`; apenas **reduções corretivas** (`0 <= new_volume < previous_volume`) são aceitas até regularizar (`new_volume <= max_capacity`).
  - Após a configuração inicial de `max_capacity` para o material, tentativas de alterar `max_capacity` via esta rota retornam **`403 MAX_CAPACITY_CHANGE_RESTRICTED`**.
  - O catálogo público (`/points/availability` e `/points/{id}/availability`) continua retornando apenas estados categóricos (`AVAILABLE`, `NEAR_LIMIT`, `FULL`, `NOT_INFORMED`), sem expor números brutos ou trilhas de auditoria.

---

## 6. Contratos Implementados — Solicitações de Novos Pontos, Vínculos e Limite Máximo (`location.point_requests`)

- `GET /api/v1/manager/points/directory?q=...` — **Exclusivo `POINT_MANAGER`**. Lista pontos não suspensos (`DRAFT`/`VERIFIED`) apenas com identificação segura (`id`, `name`, `address`, `neighborhood`, `city`, `state`, `opening_hours`, `publication_status`, `already_assigned`, `has_pending_request`), sem volumes nem gestores de terceiros.
- `GET /api/v1/manager/requests` — **Exclusivo `POINT_MANAGER`**. Retorna somente solicitações com `requester_user_id == current_user.id` (`NEW_POINT`, `LINK_EXISTING`, `CAPACITY_LIMIT_CHANGE`), incluindo `review_note`, `target_material_id`, `target_material_name`, `proposed_max_capacity` e resumo do ponto alvo.
- `POST /api/v1/manager/requests/new-point` — **Exclusivo `POINT_MANAGER`** + `Origin` + `X-CSRF-Token`. Recebe DTO estrito (`extra="forbid"`) com dados do ponto proposto (`name`, `address`, `neighborhood`, `city`, `state`, `latitude`/`longitude` pareadas, `opening_hours`, `receiving_cost`, `receiving_cost_details`, `request_notes`). Retorna `201 Created` (`PENDING`), `409 REQUEST_DUPLICATE_PENDING` ou `422 INVALID_COORDINATES`. Nunca cria nem publica ponto diretamente.
- `POST /api/v1/manager/requests/link-existing` — **Exclusivo `POINT_MANAGER`** + `Origin` + `X-CSRF-Token`. Recebe `{ "point_id": "uuid", "request_notes": "..." }` (`extra="forbid"`). Retorna `201 Created` (`PENDING`), `404 POINT_NOT_FOUND`, `409 MANAGER_ALREADY_ASSIGNED` ou `409 REQUEST_DUPLICATE_PENDING`.
- `POST /api/v1/manager/requests/capacity-limit` — **Exclusivo `POINT_MANAGER`** + `Origin` + `X-CSRF-Token`. Recebe `{ "point_id": "uuid", "material_id": "uuid", "proposed_max_capacity": 180, "request_notes": "..." }` (`extra="forbid"`, `request_notes` >= 10 caracteres). Retorna `201 Created` (`CAPACITY_LIMIT_CHANGE`, `PENDING`), `409 REQUEST_DUPLICATE_PENDING` ou `422 CAPACITY_LIMIT_EXCEEDED`.
- `PATCH /api/v1/admin/points/{point_id}/capacity-limit` — **Exclusivo `ADMIN`** + `Origin` + `X-CSRF-Token`. Recebe `{ "material_id": "uuid", "new_max_capacity": 200, "expected_version": 6, "reason": "..." }` (`reason` >= 10 caracteres, `extra="forbid"`). Atualiza `max_capacity` sob trava `FOR UPDATE`, grava `audit_note` em `location.capacity_audit` e emite `MaxCapacityUpdated` em `shared.outbox_events`.
- `GET /api/v1/admin/requests?status_filter=PENDING|APPROVED|REJECTED` — **Exclusivo `ADMIN`**. Lista solicitações com identificação do solicitante (`requester`), revisor (`reviewer`), ponto alvo (`target_point`) e dados de limite proposto (`CAPACITY_LIMIT_CHANGE`).
- `POST /api/v1/admin/requests/{request_id}/approve` — **Exclusivo `ADMIN`** + `Origin` + `X-CSRF-Token`. Recebe `{ "review_note": "..." }` opcional (`extra="forbid"`). Executa trava `FOR UPDATE`:
  - Em `NEW_POINT`: cria o ponto em `location.collection_points` com `publication_status = "DRAFT"` (nunca `VERIFIED` automático), vincula o solicitante em `location.point_managers` e emite eventos na `shared.outbox_events`.
  - Em `LINK_EXISTING`: vincula o solicitante sem alterar dados cadastrais nem status de publicação do ponto existente.
  - Em `CAPACITY_LIMIT_CHANGE`: aplica `proposed_max_capacity` no material alvo com atualização de `audit_note`, emissão de `MaxCapacityUpdated` e sem alteração automática de `publication_status`.
  - Retorna `404 REQUEST_NOT_FOUND` ou `409 REQUEST_ALREADY_DECIDED` / `MANAGER_ALREADY_ASSIGNED`.
- `POST /api/v1/admin/requests/{request_id}/reject` — **Exclusivo `ADMIN`** + `Origin` + `X-CSRF-Token`. Recebe `{ "review_note": "..." }` (`min_length=4`, `extra="forbid"`). Marca `REJECTED` com trava `FOR UPDATE` e emite `PointRequestRejected`.

---

## 7. Contratos Implementados — Busca Geoespacial Pública e Sugestões de Cidadãos (Fase 3)

- `GET /api/v1/points/search` — **Público (sem login)**. Parâmetros: `lat`, `lon` (default Rio Tinto–PB `-6.81136, -35.07543`), `radius_km` (`1..100`, default `30`), `q`, `material_id`, `availability`, `only_available`, `only_free`, `page` (`>= 1`), `page_size` (`1..50`).
  - Executa `ST_DWithin` e `ST_Distance` no PostGIS exclusivamente sobre pontos `VERIFIED` com `geo_position` válida, ordenados por `distance_meters ASC`.
  - Nunca expõe volumes brutos ou dados de gestores.
- `GET /api/v1/points/{point_id}` — **Público (sem login)**. Retorna detalhes públicos de um ponto `VERIFIED` (`404` para `DRAFT`/`SUSPENDED`), expondo `has_coordinates = false` e `latitude/longitude = null` quando ausentes.
- `PATCH /api/v1/admin/points/{point_id}/location` — **Exclusivo `ADMIN`** + `Origin` + `X-CSRF-Token`. Recebe `{ "latitude", "longitude", "confirm_location": true }` (`extra="forbid"`). Complementa ou corrige coordenadas geográficas após confirmação explícita.
- `POST /api/v1/points/suggestions` — **Público (anônimo ou `CITIZEN`)** + `Origin` + `X-CSRF-Token` + Rate limit por IP (`429`). Grava em `location.point_suggestions` (`PENDING`), bloqueia duplicatas pendentes (`409 SUGGESTION_DUPLICATE_PENDING`) e nunca publica ou promove papel.
- `GET /api/v1/admin/suggestions?status_filter=PENDING|APPROVED|REJECTED` — **Exclusivo `ADMIN`**. Lista sugestões com alertas automáticos de possível duplicidade (`potential_duplicates` via `ST_DWithin <= 500 m` e nome/endereço).
- `POST /api/v1/admin/suggestions/{suggestion_id}/approve` — **Exclusivo `ADMIN`** + `Origin` + `X-CSRF-Token`. Recebe `{ "action": "CREATE_DRAFT" | "LINK_EXISTING", "existing_point_id": null, "review_note": "..." }`. Cria ponto exclusivamente em `DRAFT` sem gestor ou vincula a existente.
- `POST /api/v1/admin/suggestions/{suggestion_id}/reject` — **Exclusivo `ADMIN`** + `Origin` + `X-CSRF-Token`. Recebe `{ "review_note": "..." }` (`min_length=4`). Marca como `REJECTED` e grava outbox `PointSuggestionRejected`.
