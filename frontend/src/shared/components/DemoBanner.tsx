import React from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { type ReadyStatus } from "../../api/client";

export type HealthState =
  | { kind: "loading" }
  | { kind: "ready"; data: ReadyStatus }
  | { kind: "error"; message: string };

interface DemoBannerProps {
  demoMode: boolean;
  health: HealthState;
}

export const DemoBanner: React.FC<DemoBannerProps> = ({ demoMode, health }) => {
  return (
    <div
      className="bg-status-warnBg border-b border-status-warnBorder text-status-warnFg text-xs"
      role="status"
      aria-live="polite"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {demoMode
              ? "Ambiente de demonstração — pontos de coleta fictícios. Os módulos de negócio serão conectados nas Fases 1–5."
              : "Plataforma conectada ao servidor sem dados demonstrativos."}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-semibold">
          {health.kind === "loading" && <span>Verificando API e PostGIS...</span>}
          {health.kind === "ready" && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-status-okBg text-status-okFg border border-status-okBorder">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>API pronta ({health.data.postgis_version})</span>
            </span>
          )}
          {health.kind === "error" && (
            <span className="px-2 py-0.5 rounded-md bg-status-errBg text-status-errFg border border-status-errBorder">
              API indisponível: {health.message}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
