import React, { useState } from "react";
import { ChevronDown, MapPin, Search, X } from "lucide-react";
import {
  DEFAULT_REGION,
  REGIONAL_PRESET_CENTERS,
  type RegionalPresetCenter,
  SEARCH_RADIUS_OPTIONS,
} from "../../../shared/config/regionConfig";
import {
  type GeoCoordinates,
  type MaterialCatalogItem,
} from "../../../shared/types/domain";
import { LocationPermissionModal } from "./LocationPermissionModal";

interface SearchBarProps {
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

export const SearchBar: React.FC<SearchBarProps> = ({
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
  const [draftQuery, setDraftQuery] = useState(locationQuery);
  const [draftMaterialId, setDraftMaterialId] = useState(materialId);
  const [draftRadiusKm, setDraftRadiusKm] = useState(radiusKm);
  const [isPermModalOpen, setIsPermModalOpen] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [geoFeedback, setGeoFeedback] = useState<string | null>(null);

  React.useEffect(() => {
    setDraftQuery(locationQuery);
  }, [locationQuery]);

  React.useEffect(() => {
    setDraftMaterialId(materialId);
  }, [materialId]);

  React.useEffect(() => {
    setDraftRadiusKm(radiusKm);
  }, [radiusKm]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch({
      locationQuery: draftQuery,
      materialId: draftMaterialId,
      radiusKm: draftRadiusKm,
    });
    const target = document.getElementById("pontos-de-coleta");
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ behavior: "smooth" });
    }
  };

  const handleConfirmLocation = () => {
    setIsPermModalOpen(false);
    setGeoFeedback(null);

    if (!navigator.geolocation) {
      setGeoFeedback(
        "Geolocalização não é suportada pelo navegador. A busca continua centrada em Rio Tinto–PB."
      );
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        setDraftQuery("");
        setGeoFeedback("Localização aplicada apenas em memória para ordenar os pontos próximos.");
        onLocateUser({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      () => {
        setIsLocating(false);
        setGeoFeedback(
          "Permissão negada ou localização indisponível. Mantendo Rio Tinto–PB como referência inicial."
        );
      },
      { timeout: 8000, enableHighAccuracy: true }
    );
  };

  return (
    <div className="w-full">
      <form
        onSubmit={handleSubmit}
        className="bg-surface-card rounded-3xl p-4 sm:p-5 shadow-xl shadow-slate-900/5 border border-edge-subtle transition-all"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 mb-3.5">
          <div className="md:col-span-5 flex items-center px-4 py-3 bg-surface-subtle focus-within:ring-2 focus-within:ring-edge-brand rounded-2xl transition-all border border-edge-subtle">
            <MapPin className="w-5 h-5 text-ink-accent shrink-0 mr-3" />
            <div className="w-full min-w-0">
              <label
                htmlFor="search-location"
                className="block text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-0.5 whitespace-nowrap overflow-hidden text-ellipsis"
              >
                Cidade ou bairro
              </label>
              <input
                id="search-location"
                type="text"
                value={draftQuery}
                onChange={(e) => setDraftQuery(e.target.value)}
                placeholder={
                  userCoords
                    ? "Opcional: filtrar por cidade ou nome"
                    : "Ex: Rio Tinto, Mamanguape, Centro..."
                }
                className="w-full bg-transparent text-sm sm:text-base font-semibold text-ink-base placeholder:text-ink-subtle focus:outline-none"
              />
            </div>
          </div>

          <div className="md:col-span-4 flex items-center px-4 py-3 bg-surface-subtle focus-within:ring-2 focus-within:ring-edge-brand rounded-2xl transition-all border border-edge-subtle">
            <div className="w-full min-w-0">
              <label
                htmlFor="search-material"
                className="block text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-0.5 whitespace-nowrap overflow-hidden text-ellipsis"
              >
                Tipo de item
              </label>
              <div className="relative">
                <select
                  id="search-material"
                  value={draftMaterialId}
                  onChange={(e) => setDraftMaterialId(e.target.value)}
                  className="w-full bg-transparent text-sm sm:text-base font-semibold text-ink-base focus:outline-none appearance-none pr-8 cursor-pointer"
                >
                  <option value="all">Todos os resíduos eletrônicos</option>
                  {materials.map((mat) => (
                    <option key={mat.id} value={mat.id}>
                      {mat.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-ink-muted pointer-events-none absolute right-0 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>

          <div className="md:col-span-3 flex items-center px-4 py-3 bg-surface-subtle focus-within:ring-2 focus-within:ring-edge-brand rounded-2xl transition-all border border-edge-subtle">
            <div className="w-full min-w-0">
              <label
                htmlFor="search-radius"
                className="block text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-0.5 whitespace-nowrap overflow-hidden text-ellipsis"
              >
                Raio (km)
              </label>
              <div className="relative">
                <select
                  id="search-radius"
                  value={draftRadiusKm}
                  onChange={(e) => setDraftRadiusKm(Number(e.target.value))}
                  className="w-full bg-transparent text-sm sm:text-base font-semibold text-ink-base focus:outline-none appearance-none pr-8 cursor-pointer"
                >
                  {SEARCH_RADIUS_OPTIONS.map((km) => (
                    <option key={km} value={km}>
                      Até {km} km
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-ink-muted pointer-events-none absolute right-0 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="w-full px-6 py-3.5 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm sm:text-base rounded-2xl shadow-md transition-all flex items-center justify-center gap-2.5"
        >
          <Search className="w-5 h-5 shrink-0" />
          <span>Buscar pontos de coleta</span>
        </button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 px-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mr-1">
          Região base:
        </span>
        {REGIONAL_PRESET_CENTERS.map((preset) => {
          const isSelected = !userCoords && activeRegion?.id === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setGeoFeedback(null);
                onSelectRegionPreset(preset);
              }}
              aria-pressed={isSelected}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                isSelected
                  ? "bg-action-primary text-action-primaryFg border-edge-brand"
                  : "bg-surface-card text-ink-base border-edge-subtle hover:bg-surface-muted"
              }`}
            >
              {preset.city}
            </button>
          );
        })}
        {!userCoords && activeRegion?.id === "joao-pessoa" && (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold border bg-action-primary text-action-primaryFg border-edge-brand">
            João Pessoa
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-2 text-xs text-ink-muted">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPermModalOpen(true)}
            className="inline-flex items-center gap-1.5 font-semibold text-ink-accent hover:underline transition-colors rounded px-1 py-0.5"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{isLocating ? "Obtendo localização..." : "Usar sua localização atual"}</span>
          </button>

          {userCoords && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-status-okBg text-status-okFg border border-status-okBorder font-semibold">
              <span>Ordenando por distância (GPS ativo)</span>
              <button
                type="button"
                onClick={() => {
                  setGeoFeedback(null);
                  onClearLocation();
                }}
                aria-label={`Desativar localização atual e voltar para ${DEFAULT_REGION.name}`}
                className="rounded-full p-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>

        <span className="text-ink-subtle text-[11px]">
          Origem padrão: {DEFAULT_REGION.name} · Privacidade garantida (LGPD).
        </span>
      </div>

      {geoFeedback && (
        <p className="mt-2 px-2 text-xs font-medium text-ink-base" role="status" aria-live="polite">
          {geoFeedback}
        </p>
      )}

      <LocationPermissionModal
        isOpen={isPermModalOpen}
        onClose={() => setIsPermModalOpen(false)}
        onConfirm={handleConfirmLocation}
      />
    </div>
  );
};
