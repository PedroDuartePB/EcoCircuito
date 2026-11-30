import React from "react";
import { Calendar, Database } from "lucide-react";

export const ImpactSection: React.FC = () => {
  return (
    <div className="bg-surface-subtle pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="pt-8 border-t border-edge-subtle">
          <div className="bg-surface-card rounded-3xl p-6 sm:p-10 border border-edge-subtle shadow-sm">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-ink-heading tracking-tight mb-2">
                  Juntos, fechamos o ciclo.
                </h3>
                <p className="text-sm text-ink-muted font-normal">
                  Painel reservado para indicadores coletivos agregados e verificáveis da plataforma.
                </p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-4 sm:border-l sm:border-edge-subtle sm:pl-8">
                <div>
                  <div className="text-xl sm:text-2xl font-extrabold text-ink-base tracking-tight">
                    Indisponível
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-ink-muted mt-1">
                    descartes reportados (Fase 4)
                  </div>
                </div>

                <div>
                  <div className="text-xl sm:text-2xl font-extrabold text-ink-base tracking-tight">
                    Indisponível
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-ink-muted mt-1">
                    pontos verificados ativos (Fase 3)
                  </div>
                </div>

                <div>
                  <div className="text-xl sm:text-2xl font-extrabold text-ink-base tracking-tight">
                    Indisponível
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-ink-muted mt-1">
                    kg reciclados com laudo
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-edge-subtle flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-[11px] text-ink-muted">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-ink-accent shrink-0" />
                <span>
                  <strong>Fonte dos dados:</strong> Aguardando integração com registros reais do
                  PostgreSQL (não exibimos números simulados como estatística oficial).
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Calendar className="w-3.5 h-3.5" />
                <span>Disponível a partir da Fase 4</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
