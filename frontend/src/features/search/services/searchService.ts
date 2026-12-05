import { apiClient, ensureCsrfToken } from "../../../api/client";
import { requestMaterialsCatalog } from "../../../shared/catalog/materialsCatalogStore";
import { DEFAULT_REGION } from "../../../shared/config/regionConfig";
import {
  type AdminPointSuggestion,
  type GeoCoordinates,
  type MaterialCatalogItem,
  type PointSearchFilters,
  type PublicCapacityStatus,
  type PublicCollectionPoint,
  type PublicPointSuggestionInput,
  type PublicSearchResultPage,
  type PublicSuggestionReceipt,
  type ReceivingCostStatus,
  type SuggestionApprovalAction,
  type SuggestionStatus,
  type WeeklyOpeningHours,
} from "../../../shared/types/domain";
import { formatLegacyOrUnknownHours } from "../../../shared/utils/openingHours";

interface BackendAcceptedMaterial {
  material_id: string;
  material_name: string;
  slug: string;
  availability: PublicCapacityStatus;
}

interface BackendSearchPoint {
  id: string;
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
  has_coordinates: boolean;
  distance_meters: number | null;
  distance_km: number | null;
  opening_hours: string;
  weekly_hours?: WeeklyOpeningHours | null;
  receiving_cost: ReceivingCostStatus;
  receiving_cost_details: string | null;
  capacity_status: PublicCapacityStatus;
  accepted_materials: BackendAcceptedMaterial[];
  verified: boolean;
  verified_at: string | null;
  updated_at: string;
}

interface BackendSearchResult {
  center: {
    latitude: number;
    longitude: number;
    label: string;
    is_default_region: boolean;
  };
  radius_km: number;
  total: number;
  page: number;
  page_size: number;
  items: BackendSearchPoint[];
}

function mapBackendPointToPublic(item: BackendSearchPoint): PublicCollectionPoint {
  return {
    id: item.id,
    name: item.name,
    address: item.address,
    neighborhood: item.neighborhood,
    city: item.city,
    state: item.state,
    latitude: item.latitude,
    longitude: item.longitude,
    hasCoordinates: item.has_coordinates,
    distanceMeters: item.distance_meters ?? undefined,
    distanceKm: item.distance_km ?? undefined,
    operatingHours: {
      weekdays: formatLegacyOrUnknownHours(item.opening_hours),
      weeklyHours: item.weekly_hours ?? null,
    },
    acceptedMaterials: item.accepted_materials.map((m) => m.material_name),
    rejectedMaterials: [],
    servicesOffered: [],
    capacityStatus: item.capacity_status,
    capacityByMaterial: item.accepted_materials.map((m) => ({
      material: m.material_name,
      status: m.availability,
    })),
    verified: item.verified,
    receivingCost: item.receiving_cost,
    costDescription: item.receiving_cost_details ?? undefined,
    receivingConditions:
      item.receiving_cost_details ||
      (item.receiving_cost === "FREE"
        ? "Recebimento gratuito para entregas compatíveis com a capacidade."
        : "Condições específicas devem ser consultadas no local."),
    updatedAt: item.updated_at ? item.updated_at.slice(0, 10) : null,
    demonstrationOnly: false,
  };
}

export async function fetchPublicMaterials(
  signal?: AbortSignal
): Promise<MaterialCatalogItem[]> {
  return requestMaterialsCatalog(signal);
}

export async function searchCollectionPointsPage(
  filters: PointSearchFilters,
  centerCoords: GeoCoordinates | null,
  signal?: AbortSignal
): Promise<PublicSearchResultPage> {
  const params = new URLSearchParams();
  const effectiveLat = centerCoords ? centerCoords.latitude : DEFAULT_REGION.latitude;
  const effectiveLon = centerCoords ? centerCoords.longitude : DEFAULT_REGION.longitude;
  params.set("lat", String(effectiveLat));
  params.set("lon", String(effectiveLon));
  params.set("radius_km", String(filters.radiusKm ?? DEFAULT_REGION.defaultRadiusKm));

  if (filters.locationQuery.trim()) {
    params.set("q", filters.locationQuery.trim());
  }
  if (filters.materialId) {
    params.set("material_id", filters.materialId);
  }
  if (filters.availability && filters.availability !== "ALL") {
    params.set("availability", filters.availability);
  }
  if (filters.onlyAvailable) {
    params.set("only_available", "true");
  }
  if (filters.onlyFree) {
    params.set("only_free", "true");
  }
  if (filters.page && filters.page > 1) {
    params.set("page", String(filters.page));
  }

  const response = await apiClient.request<BackendSearchResult>(
    `/points/search?${params.toString()}`,
    {
      method: "GET",
      credentials: "omit",
      signal,
    }
  );

  return {
    center: {
      latitude: response.center.latitude,
      longitude: response.center.longitude,
      label: response.center.label,
      isDefaultRegion: response.center.is_default_region,
    },
    radiusKm: response.radius_km,
    total: response.total,
    page: response.page,
    pageSize: response.page_size,
    items: response.items.map(mapBackendPointToPublic),
  };
}

export async function searchCollectionPoints(
  filters: PointSearchFilters,
  userCoords: GeoCoordinates | null,
  signal?: AbortSignal
): Promise<PublicCollectionPoint[]> {
  const page = await searchCollectionPointsPage(filters, userCoords, signal);
  return page.items;
}

export async function submitPublicPointSuggestion(
  input: PublicPointSuggestionInput,
  signal?: AbortSignal
): Promise<PublicSuggestionReceipt> {
  await ensureCsrfToken(signal);
  return apiClient.request<PublicSuggestionReceipt>("/points/suggestions", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      name: input.name.trim(),
      address: input.address.trim(),
      neighborhood: input.neighborhood.trim(),
      city: input.city.trim(),
      state: input.state.trim(),
      location_reference: input.locationReference?.trim() || null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      notes: input.notes?.trim() || null,
    },
    signal,
  });
}

export async function fetchAdminSuggestions(
  statusFilter?: SuggestionStatus,
  signal?: AbortSignal
): Promise<AdminPointSuggestion[]> {
  const qs = statusFilter ? `?status_filter=${encodeURIComponent(statusFilter)}` : "";
  return apiClient.request<AdminPointSuggestion[]>(`/admin/suggestions${qs}`, {
    method: "GET",
    credentials: "include",
    signal,
  });
}

export async function approveAdminSuggestion(
  suggestionId: string,
  action: SuggestionApprovalAction,
  options?: { existingPointId?: string; reviewNote?: string },
  signal?: AbortSignal
): Promise<AdminPointSuggestion> {
  await ensureCsrfToken(signal);
  return apiClient.request<AdminPointSuggestion>(
    `/admin/suggestions/${suggestionId}/approve`,
    {
      method: "POST",
      credentials: "include",
      includeCsrf: true,
      body: {
        action,
        existing_point_id: options?.existingPointId || null,
        review_note: options?.reviewNote?.trim() || null,
      },
      signal,
    }
  );
}

export async function rejectAdminSuggestion(
  suggestionId: string,
  reviewNote: string,
  signal?: AbortSignal
): Promise<AdminPointSuggestion> {
  await ensureCsrfToken(signal);
  return apiClient.request<AdminPointSuggestion>(
    `/admin/suggestions/${suggestionId}/reject`,
    {
      method: "POST",
      credentials: "include",
      includeCsrf: true,
      body: {
        review_note: reviewNote.trim(),
      },
      signal,
    }
  );
}
