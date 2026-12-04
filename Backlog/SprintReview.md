# EcoCircuito – Sprint Review (Sprint 5)

## 1. Meta da Sprint (proposta)

Entregar o núcleo do MVP: o cidadão encontra pontos de coleta no mapa com filtro por material e ordenação imparcial, e o responsável pelo ponto atualiza a capacidade e o mapa reflete essa mudança. Tudo isso sobre uma base segura (JWT, bcrypt e RBAC) e com interface responsiva e acessível.

## 2. Escopo planejado

A Sprint 5 tinha **10 itens e 68 story points**. Itens essenciais somam 50 pontos (74%), itens importantes 15 pontos e o item desejável 3 pontos.

| Prioridade do cliente | Itens | Story points |
| --- | --- | --- |
| Essencial | RF09, RF06, RF08, RF10, RNF03, RNF05 | 50 |
| Importante | RF11, RF12, RNF13 | 15 |
| Desejável | RF03 | 3 |

## 3. Status por item

| ID | Item | SP | O que os artefatos evidenciam | Status |
| --- | --- | --- | --- | --- |
| RF09 | Busca imparcial no mapa | 13 | UML: Search Module com GeoSearchRepository (ST_DistanceSphere/Haversine) e regra de Ordenação Imparcial. Protótipo: mapa com filtros Tipo de item, Aberto agora e Até 10 km, e lista ordenada por distância | Modelado , prototipado e implementado. |
| RF06 | Gerenciamento de capacidade | 8 | UML: CapacityService, padrão State (Disponível, Limite, Lotado), persistência ACID e evento CapacityFull assinado pela busca. Protótipo: painel com capacidade por tipo e alerta de recolhimento | Modelado , prototipado e implementado. |
| RNF03 | Segurança de senhas e controle de acesso | 8 | UML: security.py com JWT, bcrypt com salt e RBAC no gateway | Modelado e implementado |
| RNF05 | Responsividade | 8 | UML: camada SSR em HTML5/CSS3 com abordagem mobile-first. Sem evidência de teste em Chrome, Firefox, Edge e Safari | Modelado e implementado |
| RF08 | Acessibilidade e desempenho | 8 | UML cita alto contraste. Protótipo ainda tem textos pequenos e acinzentados, como o aviso de exemplos ilustrativos, que Gemilson apontou como difícil de ler | Parcial |
| RF10 | Consulta de materiais aceitos | 5 | UML: previsto no Search Module. Protótipo: cards com tags de materiais (Celulares, Pilhas, Cabos). Não aparece o painel com materiais aceitos e não aceitos | Parcial |
| RF12 | Registro e confirmação de descarte | 5 | Protótipo: card Novo descarte com item, ponto e botão Registrar descarte. Nenhum módulo de registro no UML | Parcial (apenas interface) |
| RF03 | Orientações de manuseio | 3 | Protótipo: seções O que você pode descartar e Por que descartar corretamente. Falta validar o conteúdo com especialistas (SE22) | Parcial |
| RF11 | Privacidade no registro (UUID anônimo) | 5 | Sem módulo de registro no UML. O protótipo pede que o usuário entre na conta para salvar o registro | Sem evidência. Confirmar |
| RNF13 | Recuperação de dados e integridade | 5 | UML mostra apenas ACID Commit. Não há rotina de backup nem procedimento de restauração | Sem evidência. Confirmar |

**Resumo por nível de evidência (em story points):**

| Nível | Pontos | Itens |
| --- | --- | --- |
| Modelado ou prototipado, a confirmar como concluído | 37 | RF09, RF06, RNF03, RNF05 |
| Parcial | 21 | RF08, RF10, RF12, RF03 |
| Sem evidência | 10 | RF11, RNF13 |

A velocidade real só pode ser calculada depois que o time confirmar, item a item, o que atende à Definição de Pronto.

## 4. Roteiro de demonstração

A demonstração segue os cenários BDD já escritos:

1. **Busca imparcial (RF09).** O cidadão informa que precisa descartar um computador antigo, aplica o filtro de material e recebe pontos ordenados só por distância e capacidade.
2. **Materiais aceitos (RF10).** O cidadão toca em um ponto e vê o painel com materiais aceitos e não aceitos.
3. **Gestão de capacidade (RF06 e RNF03).** O responsável faz login, muda o ponto para Lotado e o mapa atualiza. O evento CapacityFull faz a busca priorizar pontos alternativos.
4. **Controle de acesso (RNF03).** Mostrar que um usuário comum não consegue alterar a capacidade.
5. **Acessibilidade e responsividade (RF08 e RNF05).** Executar o fluxo em celular de tela pequena, com alto contraste.
6. **Registro anônimo (RF11 e RF12).** Mostrar somente se estiver implementado.

## 5. Feedback dos stakeholders

O feedback abaixo vem das entrevistas feitas sobre o protótipo de tela. Ele deve ser reapresentado às três personas com a build da Sprint 5.

| Persona | O que aprovaram | O que falta | Histórias relacionadas |
| --- | --- | --- | --- |
| Gemilson Pereira (cidadão) | Busca logo no início, filtro Aberto agora, faixas por extenso (Disponível, Quase cheio, Lotado), consulta sem cadastro | Selo de ponto verificado, passo a passo para apagar dados do aparelho, comprovante de descarte com data e ponto, clareza sobre a guarda da localização, letras maiores e com mais contraste, indicação de quem responde pelo app e como reclamar | SE13, SE18, SE20, SE06, SE10, SE25, RNF06 |
| Gepeto da Silva (ponto comunitário) | Faixas de situação e ícones de item | Botão grande de um toque para o status, funcionamento sem sinal com envio posterior, aviso de que o ponto não abre hoje, orientação em áudio ou foto sobre bateria, cadastro curto com ajuda inicial, direito de resposta, só a faixa pública, sem os quilos | SE12, SE17, SE09, SE22, RNF02 |
| Cláudia Moraes (gestão do ponto) | Capacidade por tipo, histórico de volume, lista pública só com faixas | Visão do que está a caminho, exportação do histórico, permissões por perfil, validação de registros falsos, contestação e direito de resposta, verificação do ponto, custos e condições de recebimento | SE03, SE06, SE17, SE13, SE07, RNF04 |

## 6. Alinhamento arquitetural

A arquitetura mudou entre os artefatos. O SeedBase descrevia microsserviços (Search, Capacity, Registry e Content), um app React Native e um banco anônimo separado para registros. O UML da Sprint 5 mostra um **monólito modular orientado a eventos**, com Clean Architecture, SSR em Python e FastAPI como gateway.

A mudança é compatível com o RNF10 da v3, que aceita Clean Architecture quando o sistema é monolítico, e é razoável para uma equipe de cinco pessoas. Ela deixa três pontos abertos:

- Os módulos Registry e Content do SeedBase não aparecem no UML. Não há registro de onde ficam RF03, RF11 e RF12.
- O GeoDB aparece como PostGIS **ou** fallback SQLite. O SQLite não tem ST_DistanceSphere, então o cálculo cai em Haversine na aplicação, o que pode pesar no RNF02 (resposta em até 3 s) quando houver muitos pontos.
- O RNF14 pede 1.000 usuários simultâneos. Com SSR e broker em processo, essa meta ainda não tem estratégia de validação.
