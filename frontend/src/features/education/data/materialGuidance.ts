import { type PublicCapacityStatus } from "../../../shared/types/domain";

export interface MaterialHandlingGuidance {
  iconName: string;
  description: string;
  examples: string[];
  properDisposalGuide: string;
  safetyHazards?: string;
  isHazardous: boolean;
  reuseRecommendation: string;
}

/**
 * Orientações técnicas estáticas associadas apenas aos slugs oficiais retornados por GET /api/v1/materials.
 * Nunca cria categorias fictícias além dos itens reais presentes no catálogo do backend.
 */
export const MATERIAL_HANDLING_GUIDANCE: Record<string, MaterialHandlingGuidance> = {
  "celulares-tablets": {
    iconName: "Smartphone",
    description:
      "Aparelhos móveis e dispositivos portáteis com baterias internas de lítio e componentes eletrônicos sensíveis.",
    examples: ["Smartphones", "Tablets", "Leitores digitais", "Celulares antigos"],
    properDisposalGuide:
      "Faça backup dos seus arquivos, restaure para padrões de fábrica e remova chip SIM e cartão SD.",
    safetyHazards:
      "Se a bateria estiver inchada, não tente removê-la nem force recarga; entregue o aparelho inteiro protegido.",
    isHazardous: false,
    reuseRecommendation: "Avalie conserto técnico ou doação para reuso caso ainda funcione.",
  },
  "computadores-notebooks": {
    iconName: "Laptop",
    description:
      "Equipamentos de informática pessoal, placas, fontes, notebooks e periféricos que exigem triagem especializada.",
    examples: ["Notebooks", "Computadores desktop", "Monitores", "Teclados e fontes"],
    properDisposalGuide:
      "Apague discos e contas vinculadas de forma segura antes de entregar para reciclagem ou recondicionamento.",
    isHazardous: false,
    reuseRecommendation:
      "Programas comunitários ou escolas podem aproveitar equipamentos funcionais após limpeza de dados.",
  },
  "pilhas-baterias": {
    iconName: "BatteryWarning",
    description:
      "Pilhas alcalinas, recarregáveis, baterias portáteis de íons de lítio e acumuladores de pequeno porte.",
    examples: ["Pilhas AA/AAA", "Baterias de notebook", "Power banks", "Baterias tipo moeda"],
    properDisposalGuide:
      "Isole os polos metálicos com fita isolante e mantenha em embalagem seca separada de metais.",
    safetyHazards:
      "Risco de curto-circuito, vazamento químico ou aquecimento se perfuradas, amassadas ou expostas ao calor.",
    isHazardous: true,
    reuseRecommendation: "Prefira pilhas recarregáveis certificadas para reduzir descarte recorrente.",
  },
  "cabos-carregadores": {
    iconName: "Plug",
    description:
      "Cabos de energia e dados, fontes externas, extensões elétricas e adaptadores fora de uso.",
    examples: ["Cabos USB", "Carregadores de celular", "Fontes de notebook", "Adaptadores AC/DC"],
    properDisposalGuide:
      "Enrole os cabos separadamente de pilhas ou líquidos e entregue secos no compartimento indicado.",
    isHazardous: false,
    reuseRecommendation:
      "Carregadores compatíveis em bom estado podem servir a outros usuários antes do descarte.",
  },
  "eletrodomesticos-pequenos": {
    iconName: "Cpu",
    description:
      "Pequenos aparelhos elétricos de uso doméstico fora de operação ou sem reparo viável.",
    examples: ["Roteadores", "Liquidificadores", "Ferros elétricos", "Cafeteiras e ventiladores portáteis"],
    properDisposalGuide:
      "Limpe resíduos externos, desconecte cabos soltos e confirme se o ponto escolhido comporta o volume.",
    isHazardous: false,
    reuseRecommendation:
      "Verifique oficinas locais ou assistência técnica caso o defeito seja apenas no cabo ou fusível.",
  },
  lampadas: {
    iconName: "Lightbulb",
    description:
      "Lâmpadas fluorescentes, compactas e de LED que exigem transporte protegido contra quebra.",
    examples: ["Lâmpadas fluorescentes tubulares", "Fluorescentes compactas", "Lâmpadas LED"],
    properDisposalGuide:
      "Transporte na embalagem original ou caixa rígida protegida e entregue intactas em ponto habilitado.",
    safetyHazards:
      "Lâmpadas fluorescentes quebradas podem liberar vapor de mercúrio e gerar estilhaços cortantes.",
    isHazardous: true,
    reuseRecommendation: "Troque por LED de longa duração apenas após fim da vida útil da lâmpada atual.",
  },
};

export const MATERIAL_UNIT_LABELS: Record<"KG" | "UNIT" | "LITER", string> = {
  KG: "Quilogramas (kg)",
  UNIT: "Unidades (un.)",
  LITER: "Litros (L)",
};

export const PUBLIC_CAPACITY_LABELS: Record<PublicCapacityStatus, string> = {
  AVAILABLE: "Disponível",
  NEAR_LIMIT: "Próximo do limite",
  FULL: "Lotado",
  NOT_INFORMED: "Não informado",
};
