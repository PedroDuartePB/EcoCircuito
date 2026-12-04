# EcoCircuito – Sprint Review (Sprints 3, 4 e 5)

## 1. Sprint 3 – Requisitos não funcionais e cenários BDD

### Meta (proposta)

Especificar os requisitos não funcionais do EcoCircuito e transformar os cenários de uso (BDD) em histórias funcionais mais objetivas.

### Entregas

| Entrega | Evidência nos artefatos | Observação de qualidade |
| --- | --- | --- |
| Histórias não funcionais RNF01 a RNF14 | 14 histórias com detalhamento e critérios de aceitação, todas com fonte IA | Só 3 têm meta numérica (RNF01: 80% de sucesso em testes, RNF02: 3 segundos, RNF12: 90% das informações corretas). Os demais critérios são qualitativos |
| 7 cenários BDD | Cenários narrativos em formato Dado, Quando, Então: acessibilidade, busca no mapa, consulta de materiais, limite de capacidade, manuseio de resíduos, privacidade no registro e registro de descarte | Cada cenário aponta para um RF. Há erros de digitação nos títulos (Acessiblidade, Refente) |
| US Funcionais v2 | 7 histórias derivadas dos cenários, com critérios de aceitação | Os IDs foram renumerados e colidem com os da v1 (ver abaixo) |

**Colisão de IDs introduzida na v2.** O mesmo código passou a designar histórias diferentes:

| ID | v1 | v2 |
| --- | --- | --- |
| RF01 | Busca com Filtros | Consulta de Materiais Aceitos |
| RF02 | Detalhes do Ponto de Coleta | Acessibilidade e Desempenho |
| RF04 | Histórico de Descartes | Registro e Confirmação de Descarte |
| RF05 | Opção de Descarte | Privacidade no Registro de Descarte |
| RF07 | Rotas no Mapa | Imparcial no Mapa |

**Escopo da v1 que não reaparece.** Histórico de Descartes, Opção de Descarte e Rotas no Mapa não aparecem na v2, na v3 nem no Planning Poker. Não há decisão registrada sobre se foram adiados ou descartados.

### Demonstração sugerida

Percorrer um cenário BDD completo, do cenário até a história v2 e os requisitos não funcionais relacionados. Por exemplo: cenário Acessibilidade, RF02 da v2, RNF02 e RNF06.

---

## 2. Sprint 4 – Refinamento das histórias (v3) e arquitetura inicial

### Meta (proposta)

Refinar as histórias mais importantes do MVP com requisitos técnicos verificáveis e definir uma arquitetura-alvo.

### Entregas

| Entrega | Evidência nos artefatos | Observação de qualidade |
| --- | --- | --- |
| User Stories v3 | 10 histórias: 1 funcional (RF06), 2 éticas (SE10, SE23), 6 não funcionais e 1 ética/não funcional (RNF09) | A coluna de critérios de aceitação está vazia nas 10 |
| Consolidação dos RNFs | Os 14 RNFs da Sprint 3 viraram 7 histórias: RNF01 e RNF06, RNF02 e RNF14, RNF03 e RNF04, RNF05 e RNF11, RNF07 e RNF13, RNF08 e RNF09, RNF10 | O RNF12 (Confiabilidade das Informações) ficou sem história refinada |
| Metas técnicas | WCAG 2.1 AA, TTFB abaixo de 800 ms, 1.000 usuários simultâneos, JWT/OAuth 2.0, bcrypt ou Argon2, mobile-first de 320 a 1920 px, SLA de 99,5%, RPO de 24 h, RTO de 4 h, cobertura de testes de 70%, ACID e AES-256 | Metas ambiciosas, sem estimativa de esforço nem teste de viabilidade |
| Arquitetura em microsserviços (SeedBase) | App React Native, Gateway/BFF, quatro serviços (Search, Capacity, Registry, Content), três bancos e broker de eventos | A v3 aceita microsserviços **ou** Clean Architecture se monolítico. A decisão ficou em aberto |

**Observação de rastreabilidade.** Na v3, a história de privacidade no registro aparece como SE10. No catálogo de histórias éticas, SE10 é Minimização e Retenção da Localização, e a privacidade do registro é a SE24.

### Demonstração sugerida

Mostrar como cada história da v3 se liga a um serviço ou módulo do desenho. Por exemplo: RF06 e CapacityService, SE23 e SearchService, RNF04 e Gateway.

---

## 3. Sprint 5 – Núcleo do MVP

### Meta (proposta)

Entregar o núcleo do MVP: o cidadão encontra pontos no mapa com filtro por material e ordenação imparcial, o responsável atualiza a capacidade e o mapa reflete a mudança, sobre uma base segura e com interface responsiva e acessível.

### Escopo planejado

A Sprint 5 tinha **10 itens e 68 story points**: 50 essenciais (74%), 15 importantes e 3 desejáveis.

| Prioridade do cliente | Itens | Story points |
| --- | --- | --- |
| Essencial | RF09, RF06, RF08, RF10, RNF03, RNF05 | 50 |
| Importante | RF11, RF12, RNF13 | 15 |
| Desejável | RF03 | 3 |

### Status por item

| ID | Item | SP | O que foi modelado ou prototipado | Status |
| --- | --- | --- | --- | --- |
| RF09 | Busca imparcial no mapa | 13 | UML: Search Module com GeoSearchRepository (ST_DistanceSphere/Haversine) e Ordenação Imparcial. Protótipo: filtros Tipo de item, Aberto agora e Até 10 km, lista ordenada por distância | Implementado |
| RF06 | Gerenciamento de capacidade | 8 | UML: CapacityService, padrão State (Disponível, Limite, Lotado), persistência ACID e evento CapacityFull assinado pela busca. Protótipo: painel com capacidade por tipo e alerta de recolhimento | Implementado |
| RNF03 | Segurança de senhas e controle de acesso | 8 | UML: security.py com JWT, bcrypt com salt e RBAC no gateway | Implementado |
| RNF05 | Responsividade | 8 | UML: SSR em HTML5/CSS3, mobile-first | Implementado |
| RF08 | Acessibilidade e desempenho | 8 | UML: alto contraste na camada de apresentação | Implementado. Validar contraste e fonte (ver retrospectiva) |
| RF10 | Consulta de materiais aceitos | 5 | UML: previsto no Search Module. Protótipo: tags de materiais nos cards | Implementado |
| RF12 | Registro e confirmação de descarte | 5 | Protótipo: card Novo descarte com item, ponto e botão Registrar descarte | Implementado.|
| RF03 | Orientações de manuseio | 3 | Protótipo: seções O que você pode descartar e Por que descartar corretamente | Implementado. Falta validação de especialistas (SE22) |
| RF11 | Privacidade no registro (UUID anônimo) | 5 | Não foi modelado no UML | Pendente. Passa para a Sprint 6 |
| RNF13 | Recuperação de dados e integridade | 5 | Não foi modelado: o UML mostra só ACID Commit, sem backup nem restauração | Pendente. Passa para a Sprint 6 |

| Situação | Pontos | Itens |
| --- | --- | --- |
| Implementado | 58 (85%) | RF09, RF06, RNF03, RNF05, RF08, RF10, RF12, RF03 |
| Pendente | 10 (15%) | RF11, RNF13 |

| Prioridade do cliente | Concluído | Planejado |
| --- | --- | --- |
| Essencial | 50 | 50 (100%) |
| Importante | 5 (RF12) | 15 |
| Desejável | 3 (RF03) | 3 (100%) |

**Velocidade da Sprint 5: 58 story points.**

### Mudança de arquitetura

O UML da Sprint 5 substitui os microsserviços do SeedBase por um **monólito modular orientado a eventos**, com Clean Architecture, SSR em Python e FastAPI como gateway. Isso é compatível com o RNF10 da v3 e razoável para cinco pessoas. Pontos em aberto:

- Registry e Content não aparecem no UML. RF03 e RF12 foram implementados sem módulo correspondente no diagrama, e RF11 está pendente, então o UML precisa ser atualizado.
- O GeoDB é PostGIS **ou** fallback SQLite. O SQLite não tem ST_DistanceSphere, e o Haversine na aplicação pode pesar no limite de 3 s do RNF02.
- O OAuth 2.0 da v3 virou só JWT no UML.

### Itens da v3 sem cobertura na Sprint 5

Não entraram no Planning Poker: WCAG 2.1 AA completo (RNF06), escalabilidade para 1.000 usuários simultâneos (RNF14), cobertura de testes de 70% (RNF10) e criptografia AES-256 em repouso (RNF09). Convém decidir se viram critérios de Definição de Pronto ou itens de uma sprint futura.

### Roteiro de demonstração

1. **Busca imparcial (RF09).** O cidadão procura onde descartar um computador antigo, aplica o filtro de material e recebe pontos ordenados só por distância e capacidade.
2. **Materiais aceitos (RF10).** O cidadão toca em um ponto e vê o painel de materiais aceitos e não aceitos.
3. **Capacidade (RF06 e RNF03).** O responsável faz login, muda o ponto para Lotado, o mapa atualiza e a busca prioriza alternativas.
4. **Controle de acesso (RNF03).** Um usuário comum não consegue alterar a capacidade.
5. **Acessibilidade e responsividade (RF08 e RNF05).** Executar o fluxo em celular de tela pequena, com alto contraste.
6. **Registro de descarte (RF12).** O usuário registra o descarte e recebe a mensagem de confirmação. O anonimato (RF11) fica para a próxima sprint.

---

## 4. Feedback dos stakeholders (insumo transversal)

O feedback vem das entrevistas feitas sobre o protótipo de tela e ainda não aparece incorporado nas histórias das Sprints 3 a 5. Deve ser reapresentado às três personas com a build da Sprint 5.

| Persona | O que aprovaram | O que falta | Histórias relacionadas |
| --- | --- | --- | --- |
| Gemilson Pereira (cidadão) | Busca no início, filtro Aberto agora, faixas por extenso, consulta sem cadastro | Selo de ponto verificado, passo a passo para apagar dados do aparelho, comprovante de descarte, clareza sobre a guarda da localização, letras maiores e com mais contraste, indicação de quem responde pelo app | SE13, SE18, SE20, SE06, SE10, SE25, RNF06 |
| Gepeto da Silva (ponto comunitário) | Faixas de situação e ícones de item | Botão grande de um toque, funcionamento sem sinal, aviso de que o ponto não abre hoje, orientação em áudio ou foto sobre bateria, cadastro curto com ajuda inicial, direito de resposta, só a faixa pública | SE12, SE17, SE09, SE22, RNF02 |
| Cláudia Moraes (gestão do ponto) | Capacidade por tipo, histórico de volume, lista pública só com faixas | Visão do que está a caminho, exportação do histórico, permissões por perfil, validação de registros falsos, contestação e direito de resposta, verificação do ponto, custos e condições de recebimento | SE03, SE06, SE17, SE13, SE07, RNF04 |

## 5. Backlog para a Sprint 6

**Carry-over:** RF11 e RNF13, os itens da v3 sem cobertura e as correções de acessibilidade e de documentação apontadas na retrospectiva.

| Prioridade | Item novo vindo do feedback | Origem |
| --- | --- | --- |
| Alta | Verificação e selo de ponto de coleta (SE13) | Gemilson, Cláudia |
| Alta | Orientação para apagar dados dos aparelhos (SE18) e segurança com baterias (SE22) | Gemilson, Gepeto |
| Alta | Data de atualização e alerta de dado desatualizado (SE14) | Gemilson |
| Alta | Controle de falsos registros (SE03), compatível com o registro anônimo | Cláudia |
| Média | Botão de um toque e funcionamento offline (PWA) | Gepeto |
| Média | Custos e condições de recebimento (SE07) | Gepeto, Cláudia |
| Média | Exportação do histórico e visão do que está a caminho | Cláudia |
| Média | Comprovante de descarte e contestação (SE20, SE06) | Gemilson, Cláudia |
| Média | Registro de acessos aos dados detalhados (SE12) | Cláudia, Gepeto |
| Baixa | Direito de resposta em denúncias (SE17) | Gepeto, Cláudia |

## 6. Pontos a confirmar com o time

- A atribuição dos artefatos às Sprints 3, 4 e 5 está correta?
- RF11 e RNF13 estão como pendentes porque não foram modelados. Se algum deles foi implementado, o status muda.
- O que aconteceu com Histórico de Descartes, Opção de Descarte e Rotas no Mapa?
- Qual foi a decisão sobre registro anônimo e login?
