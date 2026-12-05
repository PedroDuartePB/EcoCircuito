import React from "react";
import {
  AlertTriangle,
  BatteryWarning,
  Cpu,
  Laptop,
  Lightbulb,
  Plug,
  Recycle,
  Smartphone,
} from "lucide-react";
import { EMPTY_MATERIALS } from "../../../shared/catalog/materialsCatalogStore";
import { useMaterialsCatalog } from "../../../shared/catalog/useMaterialsCatalog";
import { isDemoModeEnabled } from "../../../shared/config/dataMode";
import {
  MATERIAL_HANDLING_GUIDANCE,
  MATERIAL_UNIT_LABELS,
} from "../data/materialGuidance";
import { type MaterialCatalogItem } from "../../../shared/types/domain";

interface MaterialsSectionProps {
  materials?: MaterialCatalogItem[];
  onFilterByMaterial?: (materialName: string) => void;
}

function renderMaterialIcon(iconName?: string) {
  switch (iconName) {
    case "Smartphone":
      return <Smartphone className="w-5 h-5 text-ink-accent" />;
    case "Laptop":
      return <Laptop className="w-5 h-5 text-ink-accent" />;
    case "BatteryWarning":
      return <BatteryWarning className="w-5 h-5 text-status-errFg" />;
    case "Plug":
      return <Plug className="w-5 h-5 text-ink-accent" />;
    case "Lightbulb":
      return <Lightbulb className="w-5 h-5 text-status-warnFg" />;
    case "Cpu":
    default:
      return <Cpu className="w-5 h-5 text-ink-accent" />;
  }
}

export const MaterialsSection: React.FC<MaterialsSectionProps> = ({
  materials = EMPTY_MATERIALS,
  onFilterByMaterial,
}) => {
  const demoMode = isDemoModeEnabled();
  const {
    materials: effectiveMaterials,
    isLoading: loading,
    error: catalogError,
    reload: reloadCatalog,
  } = useMaterialsCatalog({
    externalMaterials: materials,
    enabled: !demoMode,
  });

  return (
    <section
      id="materiais"
      className="py-14 bg-surface-subtle border-t border-edge-subtle scroll-mt-16"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div>
          <span className="text-xs font-extrabold uppercase tracking-wider text-ink-accent">
            Catálogo oficial de resíduos
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-ink-heading mt-1">
            O que pode ser encaminhado e como preparar
          </h2>
          <p className="text-sm text-ink-muted mt-2 max-w-2xl">
            Categorias sincronizadas com o catálogo real da API (<code>GET /api/v1/materials</code>
            ), exibindo unidade oficial e cuidados de manuseio para evitar riscos químicos.
          </p>
        </div>

        {demoMode ? (
          <div className="p-5 rounded-3xl bg-surface-card border border-edge-subtle text-xs text-ink-muted">
            O catálogo oficial de materiais é carregado dinamicamente do servidor no modo conectado.
          </div>
        ) : loading && effectiveMaterials.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="h-44 rounded-3xl bg-surface-card border border-edge-subtle animate-pulse"
              />
            ))}
          </div>
        ) : catalogError && effectiveMaterials.length === 0 ? (
          <div className="p-5 rounded-3xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex flex-wrap items-center justify-between gap-3">
            <span>Não foi possível carregar o catálogo oficial de materiais no momento.</span>
            <button
              type="button"
              onClick={() => void reloadCatalog()}
              className="px-3 py-1.5 rounded-xl bg-surface-card border border-edge-strong font-bold text-ink-base hover:bg-surface-muted"
            >
              Tentar novamente
            </button>
          </div>
        ) : effectiveMaterials.length === 0 ? (
          <div className="p-5 rounded-3xl bg-surface-card border border-edge-subtle text-xs text-ink-muted">
            Nenhum material disponível no catálogo oficial no momento.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {effectiveMaterials.map((cat) => {
              const guidance = MATERIAL_HANDLING_GUIDANCE[cat.slug];
              return (
                <div
                  key={cat.id}
                  className="rounded-3xl bg-surface-card border border-edge-subtle p-6 space-y-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2.5 rounded-2xl bg-surface-subtle border border-edge-subtle">
                          {renderMaterialIcon(guidance?.iconName)}
                        </div>
                        <div>
                          <h3 className="text-base font-extrabold text-ink-heading">{cat.name}</h3>
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Unidade oficial: {MATERIAL_UNIT_LABELS[cat.default_unit]}
                          </span>
                        </div>
                      </div>

                      {guidance?.isHazardous && (
                        <span className="px-2 py-0.5 rounded-full bg-status-errBg text-status-errFg border border-status-errBorder text-[10px] font-extrabold shrink-0">
                          Atenção especial
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-ink-base leading-relaxed">
                      {guidance?.description ??
                        "Categoria oficial habilitada nos pontos compatíveis cadastrados na plataforma."}
                    </p>

                    {guidance && guidance.examples.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {guidance.examples.map((ex) => (
                          <span
                            key={ex}
                            className="px-2 py-0.5 rounded-full bg-surface-subtle border border-edge-subtle text-[11px] text-ink-base"
                          >
                            {ex}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-3 border-t border-edge-subtle text-xs">
                    {guidance && (
                      <>
                        <p className="text-ink-base">
                          <strong>Preparo:</strong> {guidance.properDisposalGuide}
                        </p>
                        {guidance.safetyHazards && (
                          <p className="text-status-errFg inline-flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{guidance.safetyHazards}</span>
                          </p>
                        )}
                        <p className="text-ink-accent inline-flex items-start gap-1.5">
                          <Recycle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{guidance.reuseRecommendation}</span>
                        </p>
                      </>
                    )}
                    {onFilterByMaterial && (
                      <button
                        type="button"
                        onClick={() => {
                          onFilterByMaterial(cat.name);
                          const target = document.getElementById("pontos-de-coleta");
                          if (target && typeof target.scrollIntoView === "function") {
                            target.scrollIntoView({ behavior: "smooth" });
                          }
                        }}
                        className="mt-2 text-xs font-extrabold text-ink-accent hover:underline"
                      >
                        Ver pontos que aceitam {cat.name} →
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
