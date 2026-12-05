/**
 * Modo de demonstração explícito para a Etapa 0.5 enquanto os endpoints
 * de negócio das Fases 1–5 ainda não estão disponíveis no backend.
 * Em builds de produção (import.meta.env.PROD), nunca ativa dados simulados.
 */
export function isDemoModeEnabled(): boolean {
  if (import.meta.env.PROD) {
    return false;
  }
  return import.meta.env.VITE_DATA_MODE === "demo";
}
