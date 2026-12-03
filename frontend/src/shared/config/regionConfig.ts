/**
 * Configuração geográfica centralizada do EcoCircuito.
 * Coordenadas da sede urbana de Rio Tinto (IBGE 2512903, SIRGAS2000/WGS84)
 * e referência de João Pessoa (IBGE 2507507, SIRGAS2000/WGS84).
 *
 * Os municípios vizinhos funcionam exclusivamente como referências regionais
 * de centro de busca no mapa — nunca como criação automática de pontos fictícios.
 */
export interface RegionalPresetCenter {
  id: string;
  label: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
}

export const DEFAULT_REGION = {
  id: "rio-tinto",
  name: "Rio Tinto, PB",
  city: "Rio Tinto",
  state: "PB",
  latitude: -6.81136,
  longitude: -35.07543,
  defaultRadiusKm: 30,
} as const;

export const JOAO_PESSOA_REGION: RegionalPresetCenter = {
  id: "joao-pessoa",
  label: "João Pessoa, PB (Centro)",
  city: "João Pessoa",
  state: "PB",
  latitude: -7.1151,
  longitude: -34.8611,
};

export const SEARCH_RADIUS_OPTIONS: readonly number[] = [5, 15, 30, 50, 100];

export function getNextRadiusKm(currentRadiusKm: number): number | null {
  for (const option of SEARCH_RADIUS_OPTIONS) {
    if (option > currentRadiusKm) {
      return option;
    }
  }
  return null;
}

export const REGIONAL_PRESET_CENTERS: readonly RegionalPresetCenter[] = [
  {
    id: "rio-tinto",
    label: "Rio Tinto, PB (Centro)",
    city: "Rio Tinto",
    state: "PB",
    latitude: -6.81136,
    longitude: -35.07543,
  },
  {
    id: "mamanguape",
    label: "Mamanguape, PB",
    city: "Mamanguape",
    state: "PB",
    latitude: -6.8337,
    longitude: -35.1213,
  },
  {
    id: "marcacao",
    label: "Marcação, PB",
    city: "Marcação",
    state: "PB",
    latitude: -6.77,
    longitude: -35.015,
  },
  {
    id: "baia-da-traicao",
    label: "Baía da Traição, PB",
    city: "Baía da Traição",
    state: "PB",
    latitude: -6.6912,
    longitude: -34.9371,
  },
  {
    id: "capim",
    label: "Capim, PB",
    city: "Capim",
    state: "PB",
    latitude: -6.9166,
    longitude: -35.1675,
  },
];
