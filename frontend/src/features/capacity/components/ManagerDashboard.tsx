import React, { useEffect, useState } from "react";
import { AlertCircle, Building2, RefreshCw } from "lucide-react";
import { ApiError } from "../../../api/client";
import { type AuthenticatedUser, type ManagerPointSummary } from "../../../shared/types/domain";
import { ManagerDisposalPanel } from "../../registry/components/ManagerDisposalPanel";
import { fetchManagerPoints } from "../services/capacityService";
import { ManagerRequestsSection } from "./ManagerRequestsSection";
import { PointCapacityEditor } from "./PointCapacityEditor";

interface ManagerDashboardProps {
  currentUser?: AuthenticatedUser | null;
}

export const ManagerDashboard: React.FC<ManagerDashboardProps> = ({ currentUser = null }) => {
  const [points, setPoints] = useState<ManagerPointSummary[]>([]);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [activePointTab, setActivePointTab] = useState<"capacity" | "disposals">("capacity");
  const [requestsRefreshKey, setRequestsRefreshKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPoints = async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchManagerPoints(signal);
      setPoints(list);
      setSelectedPointId((prev) =>
        prev && list.some((p) => p.id === prev) ? prev : list[0]?.id || null
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_ABORTED") {
        return;
      }
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar os pontos atribuídos à sua conta."
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadPoints(controller.signal);
    return () => controller.abort();
  }, []);

  return (
    <section
      className="py-10 sm:py-14 bg-surface-subtle"
      aria-labelledby="manager-dashboard-heading"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-ink-accent block mb-1">
              Área Privada de Gestão
            </span>
            <h1
              id="manager-dashboard-heading"
              className="text-2xl sm:text-3xl font-extrabold text-ink-heading"
            >
              Gestão de Capacidade dos Seus Pontos
            </h1>
            {currentUser && (
              <p className="text-xs sm:text-sm text-ink-muted mt-1">
                Gestor(a) autenticado(a):{" "}
                <strong className="text-ink-base">
                  {currentUser.display_name || currentUser.email}
                </strong>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => void loadPoints()}
            className="px-4 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs font-bold text-ink-base hover:bg-surface-muted inline-flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Atualizar lista</span>
          </button>
        </div>

        {errorMsg && (
          <div
            className="mb-6 p-4 rounded-2xl bg-status-errBg border border-status-errBorder text-sm text-status-errFg flex items-start gap-2"
            role="alert"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {isLoading && points.length === 0 ? (
          <div className="p-6 rounded-2xl bg-surface-card border border-edge-subtle text-sm text-ink-muted">
            Carregando seus pontos de coleta...
          </div>
        ) : points.length === 0 ? (
          <div className="p-6 rounded-2xl bg-surface-card border border-edge-subtle text-sm text-ink-muted">
            Você ainda não possui um ponto de coleta atribuído. Solicite a um administrador que
            vincule seu usuário a um ponto.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 space-y-3">
              {points.map((pt) => {
                const isSelected = pt.id === selectedPointId;
                return (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => setSelectedPointId(pt.id)}
                    aria-pressed={isSelected}
                    className={`w-full text-left p-4 rounded-2xl border transition-all ${
                      isSelected
                        ? "bg-surface-card border-edge-brand shadow-md"
                        : "bg-surface-card/70 border-edge-subtle hover:border-edge-strong"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="font-bold text-sm text-ink-heading inline-flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-ink-accent shrink-0" />
                        {pt.name}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-surface-muted text-ink-base border border-edge-subtle">
                        {pt.publication_status}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {pt.neighborhood} — {pt.city}/{pt.state}
                    </p>
                    <p className="text-[11px] text-ink-muted mt-1.5">
                      Status público: <strong>{pt.capacity_status}</strong> ·{" "}
                      {pt.configured_materials_count} categoria(s)
                    </p>
                    {pt.has_overcapacity && (
                      <p className="mt-1.5 inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-status-errBg text-status-errFg border border-status-errBorder">
                        Sobrecarga ativa
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8 space-y-4">
              {selectedPointId && (
                <>
                  <div
                    className="flex flex-wrap gap-2"
                    role="tablist"
                    aria-label="Ferramentas do ponto selecionado"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activePointTab === "capacity"}
                      onClick={() => setActivePointTab("capacity")}
                      className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
                        activePointTab === "capacity"
                          ? "bg-action-primary text-action-primaryFg border-action-primary"
                          : "bg-surface-card text-ink-base border-edge-default hover:bg-surface-muted"
                      }`}
                    >
                      Capacidade operacional
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activePointTab === "disposals"}
                      onClick={() => setActivePointTab("disposals")}
                      className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
                        activePointTab === "disposals"
                          ? "bg-action-primary text-action-primaryFg border-action-primary"
                          : "bg-surface-card text-ink-base border-edge-default hover:bg-surface-muted"
                      }`}
                    >
                      Validar descartes &amp; Presencial
                    </button>
                  </div>

                  {activePointTab === "capacity" ? (
                    <PointCapacityEditor
                      pointId={selectedPointId}
                      onCapacitySaved={() => void loadPoints()}
                      onLimitRequestSubmitted={() => setRequestsRefreshKey((prev) => prev + 1)}
                    />
                  ) : (
                    <ManagerDisposalPanel
                      pointId={selectedPointId}
                      pointName={points.find((p) => p.id === selectedPointId)?.name || "Ponto"}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {(!currentUser || currentUser.role === "POINT_MANAGER") && !errorMsg && (
          <ManagerRequestsSection
            hasAssignedPoints={points.length > 0}
            refreshKey={requestsRefreshKey}
          />
        )}
      </div>
    </section>
  );
};
