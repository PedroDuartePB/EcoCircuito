import React from "react";
import { Check } from "lucide-react";
import { HeroIllustration } from "../../../shared/components/HeroIllustration";
import { type RegionalPresetCenter } from "../../../shared/config/regionConfig";
import {
  type GeoCoordinates,
  type MaterialCatalogItem,
} from "../../../shared/types/domain";
import { SearchBar } from "./SearchBar";

interface HeroSectionProps {
  locationQuery: string;
  materialId: string;
  radiusKm: number;
  materials: MaterialCatalogItem[];
  userCoords: GeoCoordinates | null;
  activeRegion: RegionalPresetCenter | null;
  onSearch: (filters: { locationQuery: string; materialId: string; radiusKm: number }) => void;
  onSelectRegionPreset: (preset: RegionalPresetCenter) => void;
  onLocateUser: (coords: GeoCoordinates) => void;
  onClearLocation: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  locationQuery,
  materialId,
  radiusKm,
  materials,
  userCoords,
  activeRegion,
  onSearch,
  onSelectRegionPreset,
  onLocateUser,
  onClearLocation,
}) => {
  return (
    <section
      id="inicio"
      className="relative pt-6 pb-12 sm:pt-10 sm:pb-16 lg:pt-14 lg:pb-20 overflow-hidden bg-surface-page"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-gradient-to-br from-surface-heroFrom via-surface-heroVia to-surface-heroTo rounded-[2.5rem] p-6 sm:p-10 lg:p-12 border border-edge-brand shadow-sm">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 flex flex-col items-start">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface-card text-ink-accent text-xs font-bold uppercase tracking-wider mb-5 shadow-sm border border-edge-brand">
                <span className="w-2 h-2 rounded-full bg-action-primary animate-pulse" />
                <span>Rio Tinto e Litoral Norte da Paraíba</span>
              </div>

              <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-[50px] font-extrabold text-ink-heading leading-[1.12] tracking-tight mb-5">
                Descarte seu lixo eletrônico do jeito certo.
              </h1>

              <p className="text-base sm:text-lg text-ink-muted leading-relaxed mb-6 max-w-xl font-normal">
                Encontre pontos de coleta verificados em Rio Tinto–PB e municípios próximos por
                distância real, materiais aceitos e disponibilidade atualizada.
              </p>

              <div className="flex flex-wrap items-center gap-4 sm:gap-6 text-xs sm:text-sm font-semibold text-ink-base mb-8">
                <div className="flex items-center gap-2">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-action-primary text-action-primaryFg shrink-0">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                  <span>Pontos verificados</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-action-primary text-action-primaryFg shrink-0">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                  <span>Disponibilidade atualizada</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-action-primary text-action-primaryFg shrink-0">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                  <span>Gratuito e sem login obrigatório</span>
                </div>
              </div>

              <div className="w-full">
                <SearchBar
                  locationQuery={locationQuery}
                  materialId={materialId}
                  radiusKm={radiusKm}
                  materials={materials}
                  userCoords={userCoords}
                  activeRegion={activeRegion}
                  onSearch={onSearch}
                  onSelectRegionPreset={onSelectRegionPreset}
                  onLocateUser={onLocateUser}
                  onClearLocation={onClearLocation}
                />
              </div>
            </div>

            <div className="lg:col-span-5 flex justify-center items-center order-first lg:order-last">
              <HeroIllustration className="w-full max-w-md transform hover:scale-[1.02] transition-transform duration-300" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
