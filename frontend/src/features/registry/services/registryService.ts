import { ApiError, apiClient, ensureCsrfToken } from "../../../api/client";
import { isDemoModeEnabled } from "../../../shared/config/dataMode";
import {
  type AdminDisposalLimitsUpdateInput,
  type CitizenDisposalHistoryItem,
  type CitizenHistoryResponse,
  type CitizenPointsSummary,
  type ClaimDisposalResult,
  type ConferenceMode,
  type DisposalItemInput,
  type DisposalItemView,
  type DisposalLimitPolicy,
  type DisposalLimitsPolicyView,
  type DisposalReceiptResponse,
  type DisposalSourceOrigin,
  type DisposalStatus,
  type DisposalSubmitInput,
  type DisposalValidationEntry,
  type ItemValidationStatus,
  type ManagerDisposalView,
  type ManagerInPersonDisposalInput,
  type ManagerValidateDisposalInput,
  type ManagerValidationResult,
  type MaterialScoringRule,
  type MaterialUnit,
  type PointsLedgerEntryType,
  type ProtocolLookupResult,
  type PublicImpactSummary,
  type ScoringProgramPolicy,
  type UnitTotalsAggregate,
  type ValidationDecision,
} from "../../../shared/types/domain";

function createIdempotencyKey(): string {
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface BackendDisposalItem {
  id: string;
  disposal_record_id: string;
  line_order: number;
  material_id: string;
  material_name: string;
  material_slug: string;
  material_default_unit: MaterialUnit;
  declared_item_count: number | null;
  declared_measurement_value: number | string | null;
  declared_measurement_unit: MaterialUnit | null;
  received_item_count: number | null;
  received_measurement_value: number | string | null;
  received_measurement_unit: MaterialUnit | null;
  item_status: ItemValidationStatus;
  validation_note?: string | null;
}

interface BackendUnitTotalsAggregate {
  declared_items_total: number;
  verified_items_total: number;
  declared_kg_total: number | string;
  verified_kg_total: number | string;
  declared_liter_total: number | string;
  verified_liter_total: number | string;
}

interface BackendLimitPolicy {
  max_protocols_per_citizen_per_day: number;
  max_material_lines_per_protocol: number;
  max_unit_count_per_material: number;
  max_kg_per_material: number | string;
  max_liter_per_material: number | string;
  reference_timezone: string;
  anonymous_session_max_per_day: number;
  policy_notes: string;
  updated_at: string;
}

interface BackendLimitsPolicyView {
  policy: BackendLimitPolicy;
  citizen_quota?: {
    reference_local_date: string;
    reference_timezone: string;
    max_protocols_per_day: number;
    protocols_created_today: number;
    remaining_protocols_today: number;
    scoring_slot_available_today: boolean;
  } | null;
}

interface BackendDisposalCreateResponse {
  id: string;
  receipt_protocol: string | null;
  receipt_prefix: string;
  claim_token?: string | null;
  claim_token_expires_at?: string | null;
  claim_eligible?: boolean;
  status: DisposalStatus;
  source_origin?: DisposalSourceOrigin;
  point_id: string;
  point_name: string;
  material_id: string;
  material_name: string;
  quantity: number | string;
  unit: MaterialUnit;
  items?: BackendDisposalItem[];
  reference_local_date?: string | null;
  reference_timezone?: string;
  is_exceptional_over_limit?: boolean;
  considered_reuse: boolean;
  linked_to_account: boolean;
  idempotent_replay: boolean;
  message: string;
  created_at: string;
}

interface BackendProtocolLookupResponse {
  point_name: string;
  material_name: string;
  quantity: number | string;
  unit: MaterialUnit;
  status: DisposalStatus;
  source_origin?: DisposalSourceOrigin;
  considered_reuse: boolean;
  created_at: string;
  validated_at?: string | null;
  cancelled_at: string | null;
  expires_at?: string | null;
  received_quantity?: number | string | null;
  items?: BackendDisposalItem[];
  reference_local_date?: string | null;
  reference_timezone?: string;
}

interface BackendValidationEntry {
  id: string;
  disposal_record_id: string;
  point_id: string;
  validator_user_id: string;
  decision: ValidationDecision;
  conference_mode: ConferenceMode;
  declared_quantity: number | string;
  received_quantity: number | string;
  unit: MaterialUnit;
  administrative_note: string | null;
  reason: string | null;
  source_origin_snapshot: DisposalSourceOrigin;
  validated_at: string;
}

interface BackendMaterialImpact {
  material_id: string;
  slug: string;
  name: string;
  unit: MaterialUnit;
  reported_count: number;
  verified_count?: number;
  declared_quantity: number | string;
  verified_quantity?: number | string;
  declared_item_count?: number;
  verified_item_count?: number;
  declared_kg?: number | string;
  verified_kg?: number | string;
  declared_liter?: number | string;
  verified_liter?: number | string;
}

interface BackendPublicImpactSummary {
  total_active_records: number;
  reported_unverified_count: number;
  pending_validation_count?: number;
  verified_receipt_count: number;
  rejected_count?: number;
  cancelled_count: number;
  expired_count?: number;
  reuse_considered_count: number;
  active_verified_points_count: number;
  points_with_reports_count: number;
  period_start: string | null;
  period_end: string | null;
  generated_at: string;
  by_material: BackendMaterialImpact[];
  totals_by_unit?: BackendUnitTotalsAggregate;
  methodology_note: string;
}

interface BackendCitizenDisposalItem {
  disposal_id: string;
  point_id: string;
  point_name: string;
  point_city: string;
  point_state: string;
  material_id: string;
  material_name: string;
  material_slug: string;
  quantity: number | string;
  unit: MaterialUnit;
  considered_reuse: boolean;
  acknowledged_data_safety_guidance: boolean;
  notes: string | null;
  receipt_prefix: string;
  status: DisposalStatus;
  source_origin?: DisposalSourceOrigin;
  link_origin: "AUTHENTICATED_SUBMIT" | "PROTOCOL_CLAIM";
  linked_at: string;
  validated_at?: string | null;
  cancelled_at: string | null;
  created_at: string;
  latest_validation?: BackendValidationEntry | null;
  points_awarded?: number | string;
  items?: BackendDisposalItem[];
  reference_local_date?: string | null;
  reference_timezone?: string;
  points_eligible?: boolean;
}

interface BackendCitizenHistoryResponse {
  items: BackendCitizenDisposalItem[];
  total: number;
  indicators: {
    total_records: number;
    reported_unverified_count: number;
    pending_validation_count?: number;
    verified_receipt_count: number;
    rejected_count?: number;
    cancelled_count: number;
    distinct_points_count: number;
    points_balance?: number | string;
    by_material: BackendMaterialImpact[];
    totals_by_unit?: BackendUnitTotalsAggregate;
  };
}

interface BackendClaimResponse {
  disposal: BackendCitizenDisposalItem;
  points_awarded: number | string;
  credit_status: string;
  message: string;
}

interface BackendManagerDisposalView {
  disposal_id: string;
  point_id: string;
  point_name: string;
  material_id: string;
  material_name: string;
  material_slug: string;
  quantity: number | string;
  unit: MaterialUnit;
  status: DisposalStatus;
  source_origin: DisposalSourceOrigin;
  considered_reuse: boolean;
  notes: string | null;
  receipt_prefix: string;
  is_linked_to_citizen: boolean;
  citizen_display_name: string | null;
  created_at: string;
  expires_at: string | null;
  validated_at: string | null;
  validations: BackendValidationEntry[];
  items?: BackendDisposalItem[];
  reference_local_date?: string | null;
  reference_timezone?: string;
  is_exceptional_over_limit?: boolean;
  exceptional_limit_reason?: string | null;
  points_eligible?: boolean;
}

interface BackendManagerValidationResponse {
  disposal: BackendManagerDisposalView;
  validation: BackendValidationEntry;
  points_credited: number | string;
  credit_status: string;
}

interface BackendScoringRule {
  material_id: string;
  material_slug: string;
  material_name: string;
  unit: MaterialUnit;
  points_per_unit: number | string;
  is_enabled: boolean;
  rule_description: string | null;
  updated_at: string;
}

interface BackendScoringPolicy {
  program_name: string;
  is_active: boolean;
  policy_notes: string;
  updated_at: string;
  rules: BackendScoringRule[];
}

interface BackendCitizenPointsSummary {
  program_name: string;
  program_active: boolean;
  policy_notes: string;
  current_balance: number | string;
  total_credited: number | string;
  total_reversed: number | string;
  entries: Array<{
    id: string;
    disposal_record_id: string;
    receipt_prefix: string;
    point_name: string;
    material_name: string;
    entry_type: PointsLedgerEntryType;
    points_delta: number | string;
    reason: string;
    created_at: string;
  }>;
}

function mapValidationEntry(raw: BackendValidationEntry): DisposalValidationEntry {
  return {
    id: raw.id,
    disposalRecordId: raw.disposal_record_id,
    pointId: raw.point_id,
    validatorUserId: raw.validator_user_id,
    decision: raw.decision,
    conferenceMode: raw.conference_mode,
    declaredQuantity: Number(raw.declared_quantity),
    receivedQuantity: Number(raw.received_quantity),
    unit: raw.unit,
    administrativeNote: raw.administrative_note,
    reason: raw.reason,
    sourceOriginSnapshot: raw.source_origin_snapshot,
    validatedAt: raw.validated_at,
  };
}

function mapDisposalItem(raw: BackendDisposalItem): DisposalItemView {
  return {
    id: raw.id,
    disposalRecordId: raw.disposal_record_id,
    lineOrder: raw.line_order,
    materialId: raw.material_id,
    materialName: raw.material_name,
    materialSlug: raw.material_slug,
    materialDefaultUnit: raw.material_default_unit,
    declaredItemCount: raw.declared_item_count ?? null,
    declaredMeasurementValue:
      raw.declared_measurement_value !== null && raw.declared_measurement_value !== undefined
        ? Number(raw.declared_measurement_value)
        : null,
    declaredMeasurementUnit: raw.declared_measurement_unit ?? null,
    receivedItemCount: raw.received_item_count ?? null,
    receivedMeasurementValue:
      raw.received_measurement_value !== null && raw.received_measurement_value !== undefined
        ? Number(raw.received_measurement_value)
        : null,
    receivedMeasurementUnit: raw.received_measurement_unit ?? null,
    itemStatus: raw.item_status,
    validationNote: raw.validation_note ?? null,
  };
}

function mapUnitTotals(raw?: BackendUnitTotalsAggregate): UnitTotalsAggregate {
  return {
    declaredItemsTotal: raw?.declared_items_total ?? 0,
    verifiedItemsTotal: raw?.verified_items_total ?? 0,
    declaredKgTotal: Number(raw?.declared_kg_total ?? 0),
    verifiedKgTotal: Number(raw?.verified_kg_total ?? 0),
    declaredLiterTotal: Number(raw?.declared_liter_total ?? 0),
    verifiedLiterTotal: Number(raw?.verified_liter_total ?? 0),
  };
}

function mapLimitPolicy(raw: BackendLimitPolicy): DisposalLimitPolicy {
  return {
    maxProtocolsPerCitizenPerDay: raw.max_protocols_per_citizen_per_day,
    maxMaterialLinesPerProtocol: raw.max_material_lines_per_protocol,
    maxUnitCountPerMaterial: raw.max_unit_count_per_material,
    maxKgPerMaterial: Number(raw.max_kg_per_material),
    maxLiterPerMaterial: Number(raw.max_liter_per_material),
    referenceTimezone: raw.reference_timezone,
    anonymousSessionMaxPerDay: raw.anonymous_session_max_per_day,
    policyNotes: raw.policy_notes,
    updatedAt: raw.updated_at,
  };
}

function serializeSubmissionItems(input: {
  items?: DisposalItemInput[];
  materialId?: string;
  quantity?: number;
  unit?: MaterialUnit;
}) {
  if (input.items && input.items.length > 0) {
    const primary = input.items[0];
    const primaryQty = primary.declaredMeasurementValue ?? primary.declaredItemCount ?? 1;
    const primaryUnit: MaterialUnit =
      primary.declaredMeasurementValue !== null &&
      primary.declaredMeasurementValue !== undefined &&
      primary.declaredMeasurementUnit
        ? primary.declaredMeasurementUnit
        : "UNIT";
    return {
      material_id: primary.materialId,
      quantity: primaryQty,
      unit: primaryUnit,
      items: input.items.map((item) => ({
        material_id: item.materialId,
        declared_item_count: item.declaredItemCount ?? null,
        declared_measurement_value: item.declaredMeasurementValue ?? null,
        declared_measurement_unit:
          item.declaredMeasurementValue !== null && item.declaredMeasurementValue !== undefined
            ? (item.declaredMeasurementUnit ?? null)
            : null,
      })),
    };
  }
  return {
    material_id: input.materialId ?? "",
    quantity: input.quantity ?? 1,
    unit: input.unit ?? ("UNIT" as MaterialUnit),
    items: [],
  };
}

function mapMaterialImpact(raw: BackendMaterialImpact) {
  return {
    materialId: raw.material_id,
    slug: raw.slug,
    name: raw.name,
    unit: raw.unit,
    reportedCount: raw.reported_count,
    verifiedCount: raw.verified_count ?? 0,
    declaredQuantity: Number(raw.declared_quantity),
    verifiedQuantity: Number(raw.verified_quantity ?? 0),
    declaredItemCount: raw.declared_item_count ?? (raw.unit === "UNIT" ? Number(raw.declared_quantity) : 0),
    verifiedItemCount: raw.verified_item_count ?? (raw.unit === "UNIT" ? Number(raw.verified_quantity ?? 0) : 0),
    declaredKg:
      raw.declared_kg !== undefined
        ? Number(raw.declared_kg)
        : raw.unit === "KG"
          ? Number(raw.declared_quantity)
          : 0,
    verifiedKg:
      raw.verified_kg !== undefined
        ? Number(raw.verified_kg)
        : raw.unit === "KG"
          ? Number(raw.verified_quantity ?? 0)
          : 0,
    declaredLiter:
      raw.declared_liter !== undefined
        ? Number(raw.declared_liter)
        : raw.unit === "LITER"
          ? Number(raw.declared_quantity)
          : 0,
    verifiedLiter:
      raw.verified_liter !== undefined
        ? Number(raw.verified_liter)
        : raw.unit === "LITER"
          ? Number(raw.verified_quantity ?? 0)
          : 0,
  };
}

function mapDisposalCreate(raw: BackendDisposalCreateResponse): DisposalReceiptResponse {
  return {
    id: raw.id,
    receiptProtocol: raw.receipt_protocol,
    receiptCode: raw.receipt_protocol ?? raw.receipt_prefix,
    receiptPrefix: raw.receipt_prefix,
    claimToken: raw.claim_token ?? null,
    claimTokenExpiresAt: raw.claim_token_expires_at ?? null,
    claimEligible: Boolean(raw.claim_eligible),
    status: raw.status,
    sourceOrigin: raw.source_origin,
    pointId: raw.point_id,
    pointName: raw.point_name,
    materialId: raw.material_id,
    materialName: raw.material_name,
    quantity: Number(raw.quantity),
    unit: raw.unit,
    items: (raw.items ?? []).map(mapDisposalItem),
    referenceLocalDate: raw.reference_local_date ?? null,
    referenceTimezone: raw.reference_timezone,
    isExceptionalOverLimit: Boolean(raw.is_exceptional_over_limit),
    consideredReuse: raw.considered_reuse,
    linkedToAccount: raw.linked_to_account,
    idempotentReplay: raw.idempotent_replay,
    message: raw.message,
    createdAt: raw.created_at,
  };
}

function mapCitizenHistoryItem(raw: BackendCitizenDisposalItem): CitizenDisposalHistoryItem {
  return {
    disposalId: raw.disposal_id,
    pointId: raw.point_id,
    pointName: raw.point_name,
    pointCity: raw.point_city,
    pointState: raw.point_state,
    materialId: raw.material_id,
    materialName: raw.material_name,
    materialSlug: raw.material_slug,
    quantity: Number(raw.quantity),
    unit: raw.unit,
    consideredReuse: raw.considered_reuse,
    acknowledgedDataSafetyGuidance: raw.acknowledged_data_safety_guidance,
    notes: raw.notes,
    receiptPrefix: raw.receipt_prefix,
    status: raw.status,
    sourceOrigin: raw.source_origin,
    linkOrigin: raw.link_origin,
    linkedAt: raw.linked_at,
    validatedAt: raw.validated_at ?? null,
    cancelledAt: raw.cancelled_at,
    createdAt: raw.created_at,
    latestValidation: raw.latest_validation ? mapValidationEntry(raw.latest_validation) : null,
    pointsAwarded: Number(raw.points_awarded ?? 0),
    items: (raw.items ?? []).map(mapDisposalItem),
    referenceLocalDate: raw.reference_local_date ?? null,
    referenceTimezone: raw.reference_timezone,
    pointsEligible: raw.points_eligible ?? true,
  };
}

function mapManagerView(raw: BackendManagerDisposalView): ManagerDisposalView {
  return {
    disposalId: raw.disposal_id,
    pointId: raw.point_id,
    pointName: raw.point_name,
    materialId: raw.material_id,
    materialName: raw.material_name,
    materialSlug: raw.material_slug,
    quantity: Number(raw.quantity),
    unit: raw.unit,
    status: raw.status,
    sourceOrigin: raw.source_origin,
    consideredReuse: raw.considered_reuse,
    notes: raw.notes,
    receiptPrefix: raw.receipt_prefix,
    isLinkedToCitizen: raw.is_linked_to_citizen,
    citizenDisplayName: raw.citizen_display_name,
    createdAt: raw.created_at,
    expiresAt: raw.expires_at,
    validatedAt: raw.validated_at,
    validations: (raw.validations ?? []).map(mapValidationEntry),
    items: (raw.items ?? []).map(mapDisposalItem),
    referenceLocalDate: raw.reference_local_date ?? null,
    reference_timezone: raw.reference_timezone,
    isExceptionalOverLimit: Boolean(raw.is_exceptional_over_limit),
    exceptionalLimitReason: raw.exceptional_limit_reason ?? null,
    pointsEligible: raw.points_eligible ?? true,
  } as ManagerDisposalView;
}

function mapScoringRule(raw: BackendScoringRule): MaterialScoringRule {
  return {
    materialId: raw.material_id,
    materialSlug: raw.material_slug,
    materialName: raw.material_name,
    unit: raw.unit,
    pointsPerUnit: Number(raw.points_per_unit),
    isEnabled: raw.is_enabled,
    ruleDescription: raw.rule_description,
    updatedAt: raw.updated_at,
  };
}

export async function submitDisposal(
  input: DisposalSubmitInput,
  signal?: AbortSignal
): Promise<DisposalReceiptResponse> {
  if (isDemoModeEnabled()) {
    throw new ApiError(
      503,
      "DEMO_MODE_READONLY",
      "Modo demonstração ativo: o registro real de descartes e a emissão de protocolo exigem conexão com o servidor."
    );
  }

  await ensureCsrfToken(signal);
  const itemsPayload = serializeSubmissionItems(input);
  const raw = await apiClient.request<BackendDisposalCreateResponse>("/disposals", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    headers: {
      "Idempotency-Key": createIdempotencyKey(),
    },
    body: {
      point_id: input.pointId,
      ...itemsPayload,
      considered_reuse: input.consideredReuse,
      acknowledged_data_safety_guidance: input.acknowledgedDataSafetyGuidance,
      notes: input.notes?.trim() || null,
      link_to_account: Boolean(input.linkToAccount),
    },
    signal,
  });

  return mapDisposalCreate(raw);
}

export const submitAnonymousDisposal = submitDisposal;

export async function lookupDisposalProtocol(
  receiptProtocol: string,
  signal?: AbortSignal
): Promise<ProtocolLookupResult> {
  if (isDemoModeEnabled()) {
    throw new ApiError(
      503,
      "DEMO_MODE_READONLY",
      "Modo demonstração ativo: consulta de protocolos disponível apenas com backend ativo."
    );
  }

  const raw = await apiClient.request<BackendProtocolLookupResponse>("/disposals/lookup", {
    method: "POST",
    credentials: "omit",
    body: {
      receipt_protocol: receiptProtocol.trim(),
    },
    signal,
  });

  return {
    pointName: raw.point_name,
    materialName: raw.material_name,
    quantity: Number(raw.quantity),
    unit: raw.unit,
    status: raw.status,
    sourceOrigin: raw.source_origin,
    consideredReuse: raw.considered_reuse,
    createdAt: raw.created_at,
    validatedAt: raw.validated_at ?? null,
    cancelledAt: raw.cancelled_at,
    expiresAt: raw.expires_at ?? null,
    receivedQuantity:
      raw.received_quantity !== undefined && raw.received_quantity !== null
        ? Number(raw.received_quantity)
        : null,
    items: (raw.items ?? []).map(mapDisposalItem),
    referenceLocalDate: raw.reference_local_date ?? null,
    referenceTimezone: raw.reference_timezone,
  };
}

export async function claimAnonymousDisposal(
  receiptProtocol: string,
  claimToken: string,
  signal?: AbortSignal
): Promise<ClaimDisposalResult> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendClaimResponse>("/disposals/claim", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      receipt_protocol: receiptProtocol.trim(),
      claim_token: claimToken.trim(),
    },
    signal,
  });
  return {
    disposal: mapCitizenHistoryItem(raw.disposal),
    pointsAwarded: Number(raw.points_awarded),
    creditStatus: raw.credit_status,
    message: raw.message,
  };
}

export async function fetchPublicImpactSummary(
  signal?: AbortSignal
): Promise<PublicImpactSummary> {
  const raw = await apiClient.request<BackendPublicImpactSummary>("/disposals/impact", {
    method: "GET",
    credentials: "omit",
    signal,
  });

  return {
    totalActiveRecords: raw.total_active_records,
    reportedUnverifiedCount: raw.reported_unverified_count,
    pendingValidationCount: raw.pending_validation_count ?? 0,
    verifiedReceiptCount: raw.verified_receipt_count,
    rejectedCount: raw.rejected_count ?? 0,
    cancelledCount: raw.cancelled_count,
    expiredCount: raw.expired_count ?? 0,
    reuseConsideredCount: raw.reuse_considered_count,
    activeVerifiedPointsCount: raw.active_verified_points_count,
    pointsWithReportsCount: raw.points_with_reports_count,
    periodStart: raw.period_start,
    periodEnd: raw.period_end,
    generatedAt: raw.generated_at,
    byMaterial: raw.by_material.map(mapMaterialImpact),
    totalsByUnit: mapUnitTotals(raw.totals_by_unit),
    methodologyNote: raw.methodology_note,
  };
}

export async function fetchCitizenHistory(
  options?: { statusFilter?: DisposalStatus | "ALL"; limit?: number; offset?: number },
  signal?: AbortSignal
): Promise<CitizenHistoryResponse> {
  const params = new URLSearchParams();
  if (options?.statusFilter && options.statusFilter !== "ALL") {
    params.set("status_filter", options.statusFilter);
  }
  if (options?.limit !== undefined) {
    params.set("limit", String(options.limit));
  }
  if (options?.offset !== undefined) {
    params.set("offset", String(options.offset));
  }
  const qs = params.toString() ? `?${params.toString()}` : "";

  const raw = await apiClient.request<BackendCitizenHistoryResponse>(`/disposals/history${qs}`, {
    method: "GET",
    credentials: "include",
    signal,
  });

  return {
    items: raw.items.map(mapCitizenHistoryItem),
    total: raw.total,
    indicators: {
      totalRecords: raw.indicators.total_records,
      reportedUnverifiedCount: raw.indicators.reported_unverified_count,
      pendingValidationCount: raw.indicators.pending_validation_count ?? 0,
      verifiedReceiptCount: raw.indicators.verified_receipt_count,
      rejectedCount: raw.indicators.rejected_count ?? 0,
      cancelledCount: raw.indicators.cancelled_count,
      distinctPointsCount: raw.indicators.distinct_points_count,
      pointsBalance: Number(raw.indicators.points_balance ?? 0),
      byMaterial: raw.indicators.by_material.map(mapMaterialImpact),
      totalsByUnit: mapUnitTotals(raw.indicators.totals_by_unit),
    },
  };
}

export async function fetchCitizenDisposalDetail(
  disposalId: string,
  signal?: AbortSignal
): Promise<CitizenDisposalHistoryItem> {
  const raw = await apiClient.request<BackendCitizenDisposalItem>(
    `/disposals/history/${disposalId}`,
    {
      method: "GET",
      credentials: "include",
      signal,
    }
  );
  return mapCitizenHistoryItem(raw);
}

export async function markCitizenDisposalPending(
  disposalId: string,
  signal?: AbortSignal
): Promise<CitizenDisposalHistoryItem> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendCitizenDisposalItem>(
    `/disposals/history/${disposalId}/ready`,
    {
      method: "POST",
      credentials: "include",
      includeCsrf: true,
      signal,
    }
  );
  return mapCitizenHistoryItem(raw);
}

export async function cancelCitizenDisposal(
  disposalId: string,
  signal?: AbortSignal
): Promise<CitizenDisposalHistoryItem> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendCitizenDisposalItem>(
    `/disposals/history/${disposalId}/cancel`,
    {
      method: "POST",
      credentials: "include",
      includeCsrf: true,
      signal,
    }
  );
  return mapCitizenHistoryItem(raw);
}

export async function unlinkCitizenDisposal(
  disposalId: string,
  signal?: AbortSignal
): Promise<void> {
  await ensureCsrfToken(signal);
  await apiClient.request<void>(`/disposals/history/${disposalId}`, {
    method: "DELETE",
    credentials: "include",
    includeCsrf: true,
    signal,
  });
}

export async function fetchCitizenPointsSummary(
  signal?: AbortSignal
): Promise<CitizenPointsSummary> {
  const raw = await apiClient.request<BackendCitizenPointsSummary>("/disposals/points", {
    method: "GET",
    credentials: "include",
    signal,
  });
  return {
    programName: raw.program_name,
    programActive: raw.program_active,
    policyNotes: raw.policy_notes,
    currentBalance: Number(raw.current_balance),
    totalCredited: Number(raw.total_credited),
    totalReversed: Number(raw.total_reversed),
    entries: raw.entries.map((e) => ({
      id: e.id,
      disposalRecordId: e.disposal_record_id,
      receiptPrefix: e.receipt_prefix,
      pointName: e.point_name,
      materialName: e.material_name,
      entryType: e.entry_type,
      pointsDelta: Number(e.points_delta),
      reason: e.reason,
      createdAt: e.created_at,
    })),
  };
}

export async function fetchScoringPolicy(
  signal?: AbortSignal
): Promise<ScoringProgramPolicy> {
  const raw = await apiClient.request<BackendScoringPolicy>("/disposals/points-policy", {
    method: "GET",
    credentials: "omit",
    signal,
  });
  return {
    programName: raw.program_name,
    isActive: raw.is_active,
    policyNotes: raw.policy_notes,
    updatedAt: raw.updated_at,
    rules: raw.rules.map(mapScoringRule),
  };
}

export async function fetchManagerPointDisposals(
  pointId: string,
  statusFilter?: DisposalStatus | "ALL",
  signal?: AbortSignal
): Promise<ManagerDisposalView[]> {
  const qs =
    statusFilter && statusFilter !== "ALL"
      ? `?status_filter=${encodeURIComponent(statusFilter)}`
      : "";
  const raw = await apiClient.request<BackendManagerDisposalView[]>(
    `/manager/points/${pointId}/disposals${qs}`,
    {
      method: "GET",
      credentials: "include",
      signal,
    }
  );
  return raw.map(mapManagerView);
}

export async function lookupManagerPointDisposal(
  pointId: string,
  receiptProtocol: string,
  signal?: AbortSignal
): Promise<ManagerDisposalView> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendManagerDisposalView>(
    `/manager/points/${pointId}/disposals/lookup`,
    {
      method: "POST",
      credentials: "include",
      includeCsrf: true,
      body: {
        receipt_protocol: receiptProtocol.trim(),
      },
      signal,
    }
  );
  return mapManagerView(raw);
}

export async function createManagerInPersonDisposal(
  pointId: string,
  input: ManagerInPersonDisposalInput,
  signal?: AbortSignal
): Promise<DisposalReceiptResponse> {
  await ensureCsrfToken(signal);
  const itemsPayload = serializeSubmissionItems(input);
  const raw = await apiClient.request<BackendDisposalCreateResponse>(
    `/manager/points/${pointId}/disposals`,
    {
      method: "POST",
      credentials: "include",
      includeCsrf: true,
      body: {
        ...itemsPayload,
        confirm_immediately: input.confirmImmediately,
        conference_mode: input.conferenceMode,
        notes: input.notes?.trim() || null,
        administrative_note: input.administrativeNote?.trim() || null,
        exceptional_over_limit: Boolean(input.exceptionalOverLimit),
        exceptional_limit_reason: input.exceptionalLimitReason?.trim() || null,
      },
      signal,
    }
  );
  return mapDisposalCreate(raw);
}

export async function validateManagerPointDisposal(
  pointId: string,
  disposalId: string,
  input: ManagerValidateDisposalInput,
  signal?: AbortSignal
): Promise<ManagerValidationResult> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendManagerValidationResponse>(
    `/manager/points/${pointId}/disposals/${disposalId}/validate`,
    {
      method: "POST",
      credentials: "include",
      includeCsrf: true,
      body: {
        approve: input.approve,
        conference_mode: input.conferenceMode,
        received_quantity: input.receivedQuantity ?? null,
        item_validations: (input.itemValidations ?? []).map((iv) => ({
          item_id: iv.itemId,
          confirmed: iv.confirmed,
          received_item_count: iv.receivedItemCount ?? null,
          received_measurement_value: iv.receivedMeasurementValue ?? null,
          received_measurement_unit:
            iv.receivedMeasurementValue !== null && iv.receivedMeasurementValue !== undefined
              ? (iv.receivedMeasurementUnit ?? null)
              : null,
          note: iv.note?.trim() || null,
        })),
        administrative_note: input.administrativeNote?.trim() || null,
        reason: input.reason?.trim() || null,
      },
      signal,
    }
  );
  return {
    disposal: mapManagerView(raw.disposal),
    validation: mapValidationEntry(raw.validation),
    pointsCredited: Number(raw.points_credited),
    creditStatus: raw.credit_status,
  };
}

export async function fetchDisposalLimitsPolicy(
  signal?: AbortSignal
): Promise<DisposalLimitsPolicyView> {
  const raw = await apiClient.request<BackendLimitsPolicyView>("/disposals/limits-policy", {
    method: "GET",
    credentials: "include",
    signal,
  });
  return {
    policy: mapLimitPolicy(raw.policy),
    citizenQuota: raw.citizen_quota
      ? {
          referenceLocalDate: raw.citizen_quota.reference_local_date,
          referenceTimezone: raw.citizen_quota.reference_timezone,
          maxProtocolsPerDay: raw.citizen_quota.max_protocols_per_day,
          protocolsCreatedToday: raw.citizen_quota.protocols_created_today,
          remainingProtocolsToday: raw.citizen_quota.remaining_protocols_today,
          scoringSlotAvailableToday: raw.citizen_quota.scoring_slot_available_today,
        }
      : null,
  };
}

export async function updateAdminDisposalLimitsPolicy(
  input: AdminDisposalLimitsUpdateInput,
  signal?: AbortSignal
): Promise<DisposalLimitPolicy> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendLimitPolicy>("/admin/disposals/limits-policy", {
    method: "PATCH",
    credentials: "include",
    includeCsrf: true,
    body: {
      max_protocols_per_citizen_per_day: input.maxProtocolsPerCitizenPerDay,
      max_material_lines_per_protocol: input.maxMaterialLinesPerProtocol,
      max_unit_count_per_material: input.maxUnitCountPerMaterial,
      max_kg_per_material: input.maxKgPerMaterial,
      max_liter_per_material: input.maxLiterPerMaterial,
      reference_timezone: input.referenceTimezone.trim(),
      anonymous_session_max_per_day: input.anonymousSessionMaxPerDay,
      policy_notes: input.policyNotes.trim(),
    },
    signal,
  });
  return mapLimitPolicy(raw);
}

export async function updateAdminScoringConfig(
  input: { programName: string; isActive: boolean; policyNotes: string },
  signal?: AbortSignal
): Promise<ScoringProgramPolicy> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendScoringPolicy>("/admin/disposals/points-policy", {
    method: "PATCH",
    credentials: "include",
    includeCsrf: true,
    body: {
      program_name: input.programName.trim(),
      is_active: input.isActive,
      policy_notes: input.policyNotes.trim(),
    },
    signal,
  });
  return {
    programName: raw.program_name,
    isActive: raw.is_active,
    policyNotes: raw.policy_notes,
    updatedAt: raw.updated_at,
    rules: raw.rules.map(mapScoringRule),
  };
}

export async function upsertAdminScoringRule(
  materialId: string,
  input: { pointsPerUnit: number; isEnabled: boolean; ruleDescription?: string | null },
  signal?: AbortSignal
): Promise<MaterialScoringRule> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendScoringRule>(
    `/admin/disposals/points-policy/rules/${materialId}`,
    {
      method: "PUT",
      credentials: "include",
      includeCsrf: true,
      body: {
        points_per_unit: input.pointsPerUnit,
        is_enabled: input.isEnabled,
        rule_description: input.ruleDescription?.trim() || null,
      },
      signal,
    }
  );
  return mapScoringRule(raw);
}
