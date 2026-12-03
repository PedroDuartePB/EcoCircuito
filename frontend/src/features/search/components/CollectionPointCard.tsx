import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ChevronRight,
  Clock,
  HelpCircle,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { type PublicCollectionPoint } from "../../../shared/types/domain";
import { formatCompactOperatingHours } from "../../../shared/utils/openingHours";

interface CollectionPointCardProps {
  point: PublicCollectionPoint;
  isSelected: boolean;
  onSelect: (point: PublicCollectionPoint) => void;
  onOpenDetails: (point: PublicCollectionPoint) => void;
}

export const CollectionPointCard: React.FC<CollectionPointCardProps> = ({
  point,
  isSelected,
  onSelect,
  onOpenDetails,
}) => {
  const renderCapacityBadge = () => {
    switch (point.capacityStatus) {
      case "AVAILABLE":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-status-okBg text-status-okFg border border-status-okBorder">
            <span className="w-2 h-2 rounded-full bg-status-okFg animate-pulse" />
            Disponível para receber
          </span>
        );
      case "NEAR_LIMIT":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-status-warnBg text-status-warnFg border border-status-warnBorder">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            Próximo do limite
          </span>
        );
      case "FULL":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-status-errBg text-status-errFg border border-status-errBorder">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            Lotado no momento
          </span>
        );
      case "NOT_INFORMED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-surface-muted text-ink-muted border border-edge-subtle">
            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
            Não informado
          </span>
        );
    }
  };

  const formattedUpdated = point.updatedAt
    ? point.updatedAt.split("-").reverse().join("/")
    : "Não informado";

  return (
    <div
      onClick={() => onSelect(point)}
      className={`group relative bg-surface-card rounded-3xl p-5 sm:p-6 transition-all duration-200 cursor-pointer border ${
        isSelected
          ? "border-edge-brand shadow-lg ring-2 ring-edge-brand/40"
          : "border-edge-subtle hover:border-edge-strong hover:shadow-md"
      }`}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(point);
        }
      }}
      aria-label={`Selecionar ponto de coleta ${point.name}`}
    >
      <div className="flex items-start justify-between gap-3 mb-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h3 className="text-base sm:text-lg font-bold text-ink-base group-hover:text-ink-accent transition-colors">
              {point.name}
            </h3>
            {point.verified && (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-bold text-status-okFg bg-status-okBg px-2 py-0.5 rounded-md border border-status-okBorder"
                title="Ponto validado com documentação regular"
              >
                <ShieldCheck className="w-3 h-3" />
                Verificado
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-ink-muted flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
            <span className="truncate max-w-[280px] sm:max-w-md">{point.address}</span>
          </p>
        </div>

        {point.distanceKm !== undefined ? (
          <span className="shrink-0 px-2.5 py-1 rounded-xl text-xs font-bold bg-surface-muted text-ink-base border border-edge-subtle">
            {point.distanceKm.toFixed(1).replace(".", ",")} km
          </span>
        ) : point.latitude === null || point.longitude === null ? (
          <span className="shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-surface-muted text-ink-muted border border-edge-subtle">
            Sem coordenadas
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5 text-xs text-ink-muted mb-3.5 font-medium">
        <Clock className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
        <span>{formatCompactOperatingHours(point.operatingHours)}</span>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-4">
        {point.acceptedMaterials.slice(0, 3).map((mat) => (
          <span
            key={mat}
            className="px-2.5 py-1 rounded-lg text-xs font-medium bg-surface-subtle text-ink-base border border-edge-subtle"
          >
            {mat}
          </span>
        ))}
        {point.acceptedMaterials.length > 3 && (
          <span className="px-2 py-1 rounded-lg text-xs font-semibold bg-surface-muted text-ink-base border border-edge-subtle">
            +{point.acceptedMaterials.length - 3}
          </span>
        )}
      </div>

      <div className="pt-3 border-t border-edge-subtle flex flex-wrap items-center justify-between gap-2.5">
        <div>{renderCapacityBadge()}</div>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetails(point);
          }}
          type="button"
          className="inline-flex items-center gap-1 text-xs font-bold text-ink-accent hover:underline transition-colors"
        >
          <span>Ver detalhes e rota</span>
          <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>

      <div className="mt-2 text-[10px] text-ink-muted flex items-center justify-between">
        <span>Atualizado: {formattedUpdated}</span>
        {point.receivingCost === "FREE" && (
          <span className="text-status-okFg font-semibold">Recebimento gratuito</span>
        )}
        {point.receivingCost === "PAID" && (
          <span className="text-status-warnFg font-semibold">Sujeito a taxa</span>
        )}
        {point.receivingCost === "NOT_INFORMED" && <span>Custo: não informado</span>}
      </div>
    </div>
  );
};
