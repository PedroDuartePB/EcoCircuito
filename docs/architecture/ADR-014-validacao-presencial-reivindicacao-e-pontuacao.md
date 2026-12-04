# ADR-014 — Protocolos Textuais, Validação pelo Gestor, Vinculação Retroativa Segura e Pontuação Auditável

- **Status:** Aceita (Incremental sobre a **ADR-013** — Fases 4 e 5)
- **Data:** 2026-12-03
- **Contexto:** Na implementação inicial das Fases 4 e 5, com base no planejamento inicial da **ADR-013**, haviam sido adiados para pós-MVP os fluxos de confirmação física pelo gestor (`VERIFIED_RECEIPT`), registro presencial no estabelecimento, reivindicação retroativa por protocolo (`PROTOCOL_CLAIM`) e crédito de pontuação por descarte confirmado. Em decisão subsequente de produto, o usuário determinou a inclusão desses fluxos ainda na etapa final do EcoCircuito, sem uso de QR Code e preservando rigorosamente a privacidade anônima, a separação entre autodeclaração e estoque operacional e a não invenção de regras ou integrações externas fictícias.

## 1. Adiamentos da ADR-013 formalmente superados (sem alteração retroativa da história)

Sem reescrever a [ADR-013](ADR-013-contas-opcionais-cidadao-e-historico.md), esta **ADR-014** supera os seguintes adiamentos:
1. **Confirmação e recusa pelo gestor autorizado (`POINT_MANAGER`):** passa a integrar o escopo atual via trilha auditável (`registry.disposal_validations`), mantendo o estado inicial dos relatos web como `REPORTED_UNVERIFIED` / `PENDING_VALIDATION` até conferência presencial ou com funcionário declarado.
2. **Registro presencial pelo gestor:** o responsável autenticado por um ponto pode registrar recebimentos presenciais (`MANAGER_IN_PERSON`), imediatos ou pendentes de conferência, mantendo o registro anônimo por padrão.
3. **Vinculação retroativa segura (`POST /api/v1/disposals/claim`):** habilitada exclusivamente para descartes anônimos elegíveis mediante protocolo público **e** credencial privada CSPRNG de uso único (`claim_token`), com validade configurável, rate limit e bloqueio contra resgate concorrente.
4. **Pontuação auditável baseada em extrato (`registry.citizen_points_ledger`):** implementada na camada transacional com cálculo de saldo derivado de lançamentos e proteção idempotente contra crédito duplo, **mantendo o programa inativo por padrão (`is_active = false`, pesos `0.00`)** até publicação explícita das regras administrativas, pois o backlog não define tabela numérica oficial.

## 2. Decisões específicas adotadas

### 2.1. Protocolo textual vs. credencial privada de reivindicação (sem QR Code)
- **Protocolo (`ECO-XXXX-XXXX-XXXX`):** identificador operacional de alta entropia (CSPRNG, nunca sequencial), armazenado apenas como resumo HMAC-SHA256 (`receipt_hash`) e prefixo visual (`receipt_prefix`), usado para acompanhamento, conferência no estabelecimento e validação pelo gestor. **Não comprova posse nem entrega por si só.**
- **Credencial privada (`CLM-XXXX-XXXX-XXXX-XXXX`):** segredo independente de alta entropia (80 bits CSPRNG) gerado apenas para descartes anônimos iniciados pelo cidadão na web (`WEB_ANONYMOUS`), armazenado somente via HMAC-SHA256 em `registry.disposal_claim_tokens`, exibido **uma única vez** ao cidadão na criação, com expiração configurável, uso único atômico (`SELECT ... FOR UPDATE` / atualização condicional) e proteção contra força bruta.

### 2.2. Registros presenciais originados pelo gestor (`MANAGER_IN_PERSON`)
- Inspeção do schema `auth.users` confirmou ausência de campo de telefone e ausência de infraestrutura de envio de SMS/OTP/e-mail na aplicação.
- Conforme os requisitos de segurança da etapa, **um segredo exibido na tela do próprio estabelecimento não comprova titularidade independente do cidadão** e o gestor não pode vincular descartes a terceiros digitando nome, e-mail ou telefone.
- Portanto, registros presenciais gerados pelo gestor são válidos e auditáveis (`VERIFIED_RECEIPT` ou `PENDING_VALIDATION`), mas **não emitem credencial retroativa automática (`claim_eligible = false`)**, documentando explicitamente essa limitação no MVP sem simular envios de OTP/SMS/e-mail.

### 2.3. Separação de eixos e proteção de capacidades
- **Eixo 1 — Estado do descarte:** `REPORTED_UNVERIFIED`, `PENDING_VALIDATION`, `VERIFIED_RECEIPT`, `REJECTED`, `CANCELLED`, `EXPIRED`. Registros confirmados (`VERIFIED_RECEIPT`) não podem ser cancelados livremente pelo cidadão nem excluídos; eventual anulação legítima exige operação auditada com motivo (`REVERSAL_VOIDED`) e estorno no extrato de pontos.
- **Eixo 2 — Titularidade (`registry.citizen_disposal_links`):** isolada da tabela `registry.disposal_records`, respeitando `ON DELETE CASCADE` na exclusão LGPD e desvínculo explícito sem perda das estatísticas agregadas. O gestor autorizado visualiza apenas `display_name` do cidadão vinculado (nunca `email` ou `id`).
- **Eixo 3 — Capacidade operacional (Fase 2):** validações e confirmações em `registry` **nunca** alteram silenciosamente `location.point_capacities.current_volume`, preservando o bloqueio rígido de capacidade máxima, versionamento otimista e trilha de auditoria da Fase 2.

### 2.4. Coesão do módulo de pontuação dentro de `registry`
- A política (`registry.scoring_program_config`, `registry.scoring_rules`) e o extrato (`registry.citizen_points_ledger`) permanecem no contexto `registry` dentro das camadas Clean Architecture (`domain/`, `application/`, `infrastructure/`, `presentation/`), garantindo atomicidade na mesma transação da confirmação ou reivindicação sem criar acoplamento circular entre módulos.
