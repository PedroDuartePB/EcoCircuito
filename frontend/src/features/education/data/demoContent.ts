import {
  type EducationalArticle,
  type MaterialCategoryInfo,
} from "../../../shared/types/domain";

export const DEMO_MATERIAL_CATEGORIES: MaterialCategoryInfo[] = [
  {
    id: "cat-1",
    name: "Celulares e tablets",
    slug: "celulares-tablets",
    iconName: "Smartphone",
    description:
      "Smartphones, celulares tradicionais, tablets, leitores digitais e fones de ouvido bluetooth.",
    examples: ["Smartphones", "Tablets", "Leitores digitais", "Smartwatches"],
    properDisposalGuide:
      "Faça backup completo das suas fotos e contas. Realize a restauração para os padrões de fábrica antes de descartar. Caso o aparelho não ligue, entregue em ponto verificado para destruição física segura de memórias.",
    safetyHazards:
      "Atenção para baterias de lítio estufadas: não perfure, não comprima e guarde em recipiente seco longe de calor até a entrega.",
    isHazardous: true,
    reuseRecommendation:
      "Se o aparelho ainda estiver funcionando, avalie doar para instituições sociais, escolas ou conhecidos antes de encaminhar à reciclagem.",
  },
  {
    id: "cat-2",
    name: "Computadores e notebooks",
    slug: "computadores-notebooks",
    iconName: "Laptop",
    description:
      "Desktops, laptops, servidores domésticos, monitores LCD/LED, teclados e mouses.",
    examples: ["Notebooks", "Gabinetes", "Placas-mãe", "Fontes", "Monitores"],
    properDisposalGuide:
      "Remova discos rígidos (HDs e SSDs) caso deseje guardá-los ou execute sobrescrita segura antes da entrega. Desconecte cabos e periféricos.",
    safetyHazards:
      "Monitores e fontes possuem capacitores que retêm carga elétrica. Não desmonte fontes de alimentação ou circuitos por conta própria.",
    isHazardous: true,
    reuseRecommendation:
      "Computadores antigos muitas vezes suportam sistemas operacionais leves e podem servir para estudos e inclusão digital.",
  },
  {
    id: "cat-3",
    name: "Pilhas e baterias",
    slug: "pilhas-baterias",
    iconName: "BatteryCharging",
    description:
      "Pilhas alcalinas (AA, AAA, C, D, 9V), baterias recarregáveis de íon de lítio e baterias botão.",
    examples: ["Pilhas AA/AAA", "Baterias de ferramentas", "Pilhas moeda"],
    properDisposalGuide:
      "Isole os terminais positivo e negativo com fita adesiva comum para evitar curto-circuitos e risco de fogo durante o transporte.",
    safetyHazards:
      "PERIGO: Pilhas vazando ou baterias estufadas contêm substâncias corrosivas. Manuseie com proteção adequada e nunca descarte no lixo comum.",
    isHazardous: true,
    reuseRecommendation:
      "Sempre que possível, dê preferência a pilhas recarregáveis de longa duração.",
  },
  {
    id: "cat-4",
    name: "Cabos e carregadores",
    slug: "cabos-carregadores",
    iconName: "Plug",
    description:
      "Cabos USB, cabos de força, carregadores de parede, adaptadores HDMI, réguas e extensões.",
    examples: ["Cabos USB-C", "Carregadores", "Cabos HDMI/VGA", "Adaptadores"],
    properDisposalGuide:
      "Enrole os cabos sem nós excessivos para facilitar a triagem nas cooperativas.",
    safetyHazards:
      "Cabos desencapados com fios expostos não devem ser reutilizados em tomadas residenciais.",
    isHazardous: false,
    reuseRecommendation:
      "Verifique se conhecidos ou assistências técnicas locais precisam de cabos sobressalentes funcionais.",
  },
  {
    id: "cat-5",
    name: "Eletrodomésticos pequenos",
    slug: "eletrodomesticos-pequenos",
    iconName: "Coffee",
    description:
      "Cafeteiras, ferros de passar, liquidificadores, batedeiras, torradeiras e secadores de cabelo.",
    examples: ["Secadores", "Liquidificadores", "Cafeteiras", "Ferros de passar"],
    properDisposalGuide:
      "Limpe resíduos de alimentos ou líquidos antes de entregar e enrole o cabo elétrico ao redor do aparelho.",
    safetyHazards:
      "Embale lâminas cortantes em proteção rígida para segurança dos trabalhadores da triagem.",
    isHazardous: false,
    reuseRecommendation:
      "Muitos defeitos comuns em pequenos aparelhos são reparáveis com baixo custo em oficinas locais.",
  },
  {
    id: "cat-6",
    name: "Lâmpadas",
    slug: "lampadas",
    iconName: "Lightbulb",
    description: "Lâmpadas fluorescentes tubulares e compactas, lâmpadas de LED e halógenas.",
    examples: ["Fluorescentes compactas", "Tubulares", "Lâmpadas LED"],
    properDisposalGuide:
      "Mantenha a lâmpada intacta. Transporte dentro da embalagem original ou envolvida em papelão.",
    safetyHazards:
      "ALERTA DE SEGURANÇA: Lâmpadas fluorescentes contêm mercúrio. Se quebrar, ventile o ambiente, não aspire e recolha os fragmentos com proteção.",
    isHazardous: true,
    reuseRecommendation:
      "Lâmpadas queimadas exigem destinação em pontos específicos de logística reversa.",
  },
];

export const DEMO_EDUCATIONAL_ARTICLES: EducationalArticle[] = [
  {
    id: "art-1",
    slug: "eletronico-nao-pertence-natureza",
    title: "Seu eletrônico não pertence à natureza.",
    tag: "MEIO AMBIENTE",
    badgeColor: "bg-status-okBg text-status-okFg border border-status-okBorder",
    subtitle: "Metais pesados e a contaminação silenciosa do ecossistema.",
    summary:
      "Metais pesados como chumbo, mercúrio e cádmio presentes em circuitos contaminam o solo e lençóis freáticos quando descartados incorretamente.",
    fullContent: [
      "Equipamentos eletroeletrônicos contêm metais pesados e substâncias químicas que exigem triagem e logística reversa adequadas.",
      "Quando descartados em lixo comum ou terrenos baldios, a corrosão libera compostos tóxicos que podem atingir solo e água subterrânea.",
      "O encaminhamento a pontos de coleta regulares fortalece o cumprimento da Política Nacional de Resíduos Sólidos (Lei Federal nº 12.305/2010).",
    ],
    keyRecommendations: [
      "Nunca descarte eletrônicos no lixo doméstico.",
      "Separe cabos e pilhas em recipiente seco até a entrega.",
      "Confirme previamente quais materiais o ponto selecionado aceita.",
    ],
    source: "Ministério do Meio Ambiente e Mudança do Clima (MMA) & PNRS (Lei 12.305/2010)",
    technicalValidation: "Conteúdo demonstrativo alinhado às diretrizes técnicas da PNRS.",
    reviewedAt: "2026-11-23",
    iconType: "environment",
  },
  {
    id: "art-2",
    slug: "cuidar-do-planeta-e-cuidar-de-voce",
    title: "Cuidar do planeta é cuidar de você.",
    tag: "SAÚDE E SEGURANÇA",
    badgeColor: "bg-status-infoBg text-status-infoFg border border-status-infoBorder",
    subtitle: "Prevenção de acidentes com pilhas, telas e baterias danificadas.",
    summary:
      "O contato com baterias instáveis e componentes quebrados traz riscos químicos, cortes e incêndios aos cidadãos e trabalhadores da reciclagem.",
    fullContent: [
      "Baterias de íon de lítio danificadas ou estufadas podem aquecer rapidamente se comprimidas ou perfuradas.",
      "Pilhas vazando contêm substâncias alcalinas ou ácidas corrosivas; evite contato direto com a pele e olhos.",
      "Proteger terminais elétricos e embalar vidros evita acidentes de trabalho nas cooperativas de triagem.",
    ],
    keyRecommendations: [
      "Afaste baterias estufadas ou aquecidas de materiais inflamáveis.",
      "Isole os polos de pilhas com fita adesiva antes do transporte.",
      "Nunca desmonte ou perfure baterias seladas por conta própria.",
    ],
    source: "Fundacentro & ABNT NBR 10004 (orientações de segurança)",
    technicalValidation: "Conteúdo demonstrativo sujeito à revisão formal da Fase 5.",
    reviewedAt: "2026-11-23",
    iconType: "health",
  },
  {
    id: "art-3",
    slug: "fim-de-um-uso-inicio-de-outro",
    title: "O fim de um uso. O início de outro.",
    tag: "ECONOMIA CIRCULAR",
    badgeColor: "bg-status-warnBg text-status-warnFg border border-status-warnBorder",
    subtitle: "Reutilização, reparo e recuperação de materiais estratégicos.",
    summary:
      "Antes da reciclagem, o reparo e a doação ampliam a vida útil dos dispositivos e reduzem a extração de recursos naturais.",
    fullContent: [
      "Avaliar se um aparelho ainda funciona ou pode ser consertado evita a geração precoce de resíduos (ODS 12).",
      "Quando o equipamento não tem mais uso, a reciclagem adequada recupera cobre, alumínio, ouro e plásticos técnicos para novos ciclos produtivos.",
    ],
    keyRecommendations: [
      "Pergunte primeiro se o equipamento pode ser reparado ou doado.",
      "Apague contas e dados pessoais antes de entregar dispositivos com memória.",
      "Utilize pontos verificados com destinação transparente.",
    ],
    source: "IPEA & Agenda 2030 / ODS 12 (ONU)",
    technicalValidation: "Conteúdo demonstrativo sujeito à revisão formal da Fase 5.",
    reviewedAt: "2026-11-23",
    iconType: "circular",
  },
];
