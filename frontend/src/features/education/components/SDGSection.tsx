import React from "react";

export const SDGSection: React.FC = () => {
  const sdgs = [
    {
      number: "12",
      title: "Consumo e Produção Responsáveis",
      colorBg: "bg-[#bf8b2e]",
      description:
        "Incentivo prioritário à reutilização, conserto e descarte seguro para reduzir a geração de resíduos tóxicos e promover a economia circular.",
    },
    {
      number: "11",
      title: "Cidades e Comunidades Sustentáveis",
      colorBg: "bg-[#e67e22]",
      description:
        "Mapeamento imparcial para tornar a destinação correta de resíduos sólidos acessível a todos os bairros e comunidades.",
    },
    {
      number: "3",
      title: "Saúde e Bem-Estar",
      colorBg: "bg-[#27ae60]",
      description:
        "Prevenção da contaminação do solo e lençóis freáticos por metais pesados, protegendo a saúde da população e dos trabalhadores.",
    },
  ];

  return (
    <section className="py-14 sm:py-20 bg-surface-subtle border-t border-edge-subtle">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-12">
          <span className="text-xs font-bold uppercase tracking-wider text-ink-accent block mb-2">
            Objetivos de Desenvolvimento Sustentável
          </span>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink-heading tracking-tight">
            Um circuito alinhado ao futuro.
          </h2>
          <p className="text-sm sm:text-base text-ink-muted mt-2 font-normal">
            Compromisso prático com a Agenda 2030 das Nações Unidas.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
          {sdgs.map((sdg) => (
            <div
              key={sdg.number}
              className="bg-surface-card rounded-3xl p-6 sm:p-7 border border-edge-subtle shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
            >
              <div>
                <div
                  className={`w-14 h-14 rounded-2xl ${sdg.colorBg} text-white font-black text-2xl flex items-center justify-center mb-6 shadow-sm border border-edge-subtle`}
                >
                  {sdg.number}
                </div>

                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-1">
                  ODS {sdg.number} — ONU
                </div>

                <h3 className="text-lg font-bold text-ink-base mb-3 leading-snug">{sdg.title}</h3>

                <p className="text-xs sm:text-sm text-ink-muted leading-relaxed font-normal">
                  {sdg.description}
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-edge-subtle flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                <span>Meta da Agenda 2030</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
