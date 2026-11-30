import React, { useState } from "react";
import { ArrowRight, Info, ShieldAlert } from "lucide-react";
import {
  CircularLoopIllustration,
  ShieldHealthIllustration,
  SproutDeviceIllustration,
} from "../../../shared/components/EduIllustrations";
import { type EducationalArticle } from "../../../shared/types/domain";
import { DEMO_EDUCATIONAL_ARTICLES } from "../data/demoContent";
import { ArticleModal } from "./ArticleModal";

export const EducationSection: React.FC = () => {
  const [selectedArticle, setSelectedArticle] = useState<EducationalArticle | null>(null);

  const getIllustration = (type: EducationalArticle["iconType"]) => {
    switch (type) {
      case "environment":
        return <SproutDeviceIllustration className="w-full h-36" />;
      case "health":
        return <ShieldHealthIllustration className="w-full h-36" />;
      case "circular":
        return <CircularLoopIllustration className="w-full h-36" />;
    }
  };

  return (
    <section id="educacao" className="py-14 sm:py-20 lg:py-24 bg-surface-card">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-ink-accent block mb-2">
              Educação Ambiental
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink-heading tracking-tight">
              Por que descartar corretamente?
            </h2>
            <p className="text-sm sm:text-base text-ink-muted mt-2 font-normal">
              Informações técnicas imparciais para orientar o descarte seguro.
            </p>
          </div>

          <button
            onClick={() => setSelectedArticle(DEMO_EDUCATIONAL_ARTICLES[0])}
            type="button"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-accent hover:underline transition-colors self-start sm:self-auto"
          >
            <span>Ler orientações completas</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 mb-12">
          {DEMO_EDUCATIONAL_ARTICLES.map((art) => (
            <div
              key={art.id}
              onClick={() => setSelectedArticle(art)}
              className="group bg-surface-card rounded-3xl border border-edge-subtle overflow-hidden hover:border-edge-brand hover:shadow-lg transition-all duration-200 flex flex-col justify-between cursor-pointer"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelectedArticle(art);
                }
              }}
              aria-label={`Ler artigo: ${art.title}`}
            >
              <div className="p-6 bg-surface-subtle flex items-center justify-center border-b border-edge-subtle transition-colors">
                {getIllustration(art.iconType)}
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <span
                    className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider mb-3 ${art.badgeColor}`}
                  >
                    {art.tag}
                  </span>

                  <h3 className="text-lg font-bold text-ink-base group-hover:text-ink-accent transition-colors mb-2 leading-snug">
                    {art.title}
                  </h3>

                  <p className="text-xs sm:text-sm text-ink-muted leading-relaxed font-normal">
                    {art.summary}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-edge-subtle flex items-center gap-1 text-xs font-bold text-ink-accent">
                  <span>Saiba mais</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-r from-surface-heroFrom via-surface-heroVia to-surface-heroTo border border-edge-brand shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-8">
          <div className="flex items-start gap-3">
            <Info className="w-5 h-5 text-ink-accent shrink-0 mt-0.5" />
            <div>
              <div className="text-base font-bold text-ink-heading">
                Indicadores ambientais agregados em preparação (Fases 4 e 5)
              </div>
              <p className="text-xs text-ink-muted mt-1">
                Para garantir honestidade ambiental, quantidades apenas reportadas não são
                apresentadas como recicladas nem exibimos totais fictícios como dados oficiais.
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-status-warnBg border border-status-warnBorder flex items-start gap-3.5 text-xs text-status-warnFg">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <strong>Aviso de Segurança para Resíduos Danificados:</strong> Nunca desmonte baterias
            estufadas ou quebre telas e lâmpadas. Isole os polos elétricos com fita adesiva e
            encaminhe em recipiente seguro.
          </div>
        </div>
      </div>

      <ArticleModal article={selectedArticle} onClose={() => setSelectedArticle(null)} />
    </section>
  );
};
