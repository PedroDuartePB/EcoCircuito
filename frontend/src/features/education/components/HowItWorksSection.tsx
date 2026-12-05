import React from "react";
import { ClipboardCheck, MapPin, PackageCheck, Truck } from "lucide-react";

export const HowItWorksSection: React.FC = () => {
  const steps = [
    {
      number: "01",
      title: "Encontre um ponto",
      desc: "Busque por cidade/bairro ou autorize o GPS pontual para ordenar locais próximos.",
      icon: MapPin,
    },
    {
      number: "02",
      title: "Separe os itens",
      desc: "Confira os materiais aceitos, faça backup e remova contas dos aparelhos.",
      icon: PackageCheck,
    },
    {
      number: "03",
      title: "Leve até o local",
      desc: "Vá até o ponto de coleta dentro do horário informado e entregue com segurança.",
      icon: Truck,
    },
    {
      number: "04",
      title: "Registre seu descarte",
      desc: "Quando disponível na Fase 4, faça o registro sem identificação pessoal.",
      icon: ClipboardCheck,
    },
  ];

  return (
    <section
      id="como-funciona"
      className="py-16 sm:py-20 lg:py-24 bg-surface-brand text-ink-onBrand relative overflow-hidden border-y border-edge-subtle"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="mb-14 text-left">
          <span className="text-xs font-bold uppercase tracking-widest text-ink-onBrandMuted block mb-3">
            Como funciona o EcoCircuito
          </span>
          <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-ink-onBrand leading-tight">
            Um pequeno gesto. Um novo ciclo.
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-6">
          {steps.map((st) => {
            const Icon = st.icon;
            return (
              <div
                key={st.number}
                className="group relative flex flex-col items-start p-6 rounded-3xl bg-white/10 hover:bg-white/15 border border-white/20 transition-all duration-300 hover:-translate-y-1"
              >
                <div className="w-14 h-14 rounded-2xl bg-action-primary text-action-primaryFg flex items-center justify-center mb-6 shadow-inner border border-edge-brand/40 transition-colors">
                  <Icon className="w-7 h-7" />
                </div>

                <h3 className="text-base sm:text-lg font-bold text-ink-onBrand mb-2 flex items-center gap-1.5">
                  <span className="text-ink-onBrandMuted font-extrabold">{st.number} /</span>
                  <span>{st.title}</span>
                </h3>

                <p className="text-xs sm:text-sm text-ink-onBrandMuted leading-relaxed font-normal">
                  {st.desc}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
