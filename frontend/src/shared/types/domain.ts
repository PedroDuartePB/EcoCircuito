/**
 * Contratos públicos e modelos de UI do EcoCircuito.
 * REGRA DE SEGURANÇA: DTOs públicos nunca incluem capacityPercentage,
 * current_volume, max_capacity ou manager_id.
 */

export type PublicCapacityStatus = "AVAILABLE" | "NEAR_LIMIT" | "FULL" | "NOT_INFORMED";

export type ReceivingCostStatus = "FREE" | "PAID" | "NOT_INFORMED";

export interface OperatingHours {
  weekdays: string;
  saturday?: string;
  sunday?: string;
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
  latitude: number;
  longitude: number;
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

export interface PointSearchFilters {
  locationQuery: string;
  materialType: string;
  onlyAvailable: boolean;
  onlyFree: boolean;
}

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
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

/** Contrato futuro Fase 2 (dados privados restritos a gestor/admin autenticados) */
export interface ManagerPointCapacity {
  pointId: string;
  materialId: string;
  unit: string;
  maxCapacity: number;
  currentVolume: number;
  status: PublicCapacityStatus;
  version: number;
  updatedAt: string;
}
