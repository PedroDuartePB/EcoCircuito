# ADR-015 — Unidades Contáveis, Protocolos Multimateriais e Limites Diários Antifraude

**Status:** Aprovada e implementada (EcoCircuito — Refinamento Final da Fase 4)  
**Data:** 2026-12-04  
**Relaciona-se a:** ADR-006, ADR-007, ADR-011, ADR-013, ADR-014  

## Contexto

Durante a validação manual das Fases 4 e 5, duas fragilidades reais de produto e segurança foram observadas:

1. **Cidadãos nem sempre conhecem a massa em KG dos eletrônicos descartados:** Exigir peso em kg para categorias como `Cabos e Carregadores` ou `Pilhas e Baterias` induzia ao preenchimento artificial de `0 kg` ou de valores arbitrários.
2. **Protocolos unitários e ausência de teto diário antifraude:** Cada material exigia um protocolo separado e não havia bloqueio configurável contra múltiplas declarações repetidas de grandes volumes (ex.: `50 KG`) ou emissão ilimitada de protocolos e créditos no mesmo dia.

## Decisão Arquitetural

1. **Separação rigorosa entre contagem (`UNIT`) e massa/volume (`KG` / `LITER`):**
   - Criada a tabela filha `registry.disposal_items` (migration `0011_p45_items_units_limits`) mantendo `declared_item_count`, `declared_measurement_value`, `declared_measurement_unit`, `received_item_count`, `received_measurement_value` e `received_measurement_unit`.
   - A opção **"Não sei o peso"** persiste `declared_measurement_value = NULL` (nunca `0`), rejeitando explicitamente `0` quando peso ou volume são informados.
   - Proibida qualquer conversão automática entre unidades e quilogramas (ex.: `3` cabos não se transformam em `3.00 KG`).
   - Indicadores públicos (`PublicImpactSummary.totals_by_unit`) e do cidadão (`CitizenPersonalIndicators.totals_by_unit`) agregam totais separados em **itens contáveis (`UNIT`)**, **massa (`KG`)** e **volume (`LITER`)**.

2. **Um protocolo multimaterial (`ECO-...` e no máximo 1 `CLM-...`):**
   - Um único protocolo pode conter de `1` até `max_material_lines_per_protocol` (padrão MVP `5`) linhas distintas de materiais, sem duplicação ambígua do mesmo `material_id`.
   - Conferência do gestor passa a suportar avaliação por linha (`registry.disposal_validation_items`), incluindo pesagem/aferição presencial no balcão sem alterar `location.point_capacities.current_volume` (ADR-006 preservada).
   - Registros legados pré-`0011` foram migrados de forma não destrutiva por backfill preservando todos os históricos, tokens e lançamentos existentes.

3. **Política configurável e cotas diárias em `America/Recife` (UTC no banco):**
   - Parâmetros operacionais do MVP persistidos em `registry.disposal_limit_policies` (editáveis por `ADMIN` via `PATCH /api/v1/admin/disposals/limits-policy`):
     - `max_protocols_per_citizen_per_day = 1`
     - `max_material_lines_per_protocol = 5`
     - `max_unit_count_per_material = 10`
     - `max_kg_per_material = 10.00`
     - `max_liter_per_material = 10.00`
     - `reference_timezone = 'America/Recife'`
     - `anonymous_session_max_per_day = 3`
   - **Cota de criação (`DIRECT_SUBMIT`):** Contas `CITIZEN` usam `registry.citizen_daily_protocol_quotas` (`UNIQUE (user_id, reference_local_date, slot_type, slot_index)` + advisory lock transacional). Cancelamentos (`CANCELLED`) ou recusas (`REJECTED`) **não** liberam novo envio no mesmo dia civil local.
   - **Cota de pontuação por data de origem (`SCORING_ELIGIBLE`):** Mesmo na reivindicação retroativa (`ECO + CLM`) em data posterior, apenas `1` protocolo confirmado por `(user_id, reference_local_date original de criação)` pode creditar pontos. Os demais são vinculados ao histórico normalmente com `points_eligible = false` e `credit_status = 'DAILY_SCORING_QUOTA_REACHED'`.
   - **Pontuação por unidade real:** Regras configuradas em `KG` nunca creditam pontos quando apenas contagem por unidades foi confirmada sem pesagem (`WEIGHT_NOT_MEASURED_FOR_KG_RULE`).

4. **Via presencial do gestor e limites honestos no fluxo anônimo:**
   - `MANAGER_IN_PERSON` ignora a cota de `1 protocolo/dia` por cidadão e aceita volumes excepcionais mediante flag explícita `exceptional_over_limit = true` e justificativa obrigatória (`exceptional_limit_reason`).
   - O fluxo `WEB_ANONYMOUS` mantém proteção honesta sem coleta invasiva de IP em `disposal_records`: aplica validação de limites por material, rate limiting transitório em memória por IP/janela no middleware, `Idempotency-Key` e cota suave de sessão via cookie `HttpOnly` assinado (`ec_anon_sid` -> `HMAC-SHA256` em `registry.anonymous_session_quotas`). Sem identificação obrigatória, dispositivos ou navegadores distintos ainda podem criar sessões anônimas independentes — tradeoff documentado explicitamente para o MVP.
