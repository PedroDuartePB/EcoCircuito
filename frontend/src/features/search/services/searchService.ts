import { apiClient } from "../../../api/client";
import { isDemoModeEnabled } from "../../../shared/config/dataMode";
import {
  type GeoCoordinates,
  type PointSearchFilters,
  type PublicCapacityStatus,
  type PublicCollectionPoint,
} from "../../../shared/types/domain";
import { DEMO_COLLECTION_POINTS } from "../data/demoPoints";

const CAPACITY_WEIGHT: Record<PublicCapacityStatus, number> = {
  AVAILABLE: 0,
  NEAR_LIMIT: 1,
  NOT_INFORMED: 2,
  FULL: 3,
};

function calculateDemoDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const earthRadiusKm = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return parseFloat((earthRadiusKm * c).toFixed(1));
}

function filterAndRankDemoPoints(
  filters: PointSearchFilters,
  userCoords: GeoCoordinates | null
): PublicCollectionPoint[] {
  let results: PublicCollectionPoint[] = DEMO_COLLECTION_POINTS.map((pt) => ({
    ...pt,
    distanceKm: userCoords
      ? calculateDemoDistanceKm(userCoords.latitude, userCoords.longitude, pt.latitude, pt.longitude)
      : undefined,
  }));

  // Filtro textual aplicado somente quando o usuário digitou localidade manual
  if (filters.locationQuery.trim() !== "") {
    const qTokens = filters.locationQuery
      .toLowerCase()
      .replace(/[,.-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 0);

    results = results.filter((p) => {
      const fullString = `${p.name} ${p.address} ${p.neighborhood} ${p.city} ${p.state}`.toLowerCase();
      return (
        qTokens.every((token) => fullString.includes(token)) ||
        qTokens.some((token) => token.length >= 3 && fullString.includes(token))
      );
    });
  }

  if (filters.materialType && filters.materialType !== "all") {
    const mat = filters.materialType.toLowerCase();
    results = results.filter((p) =>
      p.acceptedMaterials.some((m) => m.toLowerCase().includes(mat))
    );
  }

  if (filters.onlyAvailable) {
    results = results.filter((p) => p.capacityStatus !== "FULL" && p.capacityStatus !== "NOT_INFORMED");
  }

  if (filters.onlyFree) {
    results = results.filter((p) => p.receivingCost === "FREE");
  }

  // Ranking imparcial: disponibilidade -> menor distância -> ID determinístico
  results.sort((a, b) => {
    const weightDiff = CAPACITY_WEIGHT[a.capacityStatus] - CAPACITY_WEIGHT[b.capacityStatus];
    if (weightDiff !== 0) {
      return weightDiff;
    }

    const distA = a.distanceKm ?? Number.POSITIVE_INFINITY;
    const distB = b.distanceKm ?? Number.POSITIVE_INFINITY;
    if (distA !== distB) {
      return distA - distB;
    }

    return a.id.localeCompare(b.id);
  });

  return results;
}

export async function searchCollectionPoints(
  filters: PointSearchFilters,
  userCoords: GeoCoordinates | null,
  signal?: AbortSignal
): Promise<PublicCollectionPoint[]> {
  if (isDemoModeEnabled()) {
    return filterAndRankDemoPoints(filters, userCoords);
  }

  // Contratos futuros da Fase 3 (nunca mascarar erro HTTP com fallback silencioso)
  if (userCoords) {
    const response = await apiClient.request<{ items: PublicCollectionPoint[] }>("/points/search", {
      method: "POST",
      credentials: "omit",
      body: {
        latitude: userCoords.latitude,
        longitude: userCoords.longitude,
        radius_km: 30,
        material_name: filters.materialType === "all" ? undefined : filters.materialType,
        only_available: filters.onlyAvailable,
        only_free: filters.onlyFree,
      },
      signal,
    });
    return response.items;
  }

  const params = new URLSearchParams();
  if (filters.locationQuery.trim()) {
    params.set("city", filters.locationQuery.trim());
  }
  if (filters.materialType && filters.materialType !== "all") {
    params.set("material", filters.materialType);
  }
  if (filters.onlyAvailable) {
    params.set("only_available", "true");
  }
  if (filters.onlyFree) {
    params.set("only_free", "true");
  }

  const query = params.toString();
  const response = await apiClient.request<{ items: PublicCollectionPoint[] }>(
    query ? `/points?${query}` : "/points",
    {
      method: "GET",
      credentials: "omit",
      signal,
    }
  );
  return response.items;
}
