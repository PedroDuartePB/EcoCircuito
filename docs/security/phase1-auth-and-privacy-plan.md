# Plano de Segurança, Privacidade e Implementação Incremental da Fase 1

**Status:** Plano técnico pré-Fase 1 — **nenhum código de produção foi alterado nesta etapa**  
**Baseline preservado:** [phase0-baseline.md](phase0-baseline.md)  
**Referências:** [ADR-013](../architecture/ADR-013-contas-opcionais-cidadao-e-historico.md), [contracts-pre-phase1.md](../api/contracts-pre-phase1.md), [03_SEGURANCA_AUTH_COOKIES.md](../../../EcoCircuito/EcoCircuito_Pacote_Arquitetura/03_SEGURANCA_AUTH_COOKIES.md)

---

## 1. Arquitetura de Segurança para Coexistência de Perfis (`CITIZEN`, `POINT_MANAGER`, `ADMIN`)

### 1.1 Identidade, Senhas e Sessão
1. **Hash de senhas (`RNF03`):** **Argon2id** com parâmetros seguros (`argon2-cffi` / `pwdlib`), salt aleatório por senha e política mínima de força (comprimento mínimo >= 10 caracteres, validação contra senhas comuns, limite máximo para evitar DoS de hash).
2. **Tokens e Cookies (`ADR-004`):**
   - `access_token`: JWT curto (**15 minutos**), contendo `sub` (UUID), `role` (`CITIZEN | POINT_MANAGER | ADMIN`), `jti`, `iat`, `exp`, armazenado em cookie `HttpOnly`, `SameSite=Lax`, `Path=/api`, prefixo `__Host-` quando `SECURE_COOKIES=true`. **Nunca** armazenar tokens em `localStorage` ou `sessionStorage`.
   - `refresh_token`: token opaco de alta entropia, persistido somente como hash criptográfico em `auth.auth_sessions` com `refresh_family_id`. Rotação obrigatória a cada `/auth/refresh`; reuso de token revogado invalida toda a família de sessões.
3. **Proteção CSRF e Origem:**
   - Endpoints mutáveis autenticados (`POST`, `PATCH`, `DELETE`, incluindo `/register`, `/login`, `/logout`, `/refresh`, `DELETE /auth/me`, `DELETE /disposals/history/{id}`) exigem validação de `Origin`/`Referer` contra `ALLOWED_ORIGINS` e token `X-CSRF-Token` emitido por `GET /api/v1/auth/csrf`.
4. **Rate Limiting e Proteção contra Enumeração:**
   - Limites dedicados para `POST /auth/login`, `POST /auth/register`, `POST /disposals/lookup` e `DELETE /auth/me`.
   - Mensagens de falha de login sempre genéricas (`"Credenciais inválidas"`), com comparação em tempo constante mesmo quando o e-mail não existe.

### 1.2 Proteção contra Escalonamento de Privilégio e IDOR
- **Autocadastro restrito:** `POST /api/v1/auth/register` usa DTO exclusivo de entrada (`CitizenRegisterRequest` com `extra="forbid"`), aceitando apenas `email`, `password`, `display_name` opcional e `consent_privacy=true`. O serviço de domínio atribui `role = UserRole.CITIZEN` internamente.
- **Gestores provisionados exclusivamente por fluxo administrativo:** `POINT_MANAGER` e `ADMIN` nunca nascem em `/auth/register`; são criados via CLI administrativa controlada / endpoints exclusivos de `ADMIN` e associados a pontos em `location.point_managers`.
- **RBAC + Ownership em duas camadas:**
  - Dependências FastAPI específicas: `require_citizen`, `require_point_manager`, `require_admin`.
  - Verificação no repositório/serviço de domínio: `POINT_MANAGER` verifica vínculo `(point_id, current_user.id)` em `location.point_managers`; `CITIZEN` filtra estritamente `citizen_disposal_links.user_id == current_user.id` e retorna `404` para qualquer `disposal_id` não pertencente ao usuário.

### 1.3 Privacidade e LGPD por Construção
- **Anonimato preservado por arquitetura:** `registry.disposal_records` nunca recebe `user_id`, e o frontend deve enviar `credentials: "omit"` em descartes anônimos (e quando o cidadão logado desmarcar `link_to_account`).
- **Logs sanitizados (continuidade do baseline da Fase 0):** o middleware de logs JSON nunca registra corpo de senha, `receipt_protocol` em texto puro, `email`, cookies ou tokens.
- **Exclusão definitiva (`DELETE /api/v1/auth/me`):** exige revalidação de senha + CSRF, revoga sessões, apaga vínculos em `citizen_disposal_links`, remove/anonimiza PII em `auth.users` e não apaga métricas operacionais anônimas já consolidadas.

---

## 2. Plano Incremental e Testável de Implementação da Fase 1 (Após Aprovação)

> [!IMPORTANT]
> Este plano só deve ser executado após aprovação formal da equipe sobre a ADR-013 e sobre os contratos pré-Fase 1.

| Etapa | Escopo técnico | Critério de verificação (DoD) |
| :--- | :--- | :--- |
| **1.1 Migração Alembic `auth` inicial** | Criar `auth.users` (com `role IN ('CITIZEN','POINT_MANAGER','ADMIN')`, `consent_privacy_at`, `email_verified_at`, `deleted_at`) e `auth.auth_sessions` (`refresh_hash`, `refresh_family_id`, `ON DELETE CASCADE`). | `alembic upgrade head` e `alembic downgrade` limpos no `ecocircuito_test`. |
| **1.2 Core de segurança (`auth/infrastructure`)** | Implementar hash Argon2id, gerador/validador JWT (15 min), rotação de refresh token com detecção de reuso, validação CSRF + `Origin` e rate limiter. | Testes unitários cobrindo expiração de JWT, reuso de refresh revogando família, validação Argon2id e rejeição de CSRF inválido. |
| **1.3 Casos de uso `auth` (Clean Architecture)** | Implementar `RegisterCitizenUseCase` (forçando `CITIZEN`), `LoginUseCase`, `RefreshSessionUseCase`, `LogoutUseCase`, `GetCurrentUserUseCase` e `DeleteCitizenAccountUseCase` (`DELETE /api/v1/auth/me`). | Testes de integração contra PostgreSQL real validando que `POST /auth/register` com `role="ADMIN"` falha com `422` e nunca eleva privilégio. |
| **1.4 Hardening LGPD e separação de papéis** | Verificar comportamento de `DELETE /auth/me` (sessões revogadas + cascade futuro em `citizen_disposal_links`) e seed CLI/admin para `ADMIN` / `POINT_MANAGER`. | Testes de integração confirmando revogação imediata de sessão após exclusão e `403` para `CITIZEN` em rotas administrativas/gestão. |
| **1.5 Gates de qualidade contínuos** | Executar `pytest`, `ruff check`, `mypy` no backend e testes/build no frontend antes de avançar para a Fase 2 (`capacity` / `location`). | Zero erros em `pytest`, `ruff`, `mypy` e `vite build`. |
