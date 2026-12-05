import { apiClient } from "../../api/client";
import { type MaterialCatalogItem } from "../types/domain";

/**
 * Fallback imutavel compartilhado para evitar criacao de novos arrays `[]` a cada render
 * quando props opcionais de catalogo nao sao fornecidas.
 */
export const EMPTY_MATERIALS: MaterialCatalogItem[] = [];

export type MaterialsCatalogStatus = "idle" | "loading" | "ready" | "error";

export interface MaterialsCatalogSnapshot {
  items: MaterialCatalogItem[];
  status: MaterialsCatalogStatus;
  error: string | null;
}

const INITIAL_SNAPSHOT: MaterialsCatalogSnapshot = {
  items: EMPTY_MATERIALS,
  status: "idle",
  error: null,
};

let snapshot: MaterialsCatalogSnapshot = INITIAL_SNAPSHOT;
let inFlightRequest: Promise<MaterialCatalogItem[]> | null = null;
let storeEpoch = 0;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

/**
 * Chamada HTTP unica ao endpoint oficial de catalogo (`GET /api/v1/materials`).
 * Centralizada para eliminar duplicacao entre servicos e componentes.
 */
export async function requestMaterialsCatalog(
  signal?: AbortSignal
): Promise<MaterialCatalogItem[]> {
  return apiClient.request<MaterialCatalogItem[]>("/materials", {
    method: "GET",
    credentials: "omit",
    signal,
  });
}

export function getMaterialsCatalogSnapshot(): MaterialsCatalogSnapshot {
  return snapshot;
}

export function subscribeMaterialsCatalog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function runCatalogFetch(): Promise<MaterialCatalogItem[]> {
  if (inFlightRequest) {
    return inFlightRequest;
  }

  const requestEpoch = storeEpoch;
  snapshot = {
    items: snapshot.items,
    status: "loading",
    error: null,
  };
  notifyListeners();

  const requestPromise = requestMaterialsCatalog()
    .then((items) => {
      if (requestEpoch !== storeEpoch) {
        return items;
      }
      inFlightRequest = null;
      snapshot = {
        items,
        status: "ready",
        error: null,
      };
      notifyListeners();
      return items;
    })
    .catch((err: unknown) => {
      if (requestEpoch !== storeEpoch) {
        return EMPTY_MATERIALS;
      }
      inFlightRequest = null;
      const message =
        err instanceof Error
          ? err.message
          : "Não foi possível carregar o catálogo oficial de materiais.";
      snapshot = {
        items: snapshot.items,
        status: "error",
        error: message,
      };
      notifyListeners();
      throw err;
    });

  inFlightRequest = requestPromise;
  return requestPromise;
}

/**
 * Garante carregamento sob demanda do catalogo compartilhado sem disparar
 * chamadas duplicadas entre componentes montados simultaneamente ou em React.StrictMode.
 */
export async function ensureMaterialsCatalogLoaded(): Promise<MaterialCatalogItem[]> {
  if (snapshot.status === "ready") {
    return snapshot.items;
  }
  if (inFlightRequest) {
    return inFlightRequest.catch(() => EMPTY_MATERIALS);
  }
  if (snapshot.status === "idle" || snapshot.status === "error") {
    return runCatalogFetch().catch(() => EMPTY_MATERIALS);
  }
  return snapshot.items;
}

/**
 * Forca uma nova tentativa explicita (ex.: acao do usuario apos erro transitorio).
 */
export async function refreshMaterialsCatalog(): Promise<MaterialCatalogItem[]> {
  if (inFlightRequest) {
    return inFlightRequest.catch(() => EMPTY_MATERIALS);
  }
  return runCatalogFetch().catch(() => EMPTY_MATERIALS);
}

/**
 * Reinicia o cache em memoria para isolamento deterministico entre testes automatizados.
 */
export function resetMaterialsCatalogStore(): void {
  storeEpoch += 1;
  inFlightRequest = null;
  snapshot = INITIAL_SNAPSHOT;
  notifyListeners();
}
