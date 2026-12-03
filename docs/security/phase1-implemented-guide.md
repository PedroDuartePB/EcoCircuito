# Guia Técnico da Fase 1 — Autenticação, Sessões Seguras, RBAC e Privacidade

**Branch:** `feat/fase1-autenticacao`  
**Escopo:** Implementação do módulo `auth` e integração real com o frontend React SPA, preservando a navegação pública anônima e sem antecipar tabelas/fluxos de fases futuras.

---

## 1. Matriz de Estado (Transparência de Entrega)

| Item | Estado atual | Observações |
| :--- | :--- | :--- |
| Migração `0002_phase1_auth_users_sessions` (`auth.user_role`, `auth.users`, `auth.auth_sessions`) | **Implementado e Testado** | Executada apenas em `ecocircuito_test` (upgrade + downgrade + upgrade). Banco principal `ecocircuito` não foi migrado nesta etapa. |
| Hash Argon2id + Política de senhas + Timing guard | **Implementado e Testado** | `pwdlib[argon2]`, mínimo 10 chars, máximo 128 chars, comparação com hash dummy em login inexistente. |
| Access JWT curto (15 min) em cookie `HttpOnly` | **Implementado e Testado** | `ec_access_dev` em dev/test; `__Host-ec_access` (`Secure`, `Path=/`, sem `Domain`) em produção. |
| Refresh token opaco rotativo + família + lock concorrente | **Implementado e Testado** | Armazenado apenas via HMAC-SHA256 (`refresh_hash`), `SELECT ... FOR UPDATE` e revogação integral da `refresh_family_id` em reuso. |
| CSRF assinado + validação estrita de `Origin` | **Implementado e Testado** | Cookie HMAC (`csrf_cookie_name`) + header `X-CSRF-Token` + `ALLOWED_ORIGINS`. |
| Rate limiter deslizante + anti-spoofing de proxy | **Implementado e Testado** | Em memória sem Redis; `X-Forwarded-For` aceito apenas de `TRUSTED_PROXY_CIDRS`. |
| Endpoints `/api/v1/auth/{csrf,register,login,logout,refresh,me}` e `DELETE /auth/me` | **Implementado e Testado** | `register` fixa `CITIZEN` e rejeita campos extras (`extra="forbid"`). |
| Camada reutilizável de RBAC (`app/core/auth.py` + `app/shared/domain/auth.py`) | **Implementado e Testado** | Validado via rotas exclusivas de teste (`_test-rbac`) nos testes de integração. |
| CLI administrativa de bootstrap (`python -m app.modules.auth.infrastructure.cli`) | **Implementado e Testado** | Idempotente, sem senha padrão, sem saída da senha em stdout/logs. |
| Integração React (`AuthModal`, `AccountModal`, `Header`, `authService`, `App`) | **Implementado e Testado** | Vitest + ESLint + TypeScript + Vite build aprovados; cookies gerenciados pelo navegador (zero Web Storage para tokens). |
| Verificação de e-mail e recuperação de senha por SMTP | **Documentado, não implementado** | Aguardando definição do provedor de e-mail; coluna `email_verified_at` mantida nula (`email_verified: false`). |
| Histórico de descartes (`registry.citizen_disposal_links`), capacidade (`location`) e recompensas | **Não implementado (fases futuras)** | Fora do escopo da Fase 1 conforme planejado. |

---

## 2. Provisionamento Inicial de Administrador e Gestor

Nunca existe senha padrão nem endpoint público de bootstrap administrativo. Para criar ou atualizar uma conta `ADMIN` ou `POINT_MANAGER`:

```powershell
cd backend
python -m app.modules.auth.infrastructure.cli --email admin@seu-dominio.org --role ADMIN --display-name "Administrador"
```

Opções suportadas:
- `--role ADMIN | POINT_MANAGER`
- Leitura interativa mascarada via `getpass` (padrão)
- `--password-stdin` (automação segura sem expor senha em argumentos de processo)
- `--password-env NOME_DA_VAR` (lê de variável temporária de ambiente)
- `--reset-password` (obrigatório caso a conta já exista e deseje redefinir a senha explicitamente; sem essa flag, contas existentes são protegidas contra alteração silenciosa)
- `--inactive` (cria/atualiza conta desativada)

---

## 3. Política LGPD em `DELETE /api/v1/auth/me`

1. Exclusivo para contas `CITIZEN` autenticadas (contas `POINT_MANAGER` e `ADMIN` recebem `403` pois exigem desligamento administrativo prévio antes de desvincular pontos).
2. Exige CSRF válido, `Origin` permitida, confirmação booleana `confirm_deletion: true` e senha atual validada via Argon2id.
3. Executa revogação de sessões e exclusão direta da linha em `auth.users` (`ON DELETE CASCADE` em `auth.auth_sessions`), preparando automaticamente a cascata futura sobre `registry.citizen_disposal_links` na Fase 4 sem apagar `registry.disposal_records`.
4. **Pendência registrada:** definição formal de eventual prazo legal de retenção de logs de auditoria administrativa pela equipe antes de produção.

---

## 4. Incremento Futuro Documentado — Verificação de E-mail e Recuperação de Senha

Como o projeto ainda não aprovou provedor SMTP/transacional:
- E-mails cadastrados permanecem com `email_verified_at = NULL` (`email_verified: false`) sem marcação fictícia.
- **Bloqueio de segurança antes de produção aberta ao público:** enquanto não houver verificação real de posse de e-mail nem recuperação segura de senha, um terceiro poderia cadastrar um endereço de e-mail alheio e usuários que esquecerem a senha não possuem autoatendimento de recuperação.
- **Especificação sugerida quando o SMTP for aprovado (Fase 1b):**
  1. Tabela `auth.email_action_tokens (id, user_id FK CASCADE, purpose 'VERIFY_EMAIL'|'PASSWORD_RESET', token_hash UNIQUE, expires_at, used_at, created_at)`.
  2. Token opaco CSPRNG (256 bits) armazenado somente como HMAC-SHA256, validade curta (15–30 min para reset, 24 h para confirmação), **uso único** (`used_at` atômico) e revogação de todas as `auth_sessions` após troca de senha.
  3. Resposta genérica (`202 Accepted`) na solicitação de reset para impedir enumeração de contas + rate limiting dedicado por IP e por e-mail.
