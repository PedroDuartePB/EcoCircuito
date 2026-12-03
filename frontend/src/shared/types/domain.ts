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

export interface EducationalArticle {
  id: string;
  slug: string;
  title: string;
  tag: string;
  badgeColor: string;
  subtitle: string;
  summary: string;
  fullContent: string[];
  keyRecommendations: string[];
  source: string;
  technicalValidation: string;
  reviewedAt?: string;
  iconType: "environment" | "health" | "circular";
}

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

/** Contrato futuro Fase 4 (POST /api/v1/disposals) */
export interface DisposalSubmitInput {
  pointId: string;
  materialId: string;
  quantity: number;
  unit: string;
  consideredReuse: boolean;
  acknowledgedDataSafetyGuidance: boolean;
}

export interface DisposalReceiptResponse {
  receiptCode: string;
  status: "REPORTED_UNVERIFIED";
  message: string;
  createdAt: string;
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
