import React, { useState } from "react";
import { ChevronDown, MapPin, Search, X } from "lucide-react";
import { type GeoCoordinates } from "../../../shared/types/domain";
import { DEMO_MATERIAL_CATEGORIES } from "../../education/data/demoContent";
import { LocationPermissionModal } from "./LocationPermissionModal";

interface SearchBarProps {
  locationQuery: string;
  materialType: string;
  userCoords: GeoCoordinates | null;
  onSearch: (filters: { locationQuery: string; materialType: string }) => void;
  onLocateUser: (coords: GeoCoordinates) => void;
  onClearLocation: () => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  locationQuery,
  materialType,
  userCoords,
  onSearch,
  onLocateUser,
  onClearLocation,
}) => {
  const [draftQuery, setDraftQuery] = useState(locationQuery);
  const [draftMaterial, setDraftMaterial] = useState(materialType);
  const [isPermModalOpen, setIsPermModalOpen] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [geoFeedback, setGeoFeedback] = useState<string | null>(null);

  React.useEffect(() => {
    setDraftQuery(locationQuery);
  }, [locationQuery]);

  React.useEffect(() => {
    setDraftMaterial(materialType);
  }, [materialType]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch({ locationQuery: draftQuery, materialType: draftMaterial });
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
        "Geolocalização não é suportada pelo navegador. Utilize a busca manual por cidade ou bairro."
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
          "Não foi possível obter a localização exata. A busca manual continua disponível."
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mb-3.5">
          <div className="flex items-center px-4 py-3 bg-surface-subtle focus-within:ring-2 focus-within:ring-edge-brand rounded-2xl transition-all border border-edge-subtle">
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
                    ? "Opcional: filtrar por bairro"
                    : "Ex: João Pessoa, Bancários..."
                }
                className="w-full bg-transparent text-sm sm:text-base font-semibold text-ink-base placeholder:text-ink-subtle focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center px-4 py-3 bg-surface-subtle focus-within:ring-2 focus-within:ring-edge-brand rounded-2xl transition-all border border-edge-subtle">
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
                  value={draftMaterial}
                  onChange={(e) => setDraftMaterial(e.target.value)}
                  className="w-full bg-transparent text-sm sm:text-base font-semibold text-ink-base focus:outline-none appearance-none pr-8 cursor-pointer"
                >
                  <option value="all">Todos os resíduos eletrônicos</option>
                  {DEMO_MATERIAL_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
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

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 px-2 text-xs text-ink-muted">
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
                aria-label="Desativar ordenação por localização atual"
                className="rounded-full p-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>

        <span className="text-ink-subtle text-[11px]">
          Busca imparcial com respeito à sua privacidade (LGPD).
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
