import { useEffect, useSyncExternalStore } from "react";
import { type MaterialCatalogItem } from "../types/domain";
import {
  EMPTY_MATERIALS,
  ensureMaterialsCatalogLoaded,
  getMaterialsCatalogSnapshot,
  type MaterialsCatalogStatus,
  refreshMaterialsCatalog,
  subscribeMaterialsCatalog,
} from "./materialsCatalogStore";

export interface UseMaterialsCatalogOptions {
  externalMaterials?: MaterialCatalogItem[];
  enabled?: boolean;
}

export interface UseMaterialsCatalogResult {
  materials: MaterialCatalogItem[];
  isLoading: boolean;
  status: MaterialsCatalogStatus;
  error: string | null;
  reload: () => Promise<MaterialCatalogItem[]>;
}

/**
 * Hook seguro e centralizado para acesso ao catalogo oficial de materiais.
 * - Evita re-renders ou loops de useEffect por referencias instaveis de arrays padrao (`[]`).
 * - Deduplica requisicoes simultaneas entre Home, Guia, Descarte e Painel do Gestor.
 * - Suporta recuperacao explicita apos falha transitoria e isolamento sob React.StrictMode.
 */
export function useMaterialsCatalog(
  options?: UseMaterialsCatalogOptions
): UseMaterialsCatalogResult {
  const externalMaterials = options?.externalMaterials;
  const enabled = options?.enabled ?? true;
  const hasExternal = Boolean(externalMaterials && externalMaterials.length > 0);

  const snapshot = useSyncExternalStore(
    subscribeMaterialsCatalog,
    getMaterialsCatalogSnapshot,
    getMaterialsCatalogSnapshot
  );

  useEffect(() => {
    if (hasExternal || !enabled) {
      return;
    }
    void ensureMaterialsCatalogLoaded();
  }, [hasExternal, enabled]);

  if (hasExternal && externalMaterials) {
    return {
      materials: externalMaterials,
      isLoading: false,
      status: "ready",
      error: null,
      reload: refreshMaterialsCatalog,
    };
  }

  return {
    materials: snapshot.items.length > 0 ? snapshot.items : EMPTY_MATERIALS,
    isLoading: snapshot.status === "loading",
    status: snapshot.status,
    error: snapshot.error,
    reload: refreshMaterialsCatalog,
  };
}
