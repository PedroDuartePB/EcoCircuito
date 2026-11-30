import React, { useState } from "react";
import { AlertCircle, ArrowRight, Filter, RotateCcw } from "lucide-react";
import {
  type GeoCoordinates,
  type PointSearchFilters,
  type PublicCollectionPoint,
} from "../../../shared/types/domain";
import { DEMO_MATERIAL_CATEGORIES } from "../../education/data/demoContent";
import { CollectionMap } from "./CollectionMap";
import { CollectionPointCard } from "./CollectionPointCard";
import { CollectionPointDetailsModal } from "./CollectionPointDetailsModal";

interface CollectionPointsSectionProps {
  points: PublicCollectionPoint[];
  isLoading: boolean;
  errorMessage: string | null;
  filters: PointSearchFilters;
  onFilterChange: (filters: PointSearchFilters) => void;
  onResetAll: () => void;
  userCoords: GeoCoordinates | null;
  onOpenDisposalForPoint?: (point: PublicCollectionPoint) => void;
}

export const CollectionPointsSection: React.FC<CollectionPointsSectionProps> = ({
  points,
  isLoading,
  errorMessage,
  filters,
  onFilterChange,
  onResetAll,
  userCoords,
  onOpenDisposalForPoint,
}) => {
  const [selectedPoint, setSelectedPoint] = useState<PublicCollectionPoint | null>(null);
  const [modalPoint, setModalPoint] = useState<PublicCollectionPoint | null>(null);

  const handleMaterialChip = (matName: string) => {
    if (filters.materialType === matName) {
      onFilterChange({ ...filters, materialType: "all" });
    } else {
      onFilterChange({ ...filters, materialType: matName });
    }
  };

  return (
    <section id="pontos-de-coleta" className="py-12 sm:py-16 lg:py-20 bg-surface-card">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-ink-accent block mb-2">
              Pontos de Coleta
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink-heading tracking-tight">
              Seu próximo descarte começa aqui.
            </h2>
            <p className="text-sm sm:text-base text-ink-muted mt-2">
              {userCoords
                ? "Pontos ordenados por disponibilidade e proximidade da sua localização atual."
                : filters.locationQuery.trim()
                ? `Exibindo pontos de coleta para "${filters.locationQuery}".`
                : "Consulte os pontos disponíveis abaixo ou filtre por cidade/material."}
            </p>
          </div>

          <button
            onClick={onResetAll}
            type="button"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-accent hover:underline transition-colors self-start md:self-auto"
          >
            <span>Ver todos os pontos</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pb-6 mb-8 border-b border-edge-subtle">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink-muted uppercase tracking-wider mr-1">
            <Filter className="w-3.5 h-3.5" />
            <span>Filtros:</span>
          </div>

          <button
            type="button"
            onClick={() => onFilterChange({ ...filters, materialType: "all" })}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
              !filters.materialType || filters.materialType === "all"
                ? "bg-action-primary text-action-primaryFg border-edge-brand shadow-sm"
                : "bg-surface-muted hover:bg-surface-subtle text-ink-base border-edge-subtle"
            }`}
          >
            Todos os materiais
          </button>

          {DEMO_MATERIAL_CATEGORIES.slice(0, 4).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleMaterialChip(cat.name)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                filters.materialType === cat.name
                  ? "bg-action-primary text-action-primaryFg border-edge-brand shadow-sm"
                  : "bg-surface-muted hover:bg-surface-subtle text-ink-base border-edge-subtle"
              }`}
            >
              {cat.name}
            </button>
          ))}

          <button
            type="button"
            onClick={() => onFilterChange({ ...filters, onlyAvailable: !filters.onlyAvailable })}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 border transition-all ${
              filters.onlyAvailable
                ? "bg-action-primary text-action-primaryFg border-edge-brand shadow-sm"
                : "bg-surface-muted hover:bg-surface-subtle text-ink-base border-edge-subtle"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                filters.onlyAvailable ? "bg-action-primaryFg" : "bg-status-okFg"
              }`}
            />
            <span>Apenas com espaço disponível</span>
          </button>

          <button
            type="button"
            onClick={() => onFilterChange({ ...filters, onlyFree: !filters.onlyFree })}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
              filters.onlyFree
                ? "bg-action-primary text-action-primaryFg border-edge-brand shadow-sm"
                : "bg-surface-muted hover:bg-surface-subtle text-ink-base border-edge-subtle"
            }`}
          >
            Coleta gratuita
          </button>

          {(filters.materialType !== "all" ||
            filters.onlyAvailable ||
            filters.onlyFree ||
            filters.locationQuery.trim() !== "" ||
            userCoords !== null) && (
            <button
              type="button"
              onClick={onResetAll}
              className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-status-errFg bg-status-errBg border border-status-errBorder rounded-full transition-colors"
              title="Limpar todos os filtros"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpar filtros</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 flex flex-col gap-4">
            {isLoading ? (
              <div className="p-8 text-center text-ink-muted bg-surface-subtle rounded-3xl border border-edge-subtle">
                <div className="w-8 h-8 border-2 border-edge-brand border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm font-semibold">Localizando pontos compatíveis...</p>
              </div>
            ) : errorMessage ? (
              <div
                className="p-6 text-center bg-status-errBg rounded-3xl border border-status-errBorder text-status-errFg"
                role="alert"
              >
                <AlertCircle className="w-9 h-9 mx-auto mb-2" />
                <h3 className="text-base font-bold mb-1">Busca indisponível no momento</h3>
                <p className="text-xs leading-relaxed">{errorMessage}</p>
              </div>
            ) : points.length === 0 ? (
              <div className="p-8 text-center bg-surface-subtle rounded-3xl border border-edge-subtle">
                <AlertCircle className="w-10 h-10 text-ink-accent mx-auto mb-3" />
                <h3 className="text-base font-bold text-ink-base mb-1">
                  Nenhum ponto encontrado com esses filtros
                </h3>
                <p className="text-xs text-ink-muted mb-4 max-w-sm mx-auto">
                  Tente ampliar a localização ou remover filtros restritivos para encontrar outros
                  locais de descarte.
                </p>
                <button
                  type="button"
                  onClick={onResetAll}
                  className="px-4 py-2 text-xs font-bold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl transition-colors"
                >
                  Restaurar todos os pontos
                </button>
              </div>
            ) : (
              points.map((pt) => (
                <CollectionPointCard
                  key={pt.id}
                  point={pt}
                  isSelected={selectedPoint?.id === pt.id}
                  onSelect={(p) => setSelectedPoint(p)}
                  onOpenDetails={(p) => setModalPoint(p)}
                />
              ))
            )}
          </div>

          <div className="lg:col-span-7 lg:sticky lg:top-24">
            <CollectionMap
              points={points}
              selectedPoint={selectedPoint}
              onSelectPoint={(p) => {
                setSelectedPoint(p);
                setModalPoint(p);
              }}
              userCoords={userCoords}
            />
          </div>
        </div>
      </div>

      <CollectionPointDetailsModal
        point={modalPoint}
        onClose={() => setModalPoint(null)}
        onOpenDisposalForPoint={onOpenDisposalForPoint}
      />
    </section>
  );
};
