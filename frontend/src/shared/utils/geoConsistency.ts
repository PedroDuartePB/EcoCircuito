export const VALID_BR_STATES = new Set([
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
]);

const KNOWN_CITY_CENTERS: Record<string, { lat: number; lon: number; label: string }> = {
  "rio tinto|PB": { lat: -6.81136, lon: -35.07543, label: "Rio Tinto/PB" },
  "mamanguape|PB": { lat: -6.8337, lon: -35.1213, label: "Mamanguape/PB" },
  "marcacao|PB": { lat: -6.77, lon: -35.015, label: "Marcação/PB" },
  "baia da traicao|PB": { lat: -6.6912, lon: -34.9371, label: "Baía da Traição/PB" },
  "capim|PB": { lat: -6.9166, lon: -35.1675, label: "Capim/PB" },
  "joao pessoa|PB": { lat: -7.1151, lon: -34.8611, label: "João Pessoa/PB" },
  "recife|PE": { lat: -8.0476, lon: -34.877, label: "Recife/PE" },
};

const STATE_BOUNDS: Record<
  string,
  { minLat: number; maxLat: number; minLon: number; maxLon: number }
> = {
  PB: { minLat: -8.35, maxLat: -5.95, minLon: -38.85, maxLon: -34.7 },
  PE: { minLat: -9.55, maxLat: -7.1, minLon: -41.4, maxLon: -34.75 },
};

export const normalizeGeoText = (value: string): string => {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
};

const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const rKm = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * rKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export function detectGeoAddressInconsistency(params: {
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
}): string | null {
  const { city, state, latitude, longitude } = params;
  if (latitude === null || longitude === null) {
    return null;
  }
  const stateUpper = state.trim().toUpperCase();
  const key = `${normalizeGeoText(city)}|${stateUpper}`;
  const ref = KNOWN_CITY_CENTERS[key];
  if (ref) {
    const dist = haversineKm(latitude, longitude, ref.lat, ref.lon);
    if (dist > 35) {
      return `As coordenadas atuais (${latitude.toFixed(5)}, ${longitude.toFixed(5)}) ficam a cerca de ${Math.round(dist)} km da referência urbana de ${ref.label}. Revise em "Corrigir localização".`;
    }
  }

  const bounds = STATE_BOUNDS[stateUpper];
  if (
    bounds &&
    (latitude < bounds.minLat ||
      latitude > bounds.maxLat ||
      longitude < bounds.minLon ||
      longitude > bounds.maxLon)
  ) {
    return `As coordenadas atuais (${latitude.toFixed(5)}, ${longitude.toFixed(5)}) estão fora da faixa geográfica esperada para ${stateUpper}. Revise em "Corrigir localização".`;
  }

  if (stateUpper === "PB" && latitude < -7.6 && longitude > -35.5) {
    return `As coordenadas atuais (${latitude.toFixed(5)}, ${longitude.toFixed(5)}) apontam para região ao sul da divisa litorânea da PB. Revise em "Corrigir localização".`;
  }

  return null;
}

const hasTwoLetters = (value: string): boolean => {
  const letters = value.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g);
  return Boolean(letters && letters.length >= 2);
};

export function validatePointInfoForm(input: {
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  receivingCostDetails?: string;
}): string | null {
  const cleanName = input.name.trim().replace(/\s+/g, " ");
  if (cleanName.length < 2 || cleanName.length > 160 || !hasTwoLetters(cleanName)) {
    return "Informe um nome de estabelecimento válido (2 a 160 caracteres).";
  }

  const cleanAddress = input.address.trim().replace(/\s+/g, " ");
  if (cleanAddress.length < 4 || cleanAddress.length > 280 || !hasTwoLetters(cleanAddress)) {
    return "Informe um endereço válido e completo (4 a 280 caracteres).";
  }

  const cleanNeighborhood = input.neighborhood.trim().replace(/\s+/g, " ");
  if (
    cleanNeighborhood.length < 2 ||
    cleanNeighborhood.length > 120 ||
    !hasTwoLetters(cleanNeighborhood)
  ) {
    return "Informe um bairro válido (2 a 120 caracteres).";
  }

  const cleanCity = input.city.trim().replace(/\s+/g, " ");
  if (cleanCity.length < 2 || cleanCity.length > 120 || !hasTwoLetters(cleanCity)) {
    return "Informe uma cidade válida (2 a 120 caracteres).";
  }

  const cleanState = input.state.trim().toUpperCase();
  if (!VALID_BR_STATES.has(cleanState)) {
    return "Informe uma UF brasileira válida com 2 letras (ex.: PB, PE).";
  }

  if (input.receivingCostDetails && input.receivingCostDetails.trim().length > 240) {
    return "Detalhes de recebimento devem ter no máximo 240 caracteres.";
  }

  return null;
}
