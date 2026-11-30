import { ApiError, apiClient } from "../../../api/client";
import { isDemoModeEnabled } from "../../../shared/config/dataMode";
import {
  type DisposalReceiptResponse,
  type DisposalSubmitInput,
} from "../../../shared/types/domain";

function createIdempotencyKey(): string {
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Envia relato anônimo para o contrato futuro da Fase 4 (POST /api/v1/disposals).
 * Na Etapa 0.5, não gera protocolo fictício nem grava dados em localStorage.
 */
export async function submitAnonymousDisposal(
  input: DisposalSubmitInput,
  signal?: AbortSignal
): Promise<DisposalReceiptResponse> {
  if (isDemoModeEnabled()) {
    throw new ApiError(
      503,
      "DEMO_MODE_READONLY",
      "Modo demonstração ativo (Etapa 0.5): o registro real de descartes e a emissão de protocolo pelo servidor serão ativados na Fase 4."
    );
  }

  return apiClient.request<DisposalReceiptResponse>("/disposals", {
    method: "POST",
    credentials: "omit",
    headers: {
      "Idempotency-Key": createIdempotencyKey(),
    },
    body: {
      point_id: input.pointId,
      material_id: input.materialId,
      quantity: input.quantity,
      unit: input.unit,
      considered_reuse: input.consideredReuse,
      acknowledged_data_safety_guidance: input.acknowledgedDataSafetyGuidance,
    },
    signal,
  });
}
