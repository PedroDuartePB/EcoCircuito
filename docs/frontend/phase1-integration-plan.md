# Plano de Integração Frontend para Contas Opcionais de Cidadão e Histórico (Pré-Fase 1 / Fase 4)

**Status:** Plano técnico de UI/UX — **nenhum arquivo React foi modificado nesta revisão**  
**Base avaliada (`b045e86`):** `frontend/src/api/client.ts`, `frontend/src/shared/components/Header.tsx`, `frontend/src/features/auth/components/AuthModal.tsx`, `frontend/src/features/registry/components/DisposalSection.tsx`, `frontend/src/features/registry/services/registryService.ts`, `frontend/src/features/registry/components/ImpactSection.tsx`, `frontend/src/features/capacity/components/ManagementPreviewSection.tsx`

---

## 1. Diretriz Central de UX e Acessibilidade

1. **Anonimato em primeiro plano (persona Gemilson):** a entrada principal do site, a busca de pontos, a consulta de materiais e o envio de descarte em `DisposalSection.tsx` **não podem bloquear o visitante com tela de login**. O botão e o fluxo padrão continuam funcionando sem conta.
2. **Separação clara entre Cidadão e Responsável de Ponto:** evitar confusão entre cadastro público de cidadão (`CITIZEN`) e acesso institucional restrito (`POINT_MANAGER` / `ADMIN`), que não possui autocadastro.
3. **Preservação integral do Modo Alto Contraste (`data-contrast="high"`):** qualquer novo modal, aba, badge de histórico ou toggle opt-in deve usar exclusivamente tokens semânticos (`tokens.css` — `surface-*`, `ink-*`, `edge-*`, `action-*`, `status-*`), sem cores rígidas (`bg-white`, `text-gray-*`).

---

## 2. Adaptações Planejadas por Componente

### 2.1 `Header.tsx` e `AuthModal.tsx` (Fase 1)
- **Estado atual (`Header.tsx`):** exibe links de navegação (`Início`, `Pontos de coleta`, `Ajuda`, `Meu impacto`, `Para responsáveis`), `ContrastToggle` e botão `Área do responsável` que abre `AuthModal.tsx` focado exclusivamente em *"Acesso Institucional Restrito"*.
- **Adaptação proposta na Fase 1:**
  - Introduzir entrada secundária discreta no `Header` (ex.: *"Entrar / Histórico"* ou *"Conta cidadão (opcional)"*), mantendo **separação visual explícita** da entrada *"Área do responsável"*.
  - Em `AuthModal.tsx` (ou dividindo em `CitizenAuthModal.tsx` + `ManagerAuthModal.tsx`):
    - **Aba/Modo Cidadão (Opcional):** permite **Entrar** ou **Criar conta opcional de cidadão** (`POST /api/v1/auth/register`). Exibe aviso visível *"Você não precisa de conta para buscar pontos ou registrar descartes"*, pede apenas `email`, `password` e `display_name` opcional, e traz o checkbox de consentimento de privacidade (`consent_privacy`) **desmarcado por padrão**.
    - **Aba/Modo Responsável (`POINT_MANAGER` / `ADMIN`):** mantém apenas login (`POST /api/v1/auth/login`), reforçando que gestores não se autocadastram pelo formulário público.
  - Quando autenticado, `Header` reflete sessão ativa via `GET /api/v1/auth/me` (nunca via `localStorage`), exibindo apenas papel/nome e ações permitidas ao papel (`Meu Histórico` e `Privacidade/Conta` para `CITIZEN`; `Painel do Ponto` para `POINT_MANAGER`).

### 2.2 `DisposalSection.tsx`, `registryService.ts` e `shared/types/domain.ts` (Fase 4)
- **Estado atual:** `DisposalSection.tsx` chama `submitAnonymousDisposal()` em `registryService.ts`, que envia `POST /disposals` com `credentials: "omit"` (sem cookies) e exibe o protocolo retornado pelo servidor com status `REPORTED_UNVERIFIED`.
- **Adaptação proposta:**
  - **Visitante sem sessão:** comportamento idêntico ao atual (`credentials: "omit"`), sem qualquer vínculo pessoal.
  - **Cidadão autenticado (`role === "CITIZEN"`):** exibir checkbox opt-in explícito: **"Salvar este descarte no meu histórico pessoal"** (`linkToAccount`).
    - Se marcado (`linkToAccount === true`): enviar requisição com `credentials: "include"`, `includeCsrf: true` e `link_to_account: true`.
    - Se desmarcado (`linkToAccount === false`): enviar com `credentials: "omit"` e `link_to_account: false`, garantindo anonimato mesmo com sessão aberta.
  - Atualizar `DisposalSubmitInput` / `DisposalReceiptResponse` em `domain.ts` com `linkToAccount?: boolean` e `linked_to_account: boolean`, mantendo a proibição estrita de guardar `receipt_protocol` ou histórico em `localStorage`.
  - Incluir consulta de protocolo anônimo (`POST /api/v1/disposals/lookup`) com input mascarado/limpo após consulta e sem colocar o código na URL.

### 2.3 Nova Área/Página de Histórico e Privacidade do Cidadão (`features/registry/pages/` — Fase 4)
- **Visibilidade:** acessível somente quando autenticado com `role === "CITIZEN"`.
- **Funcionalidades:**
  1. Listagem paginada via `GET /api/v1/disposals/history` com destaque claro de status (`REPORTED_UNVERIFIED` -> *"Registrado — aguardando confirmação física"*, `CANCELLED` -> *"Cancelado"*).
  2. Botão **"Remover do meu histórico"** (`DELETE /api/v1/disposals/history/{disposal_id}` com confirmação acessível e `X-CSRF-Token`) explicando que a ação desvincula o registro da conta sem afetar estatísticas anônimas.
  3. Botão **"Cancelar registro"** (enquanto `REPORTED_UNVERIFIED`).
  4. Seção **"Minha Privacidade e Exclusão de Conta"**: aciona modal acessível (`AccessibleModal`) exigindo senha atual + confirmação explícita para chamar `DELETE /api/v1/auth/me`, encerrar sessão em memória/cookies e redirecionar para a visão pública.

### 2.4 `ImpactSection.tsx` e `ManagementPreviewSection.tsx`
- **`ImpactSection.tsx`:** permanece estritamente agregada e coletiva. Nunca exibe dados nominais, rankings pessoais ou números não verificados como reciclagem comprovada.
- **`ManagementPreviewSection.tsx`:** continua bloqueando acesso para `CITIZEN` e redirecionando apenas `POINT_MANAGER` / `ADMIN` autenticados para controles reais de capacidade na Fase 2, **sem** qualquer visualização do histórico pessoal de cidadãos.

### 2.5 `api/client.ts` (Fluxo CSRF e Cookies)
- `api/client.ts` já possui `inMemoryCsrfToken` (sem `localStorage`) e suporte a `credentials: "include" | "omit"` + `includeCsrf`.
- Na Fase 1, adicionar apenas um helper centralizado para buscar `GET /api/v1/auth/csrf` antes da primeira mutação autenticada e lidar com renovação transparente via `POST /api/v1/auth/refresh` (sem armazenar nenhum token em Web Storage).
