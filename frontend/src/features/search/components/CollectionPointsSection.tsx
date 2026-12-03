import React, { useState } from "react";
import { AlertCircle, Filter, MapPinPlus, RotateCcw } from "lucide-react";
import {
  DEFAULT_REGION,
  getNextRadiusKm,
  SEARCH_RADIUS_OPTIONS,
} from "../../../shared/config/regionConfig";
import {
  type GeoCoordinates,
  type MaterialCatalogItem,
  type PointSearchFilters,
  type PublicCapacityStatus,
  type PublicCollectionPoint,
  type SearchCenterReference,
} from "../../../shared/types/domain";
import { CollectionMap } from "./CollectionMap";
import { CollectionPointCard } from "./CollectionPointCard";
import { CollectionPointDetailsModal } from "./CollectionPointDetailsModal";

interface CollectionPointsSectionProps {
  points: PublicCollectionPoint[];
  totalResults: number;
  materials: MaterialCatalogItem[];
  searchCenter: SearchCenterReference;
  activeRegionId?: string;
  isLoading: boolean;
  errorMessage: string | null;
  filters: PointSearchFilters;
  onFilterChange: (filters: PointSearchFilters) => void;
  onSearchInJoaoPessoa?: () => void;
  onResetAll: () => void;
  onOpenSuggestionModal: () => void;
  userCoords: GeoCoordinates | null;
  onOpenDisposalForPoint?: (point: PublicCollectionPoint) => void;
}

export const CollectionPointsSection: React.FC<CollectionPointsSectionProps> = ({
  points,
  totalResults,
  materials,
  searchCenter,
  activeRegionId,
  isLoading,
  errorMessage,
  filters,
  onFilterChange,
  onSearchInJoaoPessoa,
  onResetAll,
  onOpenSuggestionModal,
  userCoords,
  onOpenDisposalForPoint,
}) => {
  const [selectedPoint, setSelectedPoint] = useState<PublicCollectionPoint | null>(null);
  const [modalPoint, setModalPoint] = useState<PublicCollectionPoint | null>(null);

  const resolvedSelectedPoint = selectedPoint
    ? points.find((item) => item.id === selectedPoint.id) ?? selectedPoint
    : null;
  const resolvedModalPoint = modalPoint
    ? points.find((item) => item.id === modalPoint.id) ?? modalPoint
    : null;

  const activeRadius = filters.radiusKm ?? DEFAULT_REGION.defaultRadiusKm;
  const nextRadiusKm = getNextRadiusKm(activeRadius);
  const activeAvailability = filters.availability ?? "ALL";

  const handleMaterialChip = (mat: MaterialCatalogItem) => {
    if (filters.materialId === mat.id) {
      onFilterChange({ ...filters, materialId: undefined, materialType: "all" });
    } else {
      onFilterChange({ ...filters, materialId: mat.id, materialType: mat.name });
    }
  };

  const hasCustomFilters = Boolean(
    filters.materialId ||
      filters.onlyAvailable ||
      filters.onlyFree ||
      (filters.availability && filters.availability !== "ALL") ||
      filters.locationQuery.trim() !== "" ||
      activeRadius !== DEFAULT_REGION.defaultRadiusKm ||
      userCoords !== null ||
      !searchCenter.isDefaultRegion
  );

  return (
    <section id="pontos-de-coleta" className="py-12 sm:py-16 lg:py-20 bg-surface-card">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-ink-accent block mb-2">
              Pontos de Coleta Verificados
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink-heading tracking-tight">
              Seu próximo descarte começa aqui.
            </h2>
            <p className="text-sm sm:text-base text-ink-muted mt-2">
              {userCoords
                ? `Buscando num raio de ${activeRadius} km a partir da sua localização atual (${totalResults} ponto(s) verificado(s)).`
                : filters.locationQuery.trim()
                  ? `Buscando "${filters.locationQuery}" num raio de ${activeRadius} km de ${searchCenter.label} (${totalResults} resultado(s)).`
                  : `Buscando num raio de ${activeRadius} km a partir de ${searchCenter.label} (${totalResults} ponto(s) verificado(s), ordenado por distância).`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenSuggestionModal}
              className="px-4 py-2.5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg text-xs sm:text-sm font-bold shadow-sm inline-flex items-center gap-2"
            >
              <MapPinPlus className="w-4 h-4 shrink-0" />
              <span>Sugerir um ponto de coleta</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pb-6 mb-8 border-b border-edge-subtle">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink-muted uppercase tracking-wider mr-1">
            <Filter className="w-3.5 h-3.5" />
            <span>Filtros:</span>
          </div>

          <button
            type="button"
            onClick={() =>
              onFilterChange({ ...filters, materialId: undefined, materialType: "all" })
            }
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
              !filters.materialId
                ? "bg-action-primary text-action-primaryFg border-edge-brand shadow-sm"
                : "bg-surface-muted hover:bg-surface-subtle text-ink-base border-edge-subtle"
            }`}
          >
            Todos os materiais
          </button>

          {materials.slice(0, 5).map((mat) => (
            <button
              key={mat.id}
              type="button"
              onClick={() => handleMaterialChip(mat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                filters.materialId === mat.id
                  ? "bg-action-primary text-action-primaryFg border-edge-brand shadow-sm"
                  : "bg-surface-muted hover:bg-surface-subtle text-ink-base border-edge-subtle"
              }`}
            >
              {mat.name}
            </button>
          ))}

          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-base px-2">
            <span>Raio:</span>
            <select
              aria-label="Filtrar por raio de distância"
              value={activeRadius}
              onChange={(e) =>
                onFilterChange({ ...filters, radiusKm: Number(e.target.value) })
              }
              className="px-2.5 py-1 rounded-full bg-surface-muted border border-edge-subtle text-xs font-bold text-ink-base"
            >
              {SEARCH_RADIUS_OPTIONS.map((km) => (
                <option key={km} value={km}>
                  {km} km
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-base px-2">
            <span>Disponibilidade:</span>
            <select
              aria-label="Filtrar por disponibilidade"
              value={activeAvailability}
              onChange={(e) =>
                onFilterChange({
                  ...filters,
                  availability: e.target.value as PublicCapacityStatus | "ALL",
                })
              }
              className="px-2.5 py-1 rounded-full bg-surface-muted border border-edge-subtle text-xs font-bold text-ink-base"
            >
              <option value="ALL">Todas</option>
              <option value="AVAILABLE">Disponível</option>
              <option value="NEAR_LIMIT">Quase cheio</option>
              <option value="FULL">Lotado</option>
              <option value="NOT_INFORMED">Não informado</option>
            </select>
          </label>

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

          {hasCustomFilters && (
            <button
              type="button"
              onClick={onResetAll}
              className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-status-errFg bg-status-errBg border border-status-errBorder rounded-full transition-colors"
              title="Restaurar busca padrão em Rio Tinto"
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
                <p className="text-sm font-semibold">
                  Consultando pontos verificados próximos de {searchCenter.label}...
                </p>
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
              <div className="p-8 text-center bg-surface-subtle rounded-3xl border border-edge-subtle space-y-3">
                <AlertCircle className="w-10 h-10 text-ink-accent mx-auto" />
                <h3 className="text-base font-bold text-ink-base">
                  Nenhum ponto de coleta verificado encontrado nesta região. Você pode ampliar a
                  busca ou procurar em João Pessoa.
                </h3>
                <p className="text-xs text-ink-muted max-w-sm mx-auto leading-relaxed">
                  {nextRadiusKm === null
                    ? "O raio máximo de 100 km já foi atingido para esta localização sem pontos verificados cadastrados na plataforma. Isso não descarta a existência de locais ainda não cadastrados."
                    : "Você também pode selecionar outra cidade ou sugerir um ponto de coleta conhecido que ainda não esteja na plataforma."}
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {onSearchInJoaoPessoa && activeRegionId !== "joao-pessoa" && (
                    <button
                      type="button"
                      onClick={onSearchInJoaoPessoa}
                      className="px-4 py-2 text-xs font-bold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl transition-colors shadow-sm"
                    >
                      Buscar pontos em João Pessoa
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={nextRadiusKm === null}
                    aria-disabled={nextRadiusKm === null}
                    onClick={() => {
                      if (nextRadiusKm !== null) {
                        onFilterChange({ ...filters, radiusKm: nextRadiusKm });
                      }
                    }}
                    className="px-4 py-2 text-xs font-bold text-ink-base bg-surface-card border border-edge-strong rounded-xl hover:bg-surface-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {nextRadiusKm !== null
                      ? `Ampliar o raio (para ${nextRadiusKm} km)`
                      : "Ampliar o raio (máximo 100 km atingido)"}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSuggestionModal}
                    className="px-4 py-2 text-xs font-bold text-ink-accent bg-surface-card border border-edge-brand rounded-xl hover:bg-surface-muted transition-colors"
                  >
                    Sugerir um ponto de coleta
                  </button>
                  {hasCustomFilters && (
                    <button
                      type="button"
                      onClick={onResetAll}
                      className="px-4 py-2 text-xs font-bold text-ink-base bg-surface-muted border border-edge-subtle rounded-xl transition-colors"
                    >
                      Voltar para Rio Tinto (30 km)
                    </button>
                  )}
                </div>
              </div>
            ) : (
              points.map((pt) => (
                <CollectionPointCard
                  key={pt.id}
                  point={pt}
                  isSelected={resolvedSelectedPoint?.id === pt.id}
                  onSelect={(p) => setSelectedPoint(p)}
                  onOpenDetails={(p) => setModalPoint(p)}
                />
              ))
            )}
          </div>

          <div className="lg:col-span-7 lg:sticky lg:top-24">
            <CollectionMap
              points={points}
              selectedPoint={resolvedSelectedPoint}
              onSelectPoint={(p) => {
                setSelectedPoint(p);
                setModalPoint(p);
              }}
              userCoords={userCoords}
              searchCenter={searchCenter}
            />
          </div>
        </div>
      </div>

      <CollectionPointDetailsModal
        point={resolvedModalPoint}
        onClose={() => setModalPoint(null)}
        onOpenDisposalForPoint={onOpenDisposalForPoint}
      />
    </section>
  );
};
