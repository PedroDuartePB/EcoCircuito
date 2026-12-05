import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { DEFAULT_REGION } from "../../../shared/config/regionConfig";
import {
  type GeoCoordinates,
  type PublicCapacityStatus,
  type PublicCollectionPoint,
  type SearchCenterReference,
} from "../../../shared/types/domain";
import { formatCompactOperatingHours } from "../../../shared/utils/openingHours";

interface CollectionMapProps {
  points: PublicCollectionPoint[];
  selectedPoint: PublicCollectionPoint | null;
  onSelectPoint: (point: PublicCollectionPoint) => void;
  userCoords?: GeoCoordinates | null;
  searchCenter?: SearchCenterReference | null;
}

const TILE_URL =
  import.meta.env.VITE_TILE_PROVIDER_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  import.meta.env.VITE_TILE_PROVIDER_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

function buildSafePopupElement(point: PublicCollectionPoint): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "p-1.5 text-ink-base";

  const title = document.createElement("strong");
  title.className = "text-sm font-bold block text-ink-heading";
  title.textContent = point.name;

  const address = document.createElement("span");
  address.className = "text-xs text-ink-muted block mt-0.5";
  address.textContent = `${point.address} — ${point.city}/${point.state}`;

  const statusLine = document.createElement("span");
  statusLine.className = "text-xs font-semibold block mt-1.5";
  const statusMap: Record<PublicCapacityStatus, { text: string; colorClass: string }> = {
    AVAILABLE: { text: "Disponível", colorClass: "text-status-okFg" },
    NEAR_LIMIT: { text: "Próximo do Limite", colorClass: "text-status-warnFg" },
    FULL: { text: "Ponto Lotado", colorClass: "text-status-errFg" },
    NOT_INFORMED: { text: "Não informado", colorClass: "text-ink-muted" },
  };
  const info = statusMap[point.capacityStatus];
  statusLine.classList.add(info.colorClass);
  statusLine.textContent =
    point.distanceKm !== undefined
      ? `${info.text} · ${point.distanceKm.toFixed(1).replace(".", ",")} km`
      : info.text;

  const hoursLine = document.createElement("span");
  hoursLine.className = "text-[11px] text-ink-muted block mt-1";
  hoursLine.textContent = formatCompactOperatingHours(point.operatingHours);

  wrapper.append(title, address, hoursLine, statusLine);
  return wrapper;
}

function buildSafeReferencePopupElement(textLabel: string): HTMLElement {
  const label = document.createElement("strong");
  label.textContent = textLabel;
  return label;
}

export const CollectionMap: React.FC<CollectionMapProps> = ({
  points,
  selectedPoint,
  onSelectPoint,
  userCoords,
  searchCenter,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});
  const userMarkerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [DEFAULT_REGION.latitude, DEFAULT_REGION.longitude],
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer(TILE_URL, {
      maxZoom: 19,
      attribution: TILE_ATTRIBUTION,
    }).addTo(map);

    L.control.zoom({ position: "bottomright" }).addTo(map);
    mapInstanceRef.current = map;

    return () => {
      Object.values(markersRef.current).forEach((m) => m.remove());
      markersRef.current = {};
      if (userMarkerRef.current) {
        userMarkerRef.current.remove();
        userMarkerRef.current = null;
      }
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    Object.values(markersRef.current).forEach((m) => m.remove());
    markersRef.current = {};

    if (userMarkerRef.current) {
      userMarkerRef.current.remove();
      userMarkerRef.current = null;
    }

    const createCustomIcon = (
      index: number,
      isSelected: boolean,
      status: PublicCapacityStatus
    ) => {
      let bgClass = "bg-eco-800 text-white";
      let ringClass = "ring-2 ring-white shadow-md";

      if (status === "NEAR_LIMIT") {
        bgClass = "bg-amber-600 text-white";
      } else if (status === "FULL") {
        bgClass = "bg-rose-600 text-white";
      } else if (status === "NOT_INFORMED") {
        bgClass = "bg-slate-600 text-white";
      }

      if (isSelected) {
        ringClass = "ring-4 ring-eco-400 scale-125 shadow-xl";
      }

      const safeNumber = (index + 1).toString().padStart(2, "0");

      return L.divIcon({
        className: "custom-leaflet-marker",
        html: `
          <div class="relative flex items-center justify-center transform transition-transform cursor-pointer">
            <div class="w-9 h-9 rounded-full ${bgClass} ${ringClass} flex items-center justify-center font-extrabold text-xs">
              ${safeNumber}
            </div>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -32],
      });
    };

    const refLat = userCoords?.latitude ?? searchCenter?.latitude ?? DEFAULT_REGION.latitude;
    const refLon = userCoords?.longitude ?? searchCenter?.longitude ?? DEFAULT_REGION.longitude;
    const refPopupLabel = userCoords
      ? "Sua localização aproximada (apenas nesta consulta)"
      : `Centro de busca: ${searchCenter?.label || DEFAULT_REGION.name}`;

    const refIcon = L.divIcon({
      className: "custom-user-marker",
      html: `
        <div class="relative flex items-center justify-center">
          <div class="w-4 h-4 rounded-full bg-blue-600 ring-4 ring-blue-300 shadow-md"></div>
        </div>
      `,
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    });

    userMarkerRef.current = L.marker([refLat, refLon], { icon: refIcon })
      .addTo(map)
      .bindPopup(buildSafeReferencePopupElement(refPopupLabel));

    const validPoints = points.filter(
      (pt): pt is PublicCollectionPoint & { latitude: number; longitude: number } =>
        pt.latitude !== null &&
        pt.longitude !== null &&
        Number.isFinite(pt.latitude) &&
        Number.isFinite(pt.longitude)
    );

    const group = L.featureGroup();
    validPoints.forEach((pt, idx) => {
      const isSelected = selectedPoint?.id === pt.id;
      const marker = L.marker([pt.latitude, pt.longitude], {
        icon: createCustomIcon(idx, isSelected, pt.capacityStatus),
      });

      marker.bindPopup(buildSafePopupElement(pt));
      marker.on("click", () => {
        onSelectPoint(pt);
      });

      marker.addTo(map);
      markersRef.current[pt.id] = marker;
      group.addLayer(marker);
    });

    if (validPoints.length > 0) {
      if (
        selectedPoint &&
        selectedPoint.latitude !== null &&
        selectedPoint.longitude !== null &&
        markersRef.current[selectedPoint.id]
      ) {
        map.setView([selectedPoint.latitude, selectedPoint.longitude], 14, { animate: true });
        markersRef.current[selectedPoint.id].openPopup();
      } else {
        map.fitBounds(group.getBounds().pad(0.15));
      }
    } else {
      map.setView([refLat, refLon], 12);
    }
  }, [points, selectedPoint, userCoords, searchCenter, onSelectPoint]);

  return (
    <div className="relative w-full h-[380px] sm:h-[460px] lg:h-[580px] rounded-3xl overflow-hidden shadow-sm border border-edge-subtle bg-surface-muted">
      <div
        ref={mapContainerRef}
        className="w-full h-full"
        aria-label="Mapa interativo dos pontos de coleta"
      />

      <div className="absolute top-4 left-4 z-20 flex flex-wrap gap-2 pointer-events-none">
        <span className="px-3 py-1 rounded-full text-xs font-bold bg-surface-card/95 text-ink-base shadow-sm border border-edge-subtle flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-status-okFg" />
          Disponível
        </span>
        <span className="px-3 py-1 rounded-full text-xs font-bold bg-surface-card/95 text-ink-base shadow-sm border border-edge-subtle flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-status-warnFg" />
          Quase cheio
        </span>
        <span className="px-3 py-1 rounded-full text-xs font-bold bg-surface-card/95 text-ink-base shadow-sm border border-edge-subtle flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-status-errFg" />
          Lotado
        </span>
      </div>

      <div className="absolute bottom-8 left-3 right-3 sm:right-auto z-20 pointer-events-none">
        <div className="bg-surface-card/95 backdrop-blur-sm px-3 py-1.5 rounded-xl text-[10px] text-ink-muted border border-edge-subtle shadow-sm max-w-sm">
          Ordenação imparcial por distância em linha reta (PostGIS) a partir da região selecionada.
        </div>
      </div>
    </div>
  );
};
