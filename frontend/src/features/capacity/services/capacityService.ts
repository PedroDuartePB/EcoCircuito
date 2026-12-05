import { apiClient, ensureCsrfToken } from "../../../api/client";
import { requestMaterialsCatalog } from "../../../shared/catalog/materialsCatalogStore";
import {
  type AdminPointOverview,
  type AdminPointRequest,
  type AdminUpdateMaxCapacityInput,
  type AdminUpdatePointInfoInput,
  type AdminUpdatePointLocationInput,
  type AssignedManagerSummary,
  type CapacityLimitRequestInput,
  type CapacityUpdateInput,
  type ManagerDirectoryPoint,
  type ManagerMaterialCapacity,
  type ManagerPointCapacityDetails,
  type ManagerPointRequest,
  type ManagerPointSummary,
  type MaterialCatalogItem,
  type PointRequestStatus,
  type PublicationStatus,
  type ReceivingCostStatus,
  type WeeklyOpeningHours,
} from "../../../shared/types/domain";

export interface ManagerNewPointRequestInput extends AdminCreatePointInput {
  requestNotes?: string;
}

export interface AdminCreatePointInput {
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
  openingHours: string;
  receivingCost: ReceivingCostStatus;
  receivingCostDetails?: string;
}

export async function fetchMaterialsCatalog(
  signal?: AbortSignal
): Promise<MaterialCatalogItem[]> {
  return requestMaterialsCatalog(signal);
}

export async function fetchManagerPoints(
  signal?: AbortSignal
): Promise<ManagerPointSummary[]> {
  return apiClient.request<ManagerPointSummary[]>("/manager/points", {
    method: "GET",
    credentials: "include",
    signal,
  });
}

export async function fetchManagerPointCapacity(
  pointId: string,
  signal?: AbortSignal
): Promise<ManagerPointCapacityDetails> {
  return apiClient.request<ManagerPointCapacityDetails>(`/manager/points/${pointId}/capacity`, {
    method: "GET",
    credentials: "include",
    signal,
  });
}

export async function updatePointCapacity(
  input: CapacityUpdateInput,
  signal?: AbortSignal
): Promise<ManagerMaterialCapacity> {
  await ensureCsrfToken(signal);
  return apiClient.request<ManagerMaterialCapacity>(`/points/${input.pointId}/capacity`, {
    method: "PATCH",
    credentials: "include",
    includeCsrf: true,
    body: {
      material_id: input.materialId,
      unit: input.unit,
      max_capacity: input.maxCapacity,
      current_volume: input.currentVolume,
      expected_version: input.expectedVersion,
    },
    signal,
  });
}

export async function updateAdminMaxCapacity(
  input: AdminUpdateMaxCapacityInput,
  signal?: AbortSignal
): Promise<ManagerMaterialCapacity> {
  await ensureCsrfToken(signal);
  return apiClient.request<ManagerMaterialCapacity>(
    `/admin/points/${input.pointId}/capacity-limit`,
    {
      method: "PATCH",
      credentials: "include",
      includeCsrf: true,
      body: {
        material_id: input.materialId,
        new_max_capacity: input.newMaxCapacity,
        expected_version: input.expectedVersion,
        reason: input.reason.trim(),
      },
      signal,
    }
  );
}

export async function fetchAdminPoints(signal?: AbortSignal): Promise<AdminPointOverview[]> {
  return apiClient.request<AdminPointOverview[]>("/admin/points", {
    method: "GET",
    credentials: "include",
    signal,
  });
}

export async function fetchAssignableManagers(
  signal?: AbortSignal
): Promise<AssignedManagerSummary[]> {
  return apiClient.request<AssignedManagerSummary[]>("/admin/managers", {
    method: "GET",
    credentials: "include",
    signal,
  });
}

export async function createAdminPoint(
  input: AdminCreatePointInput,
  signal?: AbortSignal
): Promise<AdminPointOverview> {
  await ensureCsrfToken(signal);
  return apiClient.request<AdminPointOverview>("/admin/points", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      name: input.name.trim(),
      address: input.address.trim(),
      neighborhood: input.neighborhood.trim(),
      city: input.city.trim(),
      state: input.state.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      opening_hours: input.openingHours.trim(),
      receiving_cost: input.receivingCost,
      receiving_cost_details: input.receivingCostDetails?.trim() || null,
    },
    signal,
  });
}

export async function updateAdminPointVerification(
  pointId: string,
  publicationStatus: PublicationStatus,
  signal?: AbortSignal
): Promise<AdminPointOverview> {
  await ensureCsrfToken(signal);
  return apiClient.request<AdminPointOverview>(`/admin/points/${pointId}/verification`, {
    method: "PATCH",
    credentials: "include",
    includeCsrf: true,
    body: {
      publication_status: publicationStatus,
    },
    signal,
  });
}

export async function updateAdminPointLocation(
  input: AdminUpdatePointLocationInput,
  signal?: AbortSignal
): Promise<AdminPointOverview> {
  await ensureCsrfToken(signal);
  return apiClient.request<AdminPointOverview>(`/admin/points/${input.pointId}/location`, {
    method: "PATCH",
    credentials: "include",
    includeCsrf: true,
    body: {
      latitude: input.latitude,
      longitude: input.longitude,
      confirm_location: input.confirmLocation,
    },
    signal,
  });
}

export async function updateAdminPointOpeningHours(
  pointId: string,
  weeklyHours: WeeklyOpeningHours,
  expectedUpdatedAt?: string | null,
  signal?: AbortSignal
): Promise<AdminPointOverview> {
  await ensureCsrfToken(signal);
  return apiClient.request<AdminPointOverview>(`/admin/points/${pointId}/opening-hours`, {
    method: "PATCH",
    credentials: "include",
    includeCsrf: true,
    body: {
      weekly_hours: weeklyHours,
      expected_updated_at: expectedUpdatedAt ?? null,
    },
    signal,
  });
}

export async function updateAdminPointInfo(
  input: AdminUpdatePointInfoInput,
  signal?: AbortSignal
): Promise<AdminPointOverview> {
  await ensureCsrfToken(signal);
  return apiClient.request<AdminPointOverview>(`/admin/points/${input.pointId}/info`, {
    method: "PATCH",
    credentials: "include",
    includeCsrf: true,
    body: {
      name: input.name.trim(),
      address: input.address.trim(),
      neighborhood: input.neighborhood.trim(),
      city: input.city.trim(),
      state: input.state.trim().toUpperCase(),
      receiving_cost: input.receivingCost,
      receiving_cost_details: input.receivingCostDetails?.trim() || null,
      confirm_location_consistency: input.confirmLocationConsistency,
      expected_updated_at: input.expectedUpdatedAt ?? null,
    },
    signal,
  });
}

export async function assignManagerToPoint(
  pointId: string,
  userId: string,
  signal?: AbortSignal
): Promise<AssignedManagerSummary> {
  await ensureCsrfToken(signal);
  return apiClient.request<AssignedManagerSummary>(`/admin/points/${pointId}/managers`, {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: { user_id: userId },
    signal,
  });
}

export async function removeManagerFromPoint(
  pointId: string,
  userId: string,
  signal?: AbortSignal
): Promise<void> {
  await ensureCsrfToken(signal);
  await apiClient.request<void>(`/admin/points/${pointId}/managers/${userId}`, {
    method: "DELETE",
    credentials: "include",
    includeCsrf: true,
    signal,
  });
}

export async function fetchManagerDirectoryPoints(
  query?: string,
  signal?: AbortSignal
): Promise<ManagerDirectoryPoint[]> {
  const qs = query && query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
  return apiClient.request<ManagerDirectoryPoint[]>(`/manager/points/directory${qs}`, {
    method: "GET",
    credentials: "include",
    signal,
  });
}

export async function fetchManagerRequests(
  signal?: AbortSignal
): Promise<ManagerPointRequest[]> {
  return apiClient.request<ManagerPointRequest[]>("/manager/requests", {
    method: "GET",
    credentials: "include",
    signal,
  });
}

export async function submitNewPointRequest(
  input: ManagerNewPointRequestInput,
  signal?: AbortSignal
): Promise<ManagerPointRequest> {
  await ensureCsrfToken(signal);
  return apiClient.request<ManagerPointRequest>("/manager/requests/new-point", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      name: input.name.trim(),
      address: input.address.trim(),
      neighborhood: input.neighborhood.trim(),
      city: input.city.trim(),
      state: input.state.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      opening_hours: input.openingHours.trim(),
      receiving_cost: input.receivingCost,
      receiving_cost_details: input.receivingCostDetails?.trim() || null,
      request_notes: input.requestNotes?.trim() || null,
    },
    signal,
  });
}

export async function submitLinkExistingRequest(
  pointId: string,
  requestNotes?: string,
  signal?: AbortSignal
): Promise<ManagerPointRequest> {
  await ensureCsrfToken(signal);
  return apiClient.request<ManagerPointRequest>("/manager/requests/link-existing", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      point_id: pointId,
      request_notes: requestNotes?.trim() || null,
    },
    signal,
  });
}

export async function submitCapacityLimitRequest(
  input: CapacityLimitRequestInput,
  signal?: AbortSignal
): Promise<ManagerPointRequest> {
  await ensureCsrfToken(signal);
  return apiClient.request<ManagerPointRequest>("/manager/requests/capacity-limit", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      point_id: input.pointId,
      material_id: input.materialId,
      proposed_max_capacity: input.proposedMaxCapacity,
      request_notes: input.requestNotes.trim(),
    },
    signal,
  });
}

export async function fetchAdminRequests(
  statusFilter?: PointRequestStatus,
  signal?: AbortSignal
): Promise<AdminPointRequest[]> {
  const qs = statusFilter ? `?status_filter=${encodeURIComponent(statusFilter)}` : "";
  return apiClient.request<AdminPointRequest[]>(`/admin/requests${qs}`, {
    method: "GET",
    credentials: "include",
    signal,
  });
}

export async function approveAdminRequest(
  requestId: string,
  reviewNote?: string,
  signal?: AbortSignal
): Promise<AdminPointRequest> {
  await ensureCsrfToken(signal);
  return apiClient.request<AdminPointRequest>(`/admin/requests/${requestId}/approve`, {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      review_note: reviewNote?.trim() || null,
    },
    signal,
  });
}

export async function rejectAdminRequest(
  requestId: string,
  reviewNote: string,
  signal?: AbortSignal
): Promise<AdminPointRequest> {
  await ensureCsrfToken(signal);
  return apiClient.request<AdminPointRequest>(`/admin/requests/${requestId}/reject`, {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      review_note: reviewNote.trim(),
    },
    signal,
  });
}
