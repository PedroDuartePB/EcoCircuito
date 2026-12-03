# Guia Técnico da Fase 2 — Gestão de Capacidade e Responsabilidade de Pontos

**Branch:** `feat/fase2-gestao-capacidade`  
**Módulos envolvidos:** `capacity` (`location` + `shared`), `auth` (`core.auth` / `UserSummary` read-only), Frontend React (`ManagerDashboard`, `AdminDashboard`, `PointCapacityEditor`)

---

## 1. Matriz de Estado (Transparência de Entrega)

| Item | Estado atual | Observações |
| :--- | :--- | :--- |
| Migrações `0003_phase2_location_capacity` + `0004_phase2_point_requests` + `0005_phase2_overcapacity_audit` + `0006_phase2_limit_change` | **Implementado e Testado** | Aplicadas apenas em `ecocircuito_test` (upgrade + downgrade + upgrade preservando contas, ponto, capacidades e auditoria pré-existentes). Banco principal `ecocircuito` intocado. |
| Regra rígida de capacidade máxima (`0 <= current_volume <= max_capacity`) + regularização de sobrecarga histórica | **Implementado e Testado** | Bloqueio rígido (`422 CAPACITY_LIMIT_EXCEEDED`) para qualquer novo valor `> max_capacity` (mesmo com campos legados `confirm_overcapacity`/`overcapacity_reason`). Registros históricos pré-existentes permanecem preservados em `FULL`, aceitando apenas redução corretiva até regularizar. |
| Governança do limite máximo (`max_capacity`) pós-configuração inicial | **Implementado e Testado** | Gestor define `max_capacity` apenas na configuração inicial do material. Alterações posteriores por `PATCH /points/{id}/capacity` são bloqueadas (`403 MAX_CAPACITY_CHANGE_RESTRICTED`), exigindo `POST /manager/requests/capacity-limit` aprovado pelo `ADMIN` ou ajuste direto em `PATCH /admin/points/{id}/capacity-limit` com justificativa obrigatória (`audit_note`). |
| Concorrência otimista (`expected_version`) + `SELECT ... FOR UPDATE` + auditoria + outbox ACID (`CapacityUpdated`, `CapacityFull`, `MaxCapacityUpdated`) | **Implementado e Testado** | Testado contra corrida concorrente real em PostgreSQL (`200` + `409 CAPACITY_CONFLICT`). |
| Fluxo de solicitações de ponto, vínculo e alteração de limite (`location.point_requests`) | **Implementado e Testado** | Gestores enviam propostas `NEW_POINT`, `LINK_EXISTING` ou `CAPACITY_LIMIT_CHANGE`; aprovação administrativa é exclusiva de `ADMIN` com trava transacional `FOR UPDATE`. |
| Endpoints públicos (`/materials`, `/points/availability`, `/points/{id}/availability`) | **Implementado e Testado** | Retornam somente pontos `VERIFIED` e estados categóricos (zero volumes brutos, percentuais, justificativas ou gestores). |
| Endpoints de gestor (`/manager/points`, `/manager/points/directory`, `/manager/points/{id}/capacity`, `/manager/requests*`, `PATCH /points/{id}/capacity`) | **Implementado e Testado** | Validam RBAC (`POINT_MANAGER`), ownership em `location.point_managers` (anti-IDOR `403`), prevenção de duplicatas pendentes (`409`) e CSRF/Origin. |
| Endpoints administrativos (`/admin/points*`, `/admin/managers`, `/admin/requests*`) | **Implementado e Testado** | Restritos a `ADMIN` (`403` para `POINT_MANAGER`, `CITIZEN`; `401` para anônimo); aprovação/rejeição e ajuste de capacidade máxima são atômicos e exclusivos de `ADMIN`. |
| Login unificado (`Entrar / Criar conta`) + rotas `/`, `/gestor` (`ManagerPage`) e `/admin` (`AdminPage`) | **Implementado e Testado (Vitest)** | Papel verificado exclusivamente por `GET /api/v1/auth/me` com redirecionamento automático (`/` \| `/gestor` \| `/admin`). **Pendente de validação manual pelo usuário em navegador.** |
| Busca geoespacial pública (`search` / `geo`), sugestão cidadã de pontos, descarte (`registry`) e recompensas | **Planejado para fases posteriores** | Propostas da Fase 3 documentadas na Seção 4; implementação permanece fora da Fase 2. |

---

## 2. Modelo de Dados e Decisões Arquiteturais

1. **Fonte única geográfica:** `location.collection_points.geo_position` utiliza `GEOGRAPHY(Point, 4326)` com índice GiST `ix_location_collection_points_geo_position_gist`. Latitude e longitude são extraídas via `ST_Y`/`ST_X` na leitura, sem colunas paralelas editáveis.
2. **Ownership de responsáveis:** `location.point_managers` usa chave primária composta `(point_id, user_id)` garantindo vínculo único. Apenas contas ativas com `role = POINT_MANAGER` (verificadas via `UserDirectoryProtocol` sem acoplamento entre schemas) podem ser vinculadas.
3. **Unidades explícitas:** `location.materials.default_unit` define a métrica esperada (`KG`, `UNIT`, `LITER`). Atualizações com unidade divergente são rejeitadas (`422 INCOMPATIBLE_UNIT`).
4. **Concorrência e auditoria:** toda atualização em `location.point_capacities` adquire trava transacional `FOR UPDATE`, exige `expected_version` igual à versão atual (`409 CAPACITY_CONFLICT` em divergência), grava histórico imutável em `location.capacity_audit` (incluindo registros históricos com `is_exceptional`/`overcapacity_reason` e novas notas em `audit_note`) e publica eventos (`CapacityUpdated`, `CapacityFull`, `MaxCapacityUpdated`) em `shared.outbox_events` na mesma transação ACID.
5. **Política definitiva de limite rígido de capacidade máxima:**
   - **Regra geral (sem exceções novas):** para qualquer criação inicial ou atualização comum, exige-se `0 <= current_volume <= max_capacity`. Qualquer tentativa de gravar ou elevar volume acima de `max_capacity` é rejeitada com `422 CAPACITY_LIMIT_EXCEEDED` (`"A quantidade informada ultrapassa a capacidade máxima permitida para este material."`), inclusive quando campos legados `confirm_overcapacity` ou `overcapacity_reason` são enviados.
   - **Regularização de sobrecarga histórica:** registros legados anteriores a esta correção onde `previous_volume > previous_max_capacity` (ex.: `125 / 100`) são preservados integralmente na base e na auditoria, permanecendo em `FULL` publicamente. O sistema bloqueia qualquer aumento ou reenvio igual (`125 -> 130` ou `125 -> 125`), permitindo exclusivamente **redução corretiva efetiva** (`0 <= new_volume < previous_volume`) até normalização (`new_volume <= max_capacity`). Depois de normalizado, o limite rígido volta a bloquear qualquer retorno acima de `max_capacity`.
   - **Proteção contra burla via alteração de `max_capacity`:** após a configuração inicial do limite para aquele material, `POINT_MANAGER` não pode modificar `max_capacity` em `PATCH /points/{id}/capacity` (`403 MAX_CAPACITY_CHANGE_RESTRICTED`). Caso precise ampliar ou reduzir o limite físico, deve enviar `POST /api/v1/manager/requests/capacity-limit` (`CAPACITY_LIMIT_CHANGE`) para análise de `ADMIN`, ou `ADMIN` realiza o ajuste em `PATCH /api/v1/admin/points/{id}/capacity-limit` com justificativa obrigatória (`>= 10` caracteres, gravada em `audit_note`).

---

## 3. Guia Rápido de Uso (Gestor e Administrador)

### Administrador (`ADMIN`)
1. Clique em **Entrar / Criar conta** na homepage (`/`) e entre com suas credenciais administrativas; o sistema redireciona para `/admin`.
2. Em **Solicitações de Pontos, Vínculos e Capacidades**, analise pedidos pendentes (`NEW_POINT`, `LINK_EXISTING` e `CAPACITY_LIMIT_CHANGE`).
   - Aprovar `NEW_POINT` cria o ponto em `DRAFT` e vincula o solicitante.
   - Aprovar `CAPACITY_LIMIT_CHANGE` atualiza `max_capacity` na mesma transação com auditoria e sem publicar pontos automaticamente.
3. Na gestão de pontos, clique em **Gerenciar capacidade** para consultar o histórico ou usar **Ajustar capacidade máxima (Admin)** mediante justificativa administrativa obrigatória.

### Gestor (`POINT_MANAGER`)
1. Clique em **Entrar / Criar conta** na homepage (`/`) e entre com suas credenciais; o sistema redireciona para `/gestor`.
2. Na primeira configuração de um material ainda sem registro, defina `Capacidade máxima` e `Volume atual` (`<= capacidade máxima`).
3. Após estabelecida a capacidade máxima, o campo de limite máximo fica bloqueado; para aumentá-lo ou reduzi-lo, clique em **Solicitar alteração de capacidade máxima** e informe o novo limite + justificativa operacional.
4. Caso um ponto herde **sobrecarga histórica** (`volume > capacidade máxima`), reduza o volume armazenado e salve até regularizá-lo para `<= capacidade máxima`.

---

## 4. Decisões Preparatórias Documentadas para a Fase 3 (Fora do Escopo Atual)

> **Nota:** Esta seção registra apenas decisões funcionais e arquiteturais para a Fase 3, sem implementar código nem alterar os documentos originais de backlog (`Backlog/UserStories.md` e `Backlog/PlaningPoker.md`).

### 4.1 Proposta A — Exibição Pública Real dos Pontos Verificados e Integração com Mapa
- **Objetivo:** substituir na Fase 3 os mocks estáticos do catálogo público (`Hero`, `SearchBar`, listagem e mapa) por consulta real aos pontos `VERIFIED` armazenados em `location.collection_points` + `geo_position` (PostGIS).
- **Regras de visibilidade pública:**
  - Exibir exclusivamente pontos com `publication_status = 'VERIFIED'`; pontos em `DRAFT` ou `SUSPENDED` nunca são listados ao público.
  - Consumir status categórico calculado (`AVAILABLE`, `NEAR_LIMIT`, `FULL`, `NOT_INFORMED`), **jamais** expondo números brutos internos de volume, capacidade máxima numérica, justificativas operacionais ou identificadores/e-mails de gestores.
  - Exibir na interface pública nome, endereço, bairro, cidade/UF, horário de funcionamento, política de recebimento (`FREE` / `PAID` / `NOT_INFORMED`), materiais aceitos, status categórico e localização em mapa interativo usando coordenadas reais (`ST_Y` / `ST_X`).

### 4.2 Proposta B — Funcionalidade Pública "Sugerir um ponto de coleta" para Cidadãos
- **Diferenciação clara de papéis (Governança e RBAC):**
  - Diferente do fluxo de `POINT_MANAGER` na Fase 2 (`NEW_POINT` / `LINK_EXISTING`, em que o proponente passa a assumir responsabilidade pelo local), a funcionalidade **Sugerir um ponto de coleta** permite que um usuário público ou `CITIZEN` indique um local possível à equipe administrativa, **sem** tornar o cidadão gestor e **sem** publicar automaticamente no mapa.
- **Diretrizes técnicas recomendadas para a Fase 3:**
  - Endpoint público ou autenticado dedicado (ex.: `POST /api/v1/points/suggestions` com rate limiting e sanitização anti-abuso) distinto de `/api/v1/manager/requests/*`.
  - Tabela ou discriminador próprio de moderação administrativa com fila de triagem exclusiva para `ADMIN` (aprovar convertendo em ponto `DRAFT` para curadoria/verificação antes de publicar em `VERIFIED`, ou rejeitar/arquivar).
  - Prevenção de spam, validação de endereço/município/coordenadas opcionais e preservação da regra de que nenhum ponto nasce publicado como `VERIFIED`.
