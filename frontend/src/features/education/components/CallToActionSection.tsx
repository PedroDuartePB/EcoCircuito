import React from "react";
import { MapPin, Sparkles } from "lucide-react";

interface CallToActionSectionProps {
  onScrollToPoints: () => void;
  onScrollToDisposal: () => void;
}

export const CallToActionSection: React.FC<CallToActionSectionProps> = ({
  onScrollToPoints,
  onScrollToDisposal,
}) => {
  return (
    <section className="py-20 sm:py-24 bg-surface-brand text-ink-onBrand relative overflow-hidden text-center border-t border-edge-subtle">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 text-ink-onBrandMuted text-xs font-bold uppercase tracking-widest mb-6 border border-white/20">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Sem cadastro obrigatório</span>
        </div>

        <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-ink-onBrand mb-5 leading-tight">
          Faça parte do circuito.
        </h2>

        <p className="text-base sm:text-lg text-ink-onBrandMuted max-w-xl mx-auto mb-10 leading-relaxed font-normal">
          O descarte correto começa com uma atitude simples. Encontre o ponto mais próximo sem
          precisar criar conta.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 max-w-md mx-auto">
          <button
            onClick={onScrollToPoints}
            type="button"
            className="w-full sm:w-auto px-8 py-4 bg-action-cta hover:bg-action-ctaHover text-action-ctaFg font-extrabold text-sm sm:text-base rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2"
          >
            <MapPin className="w-4 h-4" />
            <span>Encontrar ponto de coleta</span>
          </button>

          <button
            onClick={onScrollToDisposal}
            type="button"
            className="w-full sm:w-auto px-7 py-4 bg-surface-card hover:bg-surface-muted text-ink-heading border border-edge-subtle font-bold text-sm sm:text-base rounded-2xl shadow-md transition-all"
          >
            Ver registro sem conta
          </button>
        </div>

        <p className="mt-8 text-xs text-ink-onBrandMuted font-normal">
          Plataforma pública e gratuita. Sem viés comercial ou cobrança de taxas aos cidadãos.
        </p>
      </div>
    </section>
  );
};
