import React from "react";
import { AlertTriangle, CheckCircle, HeartHandshake, ShieldCheck, X } from "lucide-react";
import { AccessibleModal } from "../../../shared/accessibility/AccessibleModal";
import { type MaterialCategoryInfo } from "../../../shared/types/domain";

interface MaterialDetailsModalProps {
  category: MaterialCategoryInfo | null;
  onClose: () => void;
  onFilterByMaterial?: (materialName: string) => void;
}

export const MaterialDetailsModal: React.FC<MaterialDetailsModalProps> = ({
  category,
  onClose,
  onFilterByMaterial,
}) => {
  if (!category) return null;

  return (
    <AccessibleModal isOpen={Boolean(category)} onClose={onClose} titleId="material-details-title">
      <button
        type="button"
        onClick={onClose}
        className="absolute top-5 right-5 p-2 rounded-full text-ink-muted hover:text-ink-base hover:bg-surface-muted transition-colors"
        aria-label="Fechar detalhes do material"
      >
        <X className="w-6 h-6" />
      </button>

      <div className="pr-10 mb-6">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-surface-brandSoft text-ink-accent border border-edge-brand">
            Guia de Descarte
          </span>
          {category.isHazardous ? (
            <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-status-warnBg text-status-warnFg border border-status-warnBorder flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              Resíduo com Cuidados Especiais
            </span>
          ) : (
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-status-okBg text-status-okFg border border-status-okBorder">
              Reciclável
            </span>
          )}
        </div>

        <h2 id="material-details-title" className="text-2xl sm:text-3xl font-extrabold text-ink-heading">
          {category.name}
        </h2>
        <p className="text-sm text-ink-muted mt-1 leading-relaxed">{category.description}</p>
      </div>

      <div className="mb-5 p-4 rounded-2xl bg-surface-subtle border border-edge-subtle">
        <span className="text-xs font-bold uppercase tracking-wider text-ink-muted block mb-1.5">
          Exemplos de equipamentos incluídos:
        </span>
        <div className="flex flex-wrap gap-1.5">
          {category.examples.map((ex) => (
            <span
              key={ex}
              className="text-xs font-medium text-ink-base bg-surface-card px-2.5 py-1 rounded-lg border border-edge-subtle"
            >
              {ex}
            </span>
          ))}
        </div>
      </div>

      <div className="mb-5 p-4 rounded-2xl bg-status-okBg border border-status-okBorder text-status-okFg">
        <div className="flex items-start gap-3">
          <HeartHandshake className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider mb-1">
              Antes de descartar: considere a reutilização ou doação
            </h4>
            <p className="text-xs leading-relaxed">{category.reuseRecommendation}</p>
          </div>
        </div>
      </div>

      <div className="mb-5 p-4 rounded-2xl bg-surface-subtle border border-edge-subtle">
        <h4 className="text-xs font-bold uppercase tracking-wider text-ink-base flex items-center gap-2 mb-2">
          <CheckCircle className="w-4 h-4 text-ink-accent" />
          Instruções de Descarte Seguro e Preparação
        </h4>
        <p className="text-xs sm:text-sm text-ink-muted leading-relaxed font-normal">
          {category.properDisposalGuide}
        </p>
      </div>

      {category.safetyHazards && (
        <div className="mb-6 p-4 rounded-2xl bg-status-warnBg border border-status-warnBorder text-status-warnFg">
          <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 mb-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Alerta de Segurança
          </h4>
          <p className="text-xs sm:text-sm font-medium leading-relaxed">
            {category.safetyHazards}
          </p>
        </div>
      )}

      <div className="pt-4 border-t border-edge-subtle flex flex-col sm:flex-row gap-3">
        {onFilterByMaterial && (
          <button
            onClick={() => {
              onClose();
              onFilterByMaterial(category.name);
              const target = document.getElementById("pontos-de-coleta");
              if (target && typeof target.scrollIntoView === "function") {
                target.scrollIntoView({ behavior: "smooth" });
              }
            }}
            type="button"
            className="flex-1 py-3 px-4 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm rounded-xl transition-all shadow-sm"
          >
            Encontrar pontos que aceitam {category.name}
          </button>
        )}

        <button
          onClick={onClose}
          type="button"
          className="py-3 px-5 text-ink-base bg-surface-muted hover:bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold transition-colors"
        >
          Fechar
        </button>
      </div>

      <div className="mt-4 flex items-center gap-1.5 text-[11px] text-ink-muted">
        <ShieldCheck className="w-3.5 h-3.5 text-ink-accent shrink-0" />
        <span>Orientações alinhadas à Política Nacional de Resíduos Sólidos (Lei 12.305/2010).</span>
      </div>
    </AccessibleModal>
  );
};
