# Guia Técnico da Fase 3 — Busca Geoespacial em Rio Tinto-PB, Mapa Real e Sugestões de Cidadãos

**Branch:** `feat/fase3-busca-geolocalizacao`
**Módulos envolvidos:** `search` (`location` + `shared`), `capacity` (complemento de localização `PATCH /admin/points/{id}/location`), Frontend React (`HeroSection`, `SearchBar`, `CollectionPointsSection`, `CollectionMap`, `PointSuggestionModal`, `AdminSuggestionsPanel`, `AdminDashboard`)

---

## 1. Decisões Geográficas e Princípios Fundamentais

1. **Região inicial obrigatória — Rio Tinto, Paraíba, Brasil:**
   - Coordenadas verificadas da sede urbana (IBGE 2512903, SIRGAS2000/WGS84): **Latitude `-6.81136`, Longitude `-35.07543`**.
   - Centralizadas em `backend/app/modules/search/domain/entities.py` (`DEFAULT_SEARCH_CENTER_*`) e `frontend/src/shared/config/regionConfig.ts` (`DEFAULT_REGION`).
   - Raio inicial padrão: **`30 km`**, configurável pelo usuário entre `1 km` e `100 km` (opções de UI: `5`, `15`, `30`, `50`, `100` km).
   - **João Pessoa não é utilizada como centro inicial nem como fallback.**

2. **Busca real por distância geográfica (PostGIS 3.4):**
   - Consultas utilizam `ST_DWithin` e `ST_Distance` sobre `location.collection_points.geo_position` (`GEOGRAPHY(Point, 4326)`, índice GiST `ix_location_collection_points_geo_position_gist`) com construção de referência em `ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)`.
   - Municípios próximos (**Rio Tinto**, **Mamanguape**, **Marcação**, **Baía da Traição** e **Capim**) constam na UI como seletores de região base para posicionar o centro da pesquisa por proximidade real — **nunca** como cadastro fictício de pontos.
   - Resultados são ordenados em ordem crescente de distância real (`distance_meters ASC`) calculada em linha reta pelo PostGIS.

3. **Regra estrita de elegibilidade (`VERIFIED` apenas):**
   - Apenas pontos com `publication_status = 'VERIFIED'` integram `GET /api/v1/points/search` e `GET /api/v1/points/{point_id}`.
   - Pontos `DRAFT`, `SUSPENDED`, solicitações de gestores pendentes e sugestões de cidadãos nunca são exibidos publicamente.
   - Pontos `VERIFIED` sem coordenadas confirmadas (`geo_position IS NULL`) não recebem marcadores aleatórios no mapa; são sinalizados no painel administrativo com **"Sem coordenadas (fora do mapa)"** e o administrador pode complementá-las em `PATCH /api/v1/admin/points/{id}/location` mediante confirmação explícita (`confirm_location = true`).

4. **Materiais aceitos sem presunção e privacidade rigorosa:**
   - A aceitação de materiais deriva exclusivamente de evidência persistida em `location.point_capacities` ou `location.point_accepted_materials` (nunca presumindo que qualquer ponto receba todos os materiais).
   - Os DTOs públicos expõem apenas estados categóricos (`AVAILABLE`, `NEAR_LIMIT`, `FULL`, `NOT_INFORMED`), ocultando `current_volume`, `max_capacity`, percentuais, auditorias e dados pessoais/gestores.

5. **Separação de modo demonstrativo:**
   - A busca pública e o mapa da Fase 3 consultam sempre o servidor real, sem fallback silencioso para `DEMO_COLLECTION_POINTS` mesmo com `VITE_DATA_MODE=demo`.
   - Apenas as seções futuras das Fases 4–5 (descarte/impacto) mantêm sinalização demonstrativa enquanto não implementadas.

---

## 2. Funcionalidade "Sugerir um ponto de coleta" e Moderação Administrativa

1. **Envio público (`POST /api/v1/points/suggestions`):**
   - Disponível na interface pública tanto para cidadãos autenticados (`CITIZEN`) quanto para visitantes anônimos (sem solicitação de dados pessoais desnecessários).
   - Protegido por verificação `Origin`, token CSRF (`X-CSRF-Token`), sanitização estrita de texto, validação de coordenadas pareadas, prevenção de duplicatas pendentes (`409 SUGGESTION_DUPLICATE_PENDING`) e rate limiting por IP (`429`).
   - Grava registro em `location.point_suggestions` (`status = 'PENDING'`) e evento `PointSuggestionSubmitted` em `shared.outbox_events`.
   - **Nunca cria ponto publicado automaticamente** e **nunca promove o autor para `POINT_MANAGER`**.

2. **Moderação em `/admin` (`AdminSuggestionsPanel`):**
   - Exibe automaticamente alertas de possível duplicidade (`potential_duplicates`) cruzando proximidade espacial (PostGIS `<= 500 m`) e similaridade de nome/endereço na cidade.
   - O administrador pode:
     - **Vincular a ponto existente** (`LINK_EXISTING`), evitando criação duplicada;
     - **Aprovar e criar rascunho (`CREATE_DRAFT`)**, criando o ponto exclusivamente em `DRAFT` sem vinculação de gestor;
     - **Rejeitar sugestão** com justificativa obrigatória (`>= 4` caracteres).

---

## 3. Rastreabilidade com o Backlog Original (`Backlog/UserStories.md`)

As User Stories originais em `Backlog/UserStories.md` e `Backlog/PlaningPoker.md` foram integralmente preservadas sem alteração.

| Elemento da Fase 3 | Origem / Rastreabilidade | Status no Backlog Original vs. Decisão Nova |
| :--- | :--- | :--- |
| Busca geoespacial real por proximidade e filtros (`material`, `disponibilidade`, `gratuita`) | `RF01` (Busca com Filtros), `RF02` (Detalhes do Ponto), `RF07`, `RF09` (Imparcial no Mapa), `RF10` (Consulta de Materiais Aceitos) | **Previsto no backlog original**, agora conectado ao PostGIS real sem mocks na busca. |
| Origem padrão **Rio Tinto-PB** (`-6.81136, -35.07543`), raio padrão 30 km e presets regionais do Litoral Norte PB | Decisão de produto e escopo geográfico aprovada pelo usuário para a Fase 3 | **Decisão nova** (não estava especificada no backlog original, antes exemplificado com dados fictícios de João Pessoa). |
| Proteção de dados internos de capacidade e exibição apenas categórica | US Ética `Proteção das Informações Operacionais dos Responsáveis`, `RF06` | **Previsto no backlog original**, reutilizando política da Fase 2. |
| Privacidade na geolocalização (permissão somente sob ação do usuário, sem reter histórico de deslocamento) | US Ética `Minimização e retenção da localização`, `Privacidade dos Mapas` | **Previsto no backlog original**, respeitado no modal explícito da UI e consultas sem retenção de GPS do cidadão. |
| Recurso público **"Sugerir um ponto de coleta"** | US Ética `Equidade na Cobertura Territorial` (*"permitir que o usuário sugira a inclusão de um novo local"*) | **Citado apenas genericamente** na US ética original; detalhado na Fase 3 como fluxo público + moderação administrativa (`PENDING/APPROVED/REJECTED`), anti-duplicidade e criação em `DRAFT` sem promoção a gestor. |
| Curadoria prévia à publicação (`DRAFT -> VERIFIED`) e gestão de ausência de coordenadas | US Ética `Verificação da Idoneidade dos Pontos de Coleta` + Fase 2 ADR-010 | **Previsto no backlog original** e estendido com sinalização explícita de coordenadas ausentes e confirmação no `/admin`. |
