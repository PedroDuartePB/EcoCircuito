/**
 * Contratos públicos e modelos de UI do EcoCircuito.
 * REGRA DE SEGURANÇA: DTOs públicos nunca incluem capacityPercentage,
 * current_volume, max_capacity ou manager_id.
 */

export type PublicCapacityStatus = "AVAILABLE" | "NEAR_LIMIT" | "FULL" | "NOT_INFORMED";

export type ReceivingCostStatus = "FREE" | "PAID" | "NOT_INFORMED";

export type WeekDayKey =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export type DayOpeningMode = "NOT_INFORMED" | "CLOSED" | "OPEN_24H" | "CUSTOM";

export interface TimeInterval {
  start: string;
  end: string;
}

export interface DayOpeningSchedule {
  mode: DayOpeningMode;
  intervals: TimeInterval[];
}

export type WeeklyOpeningHours = Record<WeekDayKey, DayOpeningSchedule>;

export interface OperatingHours {
  weekdays: string;
  saturday?: string;
  sunday?: string;
  weeklyHours?: WeeklyOpeningHours | null;
}

export interface MaterialCapacityStatus {
  material: string;
  status: PublicCapacityStatus;
}

export interface PublicCollectionPoint {
  id: string;
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
  hasCoordinates?: boolean;
  distanceMeters?: number;
  distanceKm?: number;
  operatingHours: OperatingHours;
  acceptedMaterials: string[];
  rejectedMaterials: string[];
  servicesOffered: string[];
  capacityStatus: PublicCapacityStatus;
  capacityByMaterial?: MaterialCapacityStatus[];
  verified: boolean;
  receivingCost: ReceivingCostStatus;
  costDescription?: string;
  receivingConditions: string;
  updatedAt: string | null;
  informationStale?: boolean;
  phone?: string;
  responsibleName?: string;
  demonstrationOnly?: boolean;
}

export interface MaterialCategoryInfo {
  id: string;
  name: string;
  slug: string;
  iconName: string;
  description: string;
  examples: string[];
  properDisposalGuide: string;
  safetyHazards?: string;
  isHazardous: boolean;
  reuseRecommendation: string;
}

export type ArticleCategory =
  | "MEIO_AMBIENTE"
  | "SAUDE_SEGURANCA"
  | "ECONOMIA_CIRCULAR"
  | "SEPARACAO_MATERIAIS"
  | "SEGURANCA_DADOS";

export type ArticleStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type BadgeTone = "eco" | "amber" | "teal" | "alert";

export type ArticleIconType =
  | "environment"
  | "safety"
  | "circular"
  | "separation"
  | "privacy"
  | "health";

export interface EducationalArticle {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: ArticleCategory;
  tag: string;
  badgeTone: BadgeTone;
  badgeColor?: string;
  iconType: ArticleIconType;
  summary: string;
  fullContent: string[];
  keyRecommendations: string[];
  safetyAlert?: string | null;
  source: string;
  technicalValidation: string;
  publicationStatus?: ArticleStatus;
  publishedAt?: string | null;
  reviewedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminArticleCreateInput {
  slug: string;
  title: string;
  subtitle: string;
  category: ArticleCategory;
  tag: string;
  badgeTone: BadgeTone;
  iconType: Exclude<ArticleIconType, "health">;
  summary: string;
  bodyParagraphs: string[];
  keyRecommendations: string[];
  safetyAlert?: string | null;
  sourceReference: string;
  technicalValidationNote: string;
  publishImmediately?: boolean;
}

export type AdminArticleUpdateInput = Omit<
  AdminArticleCreateInput,
  "slug" | "publishImmediately"
>;

export interface SearchCenterReference {
  latitude: number;
  longitude: number;
  label: string;
  isDefaultRegion: boolean;
}

export interface PointSearchFilters {
  locationQuery: string;
  materialId?: string;
  materialType: string;
  radiusKm?: number;
  availability?: PublicCapacityStatus | "ALL";
  onlyAvailable: boolean;
  onlyFree: boolean;
  page?: number;
}

export interface PublicSearchResultPage {
  center: SearchCenterReference;
  radiusKm: number;
  total: number;
  page: number;
  pageSize: number;
  items: PublicCollectionPoint[];
}

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

export type SuggestionStatus = "PENDING" | "APPROVED" | "REJECTED";
export type SuggestionApprovalAction = "CREATE_DRAFT" | "LINK_EXISTING";

export interface PublicPointSuggestionInput {
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  locationReference?: string;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string;
}

export interface PublicSuggestionReceipt {
  id: string;
  status: SuggestionStatus;
  proposed_name: string;
  proposed_city: string;
  proposed_state: string;
  created_at: string;
  message: string;
}

export interface DuplicatePointMatch {
  point_id: string;
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  publication_status: PublicationStatus;
  distance_meters: number | null;
}

export interface AdminPointSuggestion {
  id: string;
  submitted_by_user_id: string | null;
  proposed_name: string;
  proposed_address: string;
  proposed_neighborhood: string;
  proposed_city: string;
  proposed_state: string;
  location_reference: string | null;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  status: SuggestionStatus;
  linked_point_id: string | null;
  linked_point_name: string | null;
  admin_review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  potential_duplicates: DuplicatePointMatch[];
}

export interface AdminUpdatePointLocationInput {
  pointId: string;
  latitude: number | null;
  longitude: number | null;
  confirmLocation: boolean;
}

export interface AdminUpdatePointInfoInput {
  pointId: string;
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  receivingCost: ReceivingCostStatus;
  receivingCostDetails: string | null;
  confirmLocationConsistency: boolean;
  expectedUpdatedAt?: string | null;
}

export type DisposalStatus =
  | "REPORTED_UNVERIFIED"
  | "PENDING_VALIDATION"
  | "VERIFIED_RECEIPT"
  | "REJECTED"
  | "CANCELLED"
  | "EXPIRED";

export type DisposalLinkOrigin = "AUTHENTICATED_SUBMIT" | "PROTOCOL_CLAIM";

export type DisposalSourceOrigin = "WEB_ANONYMOUS" | "WEB_AUTHENTICATED" | "MANAGER_IN_PERSON";

export type ConferenceMode = "IN_PERSON_MANAGER" | "STAFF_ASSISTED_DECLARED";

export type ValidationDecision = "CONFIRMED" | "REJECTED" | "REVERSAL_VOIDED";

export type PointsLedgerEntryType = "CREDIT_CONFIRMED_DISPOSAL" | "DEBIT_REVERSAL";

export type ItemValidationStatus =
  | "PENDING"
  | "CONFIRMED"
  | "DIVERGENT"
  | "REJECTED"
  | "REVERSED";

export interface DisposalItemInput {
  materialId: string;
  declaredItemCount?: number | null;
  declaredMeasurementValue?: number | null;
  declaredMeasurementUnit?: MaterialUnit | null;
}

export interface DisposalItemView {
  id: string;
  disposalRecordId: string;
  lineOrder: number;
  materialId: string;
  materialName: string;
  materialSlug: string;
  materialDefaultUnit: MaterialUnit;
  declaredItemCount: number | null;
  declaredMeasurementValue: number | null;
  declaredMeasurementUnit: MaterialUnit | null;
  receivedItemCount: number | null;
  receivedMeasurementValue: number | null;
  receivedMeasurementUnit: MaterialUnit | null;
  itemStatus: ItemValidationStatus;
  validationNote?: string | null;
}

export interface UnitTotalsAggregate {
  declaredItemsTotal: number;
  verifiedItemsTotal: number;
  declaredKgTotal: number;
  verifiedKgTotal: number;
  declaredLiterTotal: number;
  verifiedLiterTotal: number;
}

export interface DisposalLimitPolicy {
  maxProtocolsPerCitizenPerDay: number;
  maxMaterialLinesPerProtocol: number;
  maxUnitCountPerMaterial: number;
  maxKgPerMaterial: number;
  maxLiterPerMaterial: number;
  referenceTimezone: string;
  anonymousSessionMaxPerDay: number;
  policyNotes: string;
  updatedAt: string;
}

export interface CitizenDailyQuotaStatus {
  referenceLocalDate: string;
  referenceTimezone: string;
  maxProtocolsPerDay: number;
  protocolsCreatedToday: number;
  remainingProtocolsToday: number;
  scoringSlotAvailableToday: boolean;
}

export interface DisposalLimitsPolicyView {
  policy: DisposalLimitPolicy;
  citizenQuota?: CitizenDailyQuotaStatus | null;
}

export interface AdminDisposalLimitsUpdateInput {
  maxProtocolsPerCitizenPerDay: number;
  maxMaterialLinesPerProtocol: number;
  maxUnitCountPerMaterial: number;
  maxKgPerMaterial: number;
  maxLiterPerMaterial: number;
  referenceTimezone: string;
  anonymousSessionMaxPerDay: number;
  policyNotes: string;
}

/** Contrato oficial Fases 4 e 5 (POST /api/v1/disposals) */
export interface DisposalSubmitInput {
  pointId: string;
  materialId?: string;
  quantity?: number;
  unit?: MaterialUnit;
  items?: DisposalItemInput[];
  consideredReuse: boolean;
  acknowledgedDataSafetyGuidance: boolean;
  notes?: string;
  linkToAccount?: boolean;
}

export interface ManagerInPersonDisposalInput {
  materialId?: string;
  quantity?: number;
  unit?: MaterialUnit;
  items?: DisposalItemInput[];
  confirmImmediately: boolean;
  conferenceMode: ConferenceMode;
  notes?: string;
  administrativeNote?: string;
  exceptionalOverLimit?: boolean;
  exceptionalLimitReason?: string;
}

export interface DisposalReceiptResponse {
  id?: string;
  receiptProtocol?: string | null;
  receiptCode: string;
  receiptPrefix?: string;
  claimToken?: string | null;
  claimTokenExpiresAt?: string | null;
  claimEligible?: boolean;
  status: DisposalStatus;
  sourceOrigin?: DisposalSourceOrigin;
  pointId?: string;
  pointName?: string;
  materialId?: string;
  materialName?: string;
  quantity?: number;
  unit?: MaterialUnit;
  items?: DisposalItemView[];
  referenceLocalDate?: string | null;
  referenceTimezone?: string;
  isExceptionalOverLimit?: boolean;
  consideredReuse?: boolean;
  linkedToAccount?: boolean;
  idempotentReplay?: boolean;
  message: string;
  createdAt: string;
}

export interface ProtocolLookupResult {
  pointName: string;
  materialName: string;
  quantity: number;
  unit: MaterialUnit;
  status: DisposalStatus;
  sourceOrigin?: DisposalSourceOrigin;
  consideredReuse: boolean;
  createdAt: string;
  validatedAt?: string | null;
  cancelledAt: string | null;
  expiresAt?: string | null;
  receivedQuantity?: number | null;
  items?: DisposalItemView[];
  referenceLocalDate?: string | null;
  referenceTimezone?: string;
}

export interface DisposalValidationEntry {
  id: string;
  disposalRecordId: string;
  pointId: string;
  validatorUserId: string;
  decision: ValidationDecision;
  conferenceMode: ConferenceMode;
  declaredQuantity: number;
  receivedQuantity: number;
  unit: MaterialUnit;
  administrativeNote: string | null;
  reason: string | null;
  sourceOriginSnapshot: DisposalSourceOrigin;
  validatedAt: string;
}

export interface MaterialImpactAggregate {
  materialId: string;
  slug: string;
  name: string;
  unit: MaterialUnit;
  reportedCount: number;
  verifiedCount?: number;
  declaredQuantity: number;
  verifiedQuantity?: number;
  declaredItemCount?: number;
  verifiedItemCount?: number;
  declaredKg?: number;
  verifiedKg?: number;
  declaredLiter?: number;
  verifiedLiter?: number;
}

export interface PublicImpactSummary {
  totalActiveRecords: number;
  reportedUnverifiedCount: number;
  pendingValidationCount?: number;
  verifiedReceiptCount: number;
  rejectedCount?: number;
  cancelledCount: number;
  expiredCount?: number;
  reuseConsideredCount: number;
  activeVerifiedPointsCount: number;
  pointsWithReportsCount: number;
  periodStart: string | null;
  periodEnd: string | null;
  generatedAt: string;
  byMaterial: MaterialImpactAggregate[];
  totalsByUnit?: UnitTotalsAggregate;
  methodologyNote: string;
}

export interface CitizenDisposalHistoryItem {
  disposalId: string;
  pointId: string;
  pointName: string;
  pointCity: string;
  pointState: string;
  materialId: string;
  materialName: string;
  materialSlug: string;
  quantity: number;
  unit: MaterialUnit;
  consideredReuse: boolean;
  acknowledgedDataSafetyGuidance: boolean;
  notes: string | null;
  receiptPrefix: string;
  status: DisposalStatus;
  sourceOrigin?: DisposalSourceOrigin;
  linkOrigin: DisposalLinkOrigin;
  linkedAt: string;
  validatedAt?: string | null;
  cancelledAt: string | null;
  createdAt: string;
  latestValidation?: DisposalValidationEntry | null;
  pointsAwarded?: number;
  items?: DisposalItemView[];
  referenceLocalDate?: string | null;
  referenceTimezone?: string;
  pointsEligible?: boolean;
}

export interface CitizenPersonalIndicators {
  totalRecords: number;
  reportedUnverifiedCount: number;
  pendingValidationCount?: number;
  verifiedReceiptCount: number;
  rejectedCount?: number;
  cancelledCount: number;
  distinctPointsCount: number;
  pointsBalance?: number;
  byMaterial: MaterialImpactAggregate[];
  totalsByUnit?: UnitTotalsAggregate;
}

export interface CitizenHistoryResponse {
  items: CitizenDisposalHistoryItem[];
  total: number;
  indicators: CitizenPersonalIndicators;
}

export interface ClaimDisposalResult {
  disposal: CitizenDisposalHistoryItem;
  pointsAwarded: number;
  creditStatus: string;
  message: string;
}

export interface ManagerDisposalView {
  disposalId: string;
  pointId: string;
  pointName: string;
  materialId: string;
  materialName: string;
  materialSlug: string;
  quantity: number;
  unit: MaterialUnit;
  status: DisposalStatus;
  sourceOrigin: DisposalSourceOrigin;
  consideredReuse: boolean;
  notes: string | null;
  receiptPrefix: string;
  isLinkedToCitizen: boolean;
  citizenDisplayName: string | null;
  createdAt: string;
  expiresAt: string | null;
  validatedAt: string | null;
  validations: DisposalValidationEntry[];
  items?: DisposalItemView[];
  referenceLocalDate?: string | null;
  referenceTimezone?: string;
  isExceptionalOverLimit?: boolean;
  exceptionalLimitReason?: string | null;
  pointsEligible?: boolean;
}

export interface ManagerValidateItemInput {
  itemId: string;
  confirmed: boolean;
  receivedItemCount?: number | null;
  receivedMeasurementValue?: number | null;
  receivedMeasurementUnit?: MaterialUnit | null;
  note?: string | null;
}

export interface ManagerValidateDisposalInput {
  approve: boolean;
  conferenceMode: ConferenceMode;
  receivedQuantity?: number | null;
  itemValidations?: ManagerValidateItemInput[];
  administrativeNote?: string | null;
  reason?: string | null;
}

export interface ManagerValidationResult {
  disposal: ManagerDisposalView;
  validation: DisposalValidationEntry;
  pointsCredited: number;
  creditStatus: string;
}

export interface MaterialScoringRule {
  materialId: string;
  materialSlug: string;
  materialName: string;
  unit: MaterialUnit;
  pointsPerUnit: number;
  isEnabled: boolean;
  ruleDescription: string | null;
  updatedAt: string;
}

export interface ScoringProgramPolicy {
  programName: string;
  isActive: boolean;
  policyNotes: string;
  updatedAt: string;
  rules: MaterialScoringRule[];
}

export interface CitizenPointsLedgerEntry {
  id: string;
  disposalRecordId: string;
  receiptPrefix: string;
  pointName: string;
  materialName: string;
  entryType: PointsLedgerEntryType;
  pointsDelta: number;
  reason: string;
  createdAt: string;
}

export interface CitizenPointsSummary {
  programName: string;
  programActive: boolean;
  policyNotes: string;
  currentBalance: number;
  totalCredited: number;
  totalReversed: number;
  entries: CitizenPointsLedgerEntry[];
}

export type UserRole = "CITIZEN" | "POINT_MANAGER" | "ADMIN";

export interface AuthenticatedUser {
  id: string;
  email: string;
  display_name: string | null;
  role: UserRole;
  email_verified: boolean;
  managed_point_ids: string[];
}

export type MaterialUnit = "KG" | "UNIT" | "LITER";

export type PublicationStatus = "DRAFT" | "VERIFIED" | "SUSPENDED";

export interface MaterialCatalogItem {
  id: string;
  slug: string;
  name: string;
  default_unit: MaterialUnit;
}

export interface ManagerPointSummary {
  id: string;
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  opening_hours: string;
  weekly_hours?: WeeklyOpeningHours | null;
  receiving_cost: ReceivingCostStatus;
  publication_status: PublicationStatus;
  capacity_status: PublicCapacityStatus;
  configured_materials_count: number;
  has_overcapacity?: boolean;
  updated_at: string;
}

export interface ManagerMaterialCapacity {
  point_id: string;
  material_id: string;
  material_name: string;
  unit: MaterialUnit;
  max_capacity: number;
  current_volume: number;
  occupancy_percentage: number;
  is_overcapacity?: boolean;
  excess_volume?: number;
  status: PublicCapacityStatus;
  version: number;
  updated_by: string | null;
  updated_at: string;
}

export interface CapacityAuditEntry {
  id: string;
  material_id: string;
  material_name: string;
  actor_user_id: string | null;
  actor_role: string;
  previous_status: string;
  new_status: string;
  previous_version: number | null;
  new_version: number;
  new_unit: string;
  new_max_capacity: number;
  new_current_volume: number;
  is_exceptional?: boolean;
  overcapacity_reason?: string | null;
  audit_note?: string | null;
  created_at: string;
}

export interface ManagerPointCapacityDetails {
  point: ManagerPointSummary;
  capacities: ManagerMaterialCapacity[];
  available_materials: MaterialCatalogItem[];
  recent_audits: CapacityAuditEntry[];
}

export interface AssignedManagerSummary {
  id: string;
  email: string;
  display_name: string | null;
  active: boolean;
}

export interface AdminPointOverview {
  id: string;
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
  opening_hours: string;
  weekly_hours?: WeeklyOpeningHours | null;
  receiving_cost: ReceivingCostStatus;
  receiving_cost_details: string | null;
  publication_status: PublicationStatus;
  capacity_status: PublicCapacityStatus;
  configured_materials_count: number;
  managers: AssignedManagerSummary[];
  verified_at: string | null;
  updated_at: string;
}

/** Contrato privado de atualização de capacidade (PATCH /api/v1/points/{id}/capacity) */
export interface CapacityUpdateInput {
  pointId: string;
  materialId: string;
  unit: MaterialUnit;
  maxCapacity: number;
  currentVolume: number;
  expectedVersion: number | null;
}

export interface CapacityLimitRequestInput {
  pointId: string;
  materialId: string;
  proposedMaxCapacity: number;
  requestNotes: string;
}

export interface AdminUpdateMaxCapacityInput {
  pointId: string;
  materialId: string;
  newMaxCapacity: number;
  expectedVersion: number | null;
  reason: string;
}

export type PointRequestType = "NEW_POINT" | "LINK_EXISTING" | "CAPACITY_LIMIT_CHANGE";
export type PointRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface ManagerDirectoryPoint {
  id: string;
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  opening_hours: string;
  publication_status: PublicationStatus;
  already_assigned: boolean;
  has_pending_request: boolean;
}

export interface TargetPointSummary {
  id: string;
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  publication_status: PublicationStatus;
}

export interface ManagerPointRequest {
  id: string;
  request_type: PointRequestType;
  status: PointRequestStatus;
  target_point_id: string | null;
  target_point: TargetPointSummary | null;
  target_material_id?: string | null;
  target_material_name?: string | null;
  proposed_max_capacity?: number | null;
  proposed_name: string | null;
  proposed_address: string | null;
  proposed_neighborhood: string | null;
  proposed_city: string | null;
  proposed_state: string | null;
  proposed_latitude: number | null;
  proposed_longitude: number | null;
  proposed_opening_hours: string | null;
  proposed_receiving_cost: ReceivingCostStatus | null;
  proposed_receiving_cost_details: string | null;
  request_notes: string | null;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface AdminPointRequest extends ManagerPointRequest {
  requester: AssignedManagerSummary | null;
  reviewer: AssignedManagerSummary | null;
}
