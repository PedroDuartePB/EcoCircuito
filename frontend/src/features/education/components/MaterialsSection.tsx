import React, { useState } from "react";
import {
  ArrowRight,
  BatteryCharging,
  Coffee,
  Laptop,
  Lightbulb,
  Plug,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { type MaterialCategoryInfo } from "../../../shared/types/domain";
import { DEMO_MATERIAL_CATEGORIES } from "../data/demoContent";
import { MaterialDetailsModal } from "./MaterialDetailsModal";

interface MaterialsSectionProps {
  onFilterByMaterial?: (materialName: string) => void;
}

export const MaterialsSection: React.FC<MaterialsSectionProps> = ({ onFilterByMaterial }) => {
  const [selectedCategory, setSelectedCategory] = useState<MaterialCategoryInfo | null>(null);

  const getCategoryIcon = (iconName: string) => {
    switch (iconName) {
      case "Smartphone":
        return Smartphone;
      case "Laptop":
        return Laptop;
      case "BatteryCharging":
        return BatteryCharging;
      case "Plug":
        return Plug;
      case "Coffee":
        return Coffee;
      case "Lightbulb":
        return Lightbulb;
      default:
        return Sparkles;
    }
  };

  return (
    <section id="guia" className="py-14 sm:py-20 bg-surface-subtle border-t border-edge-subtle">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-12">
          <span className="text-xs font-bold uppercase tracking-wider text-ink-accent block mb-2">
            Guia de Materiais Aceitos
          </span>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink-heading tracking-tight">
            O que você pode descartar?
          </h2>
          <p className="text-sm sm:text-base text-ink-muted mt-2 font-normal">
            Selecione uma categoria para consultar orientações de descarte e cuidados com resíduos.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
          {DEMO_MATERIAL_CATEGORIES.map((cat) => {
            const Icon = getCategoryIcon(cat.iconName);

            return (
              <div
                key={cat.id}
                onClick={() => setSelectedCategory(cat)}
                className="group relative bg-surface-card rounded-3xl p-6 border border-edge-subtle hover:border-edge-brand hover:shadow-lg transition-all duration-200 cursor-pointer flex flex-col justify-between"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedCategory(cat);
                  }
                }}
                aria-label={`Ver orientações para ${cat.name}`}
              >
                <div>
                  <div className="w-12 h-12 rounded-2xl bg-surface-brandSoft text-ink-accent border border-edge-brand/40 group-hover:bg-action-primary group-hover:text-action-primaryFg flex items-center justify-center mb-5 transition-colors">
                    <Icon className="w-6 h-6" />
                  </div>

                  <h3 className="text-lg font-bold text-ink-base group-hover:text-ink-accent transition-colors mb-2">
                    {cat.name}
                  </h3>

                  <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                    {cat.description}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-edge-subtle flex items-center justify-between text-xs font-bold text-ink-accent">
                  <span>Ver orientações</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <MaterialDetailsModal
        category={selectedCategory}
        onClose={() => setSelectedCategory(null)}
        onFilterByMaterial={onFilterByMaterial}
      />
    </section>
  );
};
