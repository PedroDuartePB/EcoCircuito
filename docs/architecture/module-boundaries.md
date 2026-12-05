# EcoCircuito — Limites de Módulos e Arquitetura (Revisão Pré-Fase 1)

## Estilo Arquitetural
- **Monólito Modular Orientado a Eventos** com organização **Clean Architecture** dentro de cada módulo (`domain`, `application`, `infrastructure`, `presentation`).
- **Banco físico único:** PostgreSQL 16 + extensão **PostGIS 3.4** obrigatória desde a Fase 0.
- **Location DB lógico (`schema location`):** fonte única de verdade para pontos de coleta, `geo_position geography(Point,4326)` com índice GiST, materiais aceitos/recusados, gestores e capacidades.
- **GeoDB lógico (`schema geo`):** views/funções/consultas espaciais (`ST_DWithin`, `ST_Distance`) lendo dados confirmados do schema `location`, **sem duplicar pontos** em outra tabela nem em outro servidor.
- **Demais schemas lógicos:** `auth`, `registry`, `education`, `shared` (sem criação de bancos físicos ou novos schemas).

## Responsabilidades e Fronteiras dos Módulos (Atualizado pela ADR-013)
- `auth` (`schema auth`): contas (`CITIZEN` opcional, `POINT_MANAGER`, `ADMIN`), sessões rotativas (`auth_sessions`), JWT em cookie `HttpOnly`, CSRF, RBAC e exclusão de conta LGPD. **Não** armazena coordenadas ou detalhes de descarte.
- `capacity` (`schema location`): pontos de coleta, materiais, políticas aceito/recusado, vínculo gestor-ponto (`point_managers`), capacidade por categoria e auditoria. **Único** autor de escrita em `location.*`.
- `search` (`schema geo`): leitura pública espacial/manual filtrada (`VERIFIED` apenas) e DTO público categórico (sem volumes brutos).
- `registry` (`schema registry`): registros de descarte (`disposal_records`, **sem `user_id`**, IP ou sessão), idempotência (`disposal_idempotency`) e vínculo opcional separado (`citizen_disposal_links`) acessível apenas ao próprio `CITIZEN` dono. **Não** altera `location.point_capacities` diretamente.
- `education` (`schema education`): conteúdos e alertas validados com fonte técnica.
- `shared` (`schema shared`): `outbox_events`, barramento de eventos tipados (ex.: `CapacityFull`, e futuramente eventos de confirmação física para evolução de recompensas) e trilha de auditoria.

## Regras de Dependência (Verificadas via Teste AST)
1. `domain/` não importa `fastapi`, `starlette`, `sqlalchemy`, `psycopg`, `pydantic` de transporte HTTP ou módulos internos de outro módulo.
2. `presentation/` (rotas FastAPI) delega casos de uso para `application/` e não acessa diretamente modelos ORM de outros módulos.
3. Nenhum módulo importa `infrastructure/` ou `presentation/` de outro módulo.
4. Compartilhar o mesmo PostgreSQL **não autoriza** mutação direta em tabelas de outro schema nem exposição de dados pessoais de `CITIZEN` para `POINT_MANAGER`.
