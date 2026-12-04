import React, { useEffect, useState } from "react";
import { BarChart3, CheckCircle2, Info, MapPin, Recycle, RefreshCw } from "lucide-react";
import { fetchPublicImpactSummary } from "../services/registryService";
import { isDemoModeEnabled } from "../../../shared/config/dataMode";
import { type PublicImpactSummary } from "../../../shared/types/domain";

interface ImpactSectionProps {
  refreshKey?: number;
}

export const ImpactSection: React.FC<ImpactSectionProps> = ({ refreshKey = 0 }) => {
  const [summary, setSummary] = useState<PublicImpactSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(() => !isDemoModeEnabled());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadImpact = (signal?: AbortSignal) => {
    if (isDemoModeEnabled()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    fetchPublicImpactSummary(signal)
      .then((data) => {
        setSummary(data);
        setLoading(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar os indicadores agregados no momento."
        );
        setLoading(false);
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    loadImpact(controller.signal);
    return () => controller.abort();
  }, [refreshKey]);

  const demoMode = isDemoModeEnabled();
  const declaredPendingCount = summary
    ? summary.reportedUnverifiedCount + (summary.pendingValidationCount ?? 0)
    : 0;
  const closedNonConfirmedCount = summary
    ? summary.cancelledCount + (summary.rejectedCount ?? 0) + (summary.expiredCount ?? 0)
    : 0;

  return (
    <section
      id="impacto"
      className="py-14 bg-surface-card border-t border-edge-subtle scroll-mt-16"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-extrabold uppercase tracking-wider text-ink-accent">
              Transparência e indicadores reais
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-ink-heading mt-1">
              Indicadores coletivos de descartes e validações
            </h2>
          </div>

          {!demoMode && (
            <button
              type="button"
              onClick={() => loadImpact()}
              disabled={loading}
              className="self-start sm:self-auto px-3.5 py-2 rounded-xl border border-edge-default bg-surface-subtle hover:bg-surface-muted text-xs font-bold text-ink-heading inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Atualizar indicadores</span>
            </button>
          )}
        </div>

        <div
          className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle flex items-start gap-3 text-xs text-ink-muted"
          role="note"
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-ink-accent" />
          <p className="leading-relaxed">
            {summary
              ? summary.methodologyNote
              : "Exibimos contagens reais do PostgreSQL separando declarações sem entrega conferida, recebimentos confirmados pelo gestor e registros encerrados sem confirmação, sem estimativas fictícias de CO₂ ou árvores preservadas."}
          </p>
        </div>

        {demoMode ? (
          <div className="p-5 rounded-3xl border border-edge-subtle bg-surface-subtle text-xs text-ink-muted">
            Indicadores coletivos em tempo real são calculados a partir dos registros do PostgreSQL no
            modo conectado ao servidor. Nenhum número demonstrativo é inventado.
          </div>
        ) : errorMsg ? (
          <div
            className="p-4 rounded-2xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg"
            role="alert"
          >
            {errorMsg}
          </div>
        ) : loading && !summary ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((slot) => (
              <div
                key={slot}
                className="p-5 rounded-3xl border border-edge-subtle bg-surface-subtle animate-pulse h-28"
              />
            ))}
          </div>
        ) : summary ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="p-5 rounded-3xl border border-edge-subtle bg-surface-subtle space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-ink-muted">
                  <BarChart3 className="w-4 h-4 text-ink-accent" />
                  <span>Descartes declarados (sem confirmação)</span>
                </div>
                <p className="text-2xl font-extrabold text-ink-heading">
                  {declaredPendingCount}
                </p>
                <p className="text-[11px] text-ink-muted">
                  {summary.reportedUnverifiedCount} aguardando entrega •{" "}
                  {summary.pendingValidationCount ?? 0} em conferência ({summary.reuseConsideredCount}{" "}
                  avaliaram reuso).
                </p>
              </div>

              <div className="p-5 rounded-3xl border border-edge-subtle bg-surface-subtle space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-ink-muted">
                  <CheckCircle2 className="w-4 h-4 text-ink-accent" />
                  <span>Recebimentos confirmados (VERIFIED_RECEIPT)</span>
                </div>
                <p className="text-2xl font-extrabold text-ink-heading">
                  {summary.verifiedReceiptCount}
                </p>
                <p className="text-[11px] text-ink-muted">
                  Conferidos por gestor autorizado no ponto (evidência de recebimento, não prova de
                  reciclagem final).
                </p>
              </div>

              <div className="p-5 rounded-3xl border border-edge-subtle bg-surface-subtle space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-ink-muted">
                  <MapPin className="w-4 h-4 text-ink-accent" />
                  <span>Pontos verificados ativos</span>
                </div>
                <p className="text-2xl font-extrabold text-ink-heading">
                  {summary.activeVerifiedPointsCount}
                </p>
                <p className="text-[11px] text-ink-muted">
                  {summary.pointsWithReportsCount} ponto(s) com protocolos ativos vinculados.
                </p>
              </div>

              <div className="p-5 rounded-3xl border border-edge-subtle bg-surface-subtle space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-ink-muted">
                  <Recycle className="w-4 h-4 text-ink-accent" />
                  <span>Cancelados / Recusados / Expirados</span>
                </div>
                <p className="text-2xl font-extrabold text-ink-heading">
                  {closedNonConfirmedCount}
                </p>
                <p className="text-[11px] text-ink-muted">
                  {summary.cancelledCount} cancelado(s) • {summary.rejectedCount ?? 0} recusado(s) •{" "}
                  {summary.expiredCount ?? 0} expirado(s).
                </p>
              </div>
            </div>

            {summary.totalsByUnit && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-2xl border border-edge-subtle bg-surface-subtle space-y-1">
                  <p className="font-bold text-ink-muted uppercase text-[11px]">
                    Itens contáveis (unidades)
                  </p>
                  <p className="text-lg font-extrabold text-ink-heading">
                    {summary.totalsByUnit.verifiedItemsTotal} confirmado(s)
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Declarado em protocolos ativos/confirmados:{" "}
                    {summary.totalsByUnit.declaredItemsTotal} un.
                  </p>
                </div>
                <div className="p-4 rounded-2xl border border-edge-subtle bg-surface-subtle space-y-1">
                  <p className="font-bold text-ink-muted uppercase text-[11px]">
                    Massa aferida/declarada (kg)
                  </p>
                  <p className="text-lg font-extrabold text-ink-heading">
                    {summary.totalsByUnit.verifiedKgTotal} kg confirmado(s)
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Declarado (quando peso informado): {summary.totalsByUnit.declaredKgTotal} kg.
                  </p>
                </div>
                <div className="p-4 rounded-2xl border border-edge-subtle bg-surface-subtle space-y-1">
                  <p className="font-bold text-ink-muted uppercase text-[11px]">
                    Volume líquido (litros)
                  </p>
                  <p className="text-lg font-extrabold text-ink-heading">
                    {summary.totalsByUnit.verifiedLiterTotal} L confirmado(s)
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Declarado (quando volume informado):{" "}
                    {summary.totalsByUnit.declaredLiterTotal} L.
                  </p>
                </div>
              </div>
            )}

            {summary.byMaterial.some(
              (item) => item.reportedCount > 0 || (item.verifiedCount ?? 0) > 0
            ) && (
              <div className="p-5 rounded-3xl border border-edge-subtle bg-surface-subtle space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-ink-heading">
                    Quantidades por material oficial (declarado vs. recebido confirmado)
                  </h3>
                  <span className="text-[11px] text-ink-muted">
                    Atualizado em {new Date(summary.generatedAt).toLocaleString("pt-BR")}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {summary.byMaterial
                    .filter((item) => item.reportedCount > 0 || (item.verifiedCount ?? 0) > 0)
                    .map((item) => (
                      <div
                        key={item.materialId}
                        className="p-3.5 rounded-2xl bg-surface-card border border-edge-subtle space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-ink-heading">{item.name}</span>
                          <span className="text-[11px] text-ink-muted">{item.unit}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-ink-muted">
                          <span>Declarado ({item.reportedCount})</span>
                          <span className="font-mono font-semibold text-ink-base">
                            {item.declaredQuantity} {item.unit}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-ink-accent">
                          <span>Confirmado ({item.verifiedCount ?? 0})</span>
                          <span className="font-mono font-extrabold">
                            {item.verifiedQuantity ?? 0} {item.unit}
                          </span>
                        </div>
                        {((item.declaredItemCount ?? 0) > 0 || (item.verifiedItemCount ?? 0) > 0) &&
                          item.unit !== "UNIT" && (
                            <p className="text-[10px] text-ink-muted pt-1 border-t border-edge-subtle">
                              Itens sem peso convertido: {item.declaredItemCount ?? 0} un.
                              declarado(s) • {item.verifiedItemCount ?? 0} un. confirmado(s)
                            </p>
                          )}
                      </div>
                    ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-ink-muted">
              Fonte: <code>registry.disposal_records</code>,{" "}
              <code>registry.disposal_validations</code> e{" "}
              <code>location.collection_points</code>{" "}
              {summary.periodStart && summary.periodEnd
                ? `• Período dos dados ativos: ${new Date(summary.periodStart).toLocaleDateString("pt-BR")} até ${new Date(summary.periodEnd).toLocaleDateString("pt-BR")}`
                : "• Nenhum descarte ativo contabilizado ainda."}
            </p>
          </>
        ) : null}
      </div>
    </section>
  );
};
