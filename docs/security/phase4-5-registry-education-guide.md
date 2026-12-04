# EcoCircuito — Guia Técnico Final das Fases 4 e 5 (Protocolos, Validação, Reivindicação e Educação Ambiental)

## 1. Visão Geral Arquitetural (ADR-013 + ADR-014)

A etapa final integra **Fase 4 (`registry`)** e **Fase 5 (`education`)** preservando Clean Architecture (`domain/`, `application/`, `infrastructure/`, `presentation/`), isolamento modular sem importações cruzadas entre módulos e persistência integral em PostgreSQL/PostGIS (`alembic` revisões `0009_phase4_5_registry_edu` e `0010_p45_validation_claim`).

- **Protocolo textual sem QR Code:** todos os registros recebem protocolo público único (`ECO-XXXX-XXXX-XXXX`, alta entropia via CSPRNG, armazenado somente como HMAC-SHA256 + prefixo visual). **Gerar protocolo não comprova entrega.**
- **Credencial privada de vinculação retroativa:** para descartes web anônimos (`WEB_ANONYMOUS`), é gerada uma credencial independente (`CLM-XXXX-XXXX-XXXX-XXXX`, uso único, validade configurável, exibida uma única vez, armazenada apenas por HMAC-SHA256 com separação de domínio).
- **Registros presenciais do gestor (`MANAGER_IN_PERSON`):** o gestor autenticado por um ponto cria descartes presenciais anônimos (`confirm_immediately = true` → `VERIFIED_RECEIPT` ou `false` → `PENDING_VALIDATION`), **sem** gerar vinculação retroativa automática na tela do ponto nem vincular contas de terceiros digitando nome/e-mail/telefone (mitigando fraude interna e ausência de OTP/SMS/e-mail no MVP).
- **Validação física e separação de capacidade:** apenas o gestor vinculado ao ponto (`location.point_managers`) pode confirmar ou recusar protocolos daquele ponto (`403` cruzado; autovalidação proibida). Nenhuma operação de `registry` altera silenciosamente `location.point_capacities.current_volume`.
- **Pontuação auditável baseada em extrato:** saldo derivado por `SUM(points_delta)` em `registry.citizen_points_ledger` com chave `idempotency_key` única (`credit:{disposal_id}` / `reversal:{disposal_id}`). Conforme regra de produto, o programa inicia **inativo (`is_active = false`, pesos `0.00`)** até publicação explícita das regras administrativas.

---

## 2. Banco de Dados e Migrações (`0009` e `0010`)

- **`0009_phase4_5_registry_edu`:** criou `registry.disposal_records`, `registry.citizen_disposal_links` (`user_id ON DELETE CASCADE`), `registry.disposal_idempotency` e `education.articles` (com 4 guias publicados baseados em PNRS, ABNT NBR 10004/16156, Fundacentro e CERT.br).
- **`0010_p45_validation_claim`:**
  - Ampliou `registry.disposal_status` com `PENDING_VALIDATION`, `REJECTED` e `EXPIRED`.
  - Adicionou `source_origin`, `created_by_manager_id`, `expires_at` e `validated_at` em `registry.disposal_records`.
  - Criou `registry.disposal_claim_tokens` (credencial HMAC de uso único), `registry.disposal_validations` (histórico auditado com modo de conferência, quantidades declarada/recebida e justificativa), `registry.scoring_program_config`, `registry.scoring_rules` e `registry.citizen_points_ledger`.

---

## 3. Contratos HTTP da API (`/api/v1`)

### Módulo `registry` — Fluxo Cidadão, Protocolos, Validação e Pontuação

| Método & Rota | Acesso / Proteção | Finalidade |
| --- | --- | --- |
| `POST /api/v1/disposals` | Anônimo ou `CITIZEN` (`link_to_account=true`); CSRF + `Idempotency-Key` + rate limit | Registra descarte em ponto `VERIFIED`. Se anônimo, emite protocolo + `claim_token` único. |
| `POST /api/v1/disposals/lookup` | Público; rate limit | Consulta não pessoal de andamento do protocolo (`REPORTED_UNVERIFIED`, `PENDING_VALIDATION`, `VERIFIED_RECEIPT`, `REJECTED`, `CANCELLED`, `EXPIRED`). |
| `POST /api/v1/disposals/claim` | `CITIZEN` + CSRF + rate limit (`422` genérico anti-enumeração) | Reivindica descarte anônimo elegível exigindo protocolo + `claim_token`; transação atômica com `FOR UPDATE`; credita pontos se `VERIFIED_RECEIPT` e programa ativo. |
| `GET /api/v1/disposals/impact` | Público | Contagens agregadas separando declarações (`REPORTED_UNVERIFIED`/`PENDING_VALIDATION`), recebimentos confirmados (`VERIFIED_RECEIPT`) e cancelados/recusados/expirados. |
| `GET /api/v1/disposals/points-policy` | Público | Política vigente do programa de pontuação (ativo/inativo e regras por material). |
| `GET /api/v1/disposals/points` | `CITIZEN` | Saldo derivado + extrato auditável do cidadão. |
| `GET /api/v1/disposals/history` | `CITIZEN` | Lista vínculos opt-in + indicadores pessoais + último evento de validação. |
| `POST /api/v1/disposals/history/{id}/ready` | `CITIZEN` dono + CSRF | Avança `REPORTED_UNVERIFIED` → `PENDING_VALIDATION`. |
| `POST /api/v1/disposals/history/{id}/cancel` | `CITIZEN` dono + CSRF | Cancela apenas antes de confirmação (`REPORTED_UNVERIFIED`/`PENDING_VALIDATION`). |
| `DELETE /api/v1/disposals/history/{id}` | `CITIZEN` dono + CSRF | Desvincula do histórico (LGPD) preservando dados anônimos agregados. |
| `GET /api/v1/manager/points/{point_id}/disposals` | `POINT_MANAGER` vinculado (`403` caso contrário) | Lista protocolos do ponto (exibindo apenas `citizen_display_name`, nunca e-mail/telefone/ID). |
| `POST /api/v1/manager/points/{point_id}/disposals/lookup` | `POINT_MANAGER` vinculado + CSRF + rate limit | Busca protocolo específico do ponto. |
| `POST /api/v1/manager/points/{point_id}/disposals` | `POINT_MANAGER` vinculado + CSRF | Cria descarte presencial anônimo (`MANAGER_IN_PERSON`, imediato ou pendente). |
| `POST /api/v1/manager/points/{point_id}/disposals/{disposal_id}/validate` | `POINT_MANAGER` vinculado + CSRF | Confirma (`VERIFIED_RECEIPT`) ou recusa (`REJECTED`) com modo de conferência, ajuste auditado e crédito idempotente de pontos. |
| `POST /api/v1/admin/disposals/{disposal_id}/reverse` | `ADMIN` + CSRF | Anulação auditada de confirmação com motivo obrigatório e estorno (`DEBIT_REVERSAL`). |
| `PATCH /api/v1/admin/disposals/points-policy` e `PUT .../rules/{material_id}` | `ADMIN` + CSRF | Ativa/desativa o programa e configura pontos por unidade de material. |

### Módulo `education`

- `GET /api/v1/education/articles`, `GET /api/v1/education/articles/{slug_or_id}` (somente `PUBLISHED`).
- `GET/POST /api/v1/admin/education/articles`, `PATCH /api/v1/admin/education/articles/{id}`, `PATCH /api/v1/admin/education/articles/{id}/publication` (`ADMIN` + CSRF).
