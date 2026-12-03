import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Check,
  Clock,
  ExternalLink,
  HelpCircle,
  Info,
  MapPin,
  Navigation,
  Phone,
  ShieldCheck,
  X,
} from "lucide-react";
import { AccessibleModal } from "../../../shared/accessibility/AccessibleModal";
import { type PublicCollectionPoint } from "../../../shared/types/domain";
import {
  formatCompactOperatingHours,
  getWeeklyDayRows,
  HOLIDAY_VARIATION_NOTICE,
} from "../../../shared/utils/openingHours";

interface CollectionPointDetailsModalProps {
  point: PublicCollectionPoint | null;
  onClose: () => void;
  onOpenDisposalForPoint?: (point: PublicCollectionPoint) => void;
}

export const CollectionPointDetailsModal: React.FC<CollectionPointDetailsModalProps> = ({
  point,
  onClose,
  onOpenDisposalForPoint,
}) => {
  if (!point) return null;

  const hasValidCoordinates =
    point.latitude !== null &&
    point.longitude !== null &&
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude);

  const directionsUrl = hasValidCoordinates
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
        `${point.latitude},${point.longitude}`
      )}`
    : null;

  const formattedUpdated = point.updatedAt
    ? point.updatedAt.split("-").reverse().join("/")
    : "Não informado";

  const costLabel =
    point.receivingCost === "FREE"
      ? "Gratuito para a população"
      : point.receivingCost === "PAID"
      ? point.costDescription || "Sujeito a cobrança (consultar condições)"
      : "Não informado";

  const weeklyRows = getWeeklyDayRows(point.operatingHours.weeklyHours);
  const compactHoursLabel = formatCompactOperatingHours(point.operatingHours);

  return (
    <AccessibleModal isOpen={Boolean(point)} onClose={onClose} titleId="point-details-title">
      <button
        type="button"
        onClick={onClose}
        className="absolute top-5 right-5 p-2 rounded-full text-ink-muted hover:text-ink-base hover:bg-surface-muted transition-colors"
        aria-label="Fechar detalhes do ponto"
      >
        <X className="w-6 h-6" />
      </button>

      <div className="pr-10 mb-6">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-surface-brandSoft text-ink-accent border border-edge-brand">
            Ponto de Coleta
          </span>
          {point.verified ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-status-okBg text-status-okFg border border-status-okBorder">
              <ShieldCheck className="w-3.5 h-3.5" />
              Estabelecimento Verificado
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-surface-muted text-ink-muted border border-edge-subtle">
              Verificação não informada
            </span>
          )}
          {point.distanceKm !== undefined && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-surface-muted text-ink-base border border-edge-subtle">
              A {point.distanceKm.toFixed(1).replace(".", ",")} km (linha reta)
            </span>
          )}
        </div>

        <h2 id="point-details-title" className="text-2xl sm:text-3xl font-extrabold text-ink-heading">
          {point.name}
        </h2>
        <p className="text-sm text-ink-muted mt-1 flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-ink-accent shrink-0" />
          <span>
            {point.address} — {point.neighborhood}, {point.city} - {point.state}
          </span>
        </p>
      </div>

      <div className="mb-6 p-4 rounded-2xl bg-surface-subtle border border-edge-subtle">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {point.capacityStatus === "AVAILABLE" ? (
              <div className="w-3 h-3 rounded-full bg-status-okFg animate-pulse" />
            ) : point.capacityStatus === "NEAR_LIMIT" ? (
              <AlertTriangle className="w-5 h-5 text-status-warnFg shrink-0" />
            ) : point.capacityStatus === "FULL" ? (
              <AlertCircle className="w-5 h-5 text-status-errFg shrink-0" />
            ) : (
              <HelpCircle className="w-5 h-5 text-ink-muted shrink-0" />
            )}
            <div>
              <div className="text-sm font-bold text-ink-base">
                {point.capacityStatus === "AVAILABLE" && "Disponível para receber novos descartes"}
                {point.capacityStatus === "NEAR_LIMIT" && "Próximo do limite de armazenamento"}
                {point.capacityStatus === "FULL" && "Ponto com capacidade lotada no momento"}
                {point.capacityStatus === "NOT_INFORMED" && "Disponibilidade não informada"}
              </div>
              <div className="text-xs text-ink-muted">
                {point.capacityStatus === "FULL"
                  ? "Recomendamos utilizar outros ecopontos disponíveis para evitar perda de viagem."
                  : "Exibição apenas por faixa de disponibilidade, protegendo dados operacionais do ponto."}
              </div>
            </div>
          </div>
          <span className="text-[11px] text-ink-muted shrink-0">
            Atualizado: {formattedUpdated}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div className="space-y-3.5 text-sm">
          <div>
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider block mb-1">
              Horário de Atendimento
            </span>
            <div className="flex items-start gap-2 text-ink-base">
              <Clock className="w-4 h-4 text-ink-accent shrink-0 mt-0.5" />
              <div className="w-full space-y-1">
                {weeklyRows ? (
                  <ul className="space-y-1 text-xs sm:text-sm" aria-label="Horários por dia da semana">
                    {weeklyRows.map((row) => (
                      <li key={row.day} className="flex items-baseline justify-between gap-3">
                        <span className="font-semibold text-ink-base">{row.label}</span>
                        <span className="text-ink-muted text-right">{row.text}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <>
                    <p className="font-semibold">{compactHoursLabel}</p>
                    {point.operatingHours.saturday && (
                      <p className="text-ink-muted">{point.operatingHours.saturday}</p>
                    )}
                    {point.operatingHours.sunday && (
                      <p className="text-ink-muted">{point.operatingHours.sunday}</p>
                    )}
                  </>
                )}
                <p className="text-ink-muted text-xs pt-0.5">{HOLIDAY_VARIATION_NOTICE}</p>
              </div>
            </div>
          </div>

          <div>
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider block mb-1">
              Contato
            </span>
            <div className="flex items-center gap-2 text-ink-base">
              <Phone className="w-4 h-4 text-ink-accent shrink-0" />
              <span className="font-semibold">{point.phone || "Não informado"}</span>
            </div>
          </div>

          <div>
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider block mb-1">
              Custos de Recebimento
            </span>
            <p className="font-semibold text-status-okFg">{costLabel}</p>
          </div>
        </div>

        <div className="space-y-3.5 text-sm">
          <div>
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider block mb-1">
              Condições de Recebimento
            </span>
            <p className="text-ink-base bg-surface-subtle p-3 rounded-xl border border-edge-subtle leading-relaxed text-xs">
              {point.receivingConditions || "Não informado"}
            </p>
          </div>

          <div>
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider block mb-1">
              Responsável pelo Ponto
            </span>
            <p className="font-semibold text-ink-base text-xs">
              {point.responsibleName || "Não informado"}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div className="p-4 rounded-2xl bg-status-okBg border border-status-okBorder">
          <h4 className="text-xs font-bold text-status-okFg uppercase tracking-wider flex items-center gap-1.5 mb-3">
            <Check className="w-4 h-4 stroke-[3]" />
            Materiais Aceitos
          </h4>
          {point.acceptedMaterials.length > 0 ? (
            <ul className="space-y-1.5 text-xs text-status-okFg font-medium">
              {point.acceptedMaterials.map((mat) => (
                <li key={mat} className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-status-okFg" />
                  <span>{mat}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-status-okFg">Não informado</p>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-status-errBg border border-status-errBorder">
          <h4 className="text-xs font-bold text-status-errFg uppercase tracking-wider flex items-center gap-1.5 mb-3">
            <Ban className="w-4 h-4" />
            Materiais NÃO Aceitos
          </h4>
          {point.rejectedMaterials.length > 0 ? (
            <ul className="space-y-1.5 text-xs text-status-errFg font-medium">
              {point.rejectedMaterials.map((mat) => (
                <li key={mat} className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-status-errFg" />
                  <span>{mat}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-status-errFg">Não informado</p>
          )}
        </div>
      </div>

      {point.servicesOffered.length > 0 && (
        <div className="mb-6">
          <span className="text-xs font-bold text-ink-muted uppercase tracking-wider block mb-2">
            Serviços Oferecidos
          </span>
          <div className="flex flex-wrap gap-2">
            {point.servicesOffered.map((srv) => (
              <span
                key={srv}
                className="px-3 py-1 rounded-xl text-xs font-semibold bg-surface-muted text-ink-base border border-edge-subtle"
              >
                {srv}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="pt-4 border-t border-edge-subtle flex flex-col sm:flex-row gap-3">
        {directionsUrl ? (
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 py-3 px-4 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm rounded-xl shadow-sm transition-all flex items-center justify-center gap-2"
          >
            <Navigation className="w-4 h-4" />
            <span>Ver rota no mapa (GPS externo)</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80" />
          </a>
        ) : (
          <span className="flex-1 py-3 px-4 bg-surface-muted text-ink-muted border border-edge-subtle font-semibold text-xs rounded-xl flex items-center justify-center gap-2">
            <MapPin className="w-4 h-4" />
            <span>Coordenadas geográficas ainda não confirmadas para rota externa.</span>
          </span>
        )}

        {onOpenDisposalForPoint && (
          <button
            onClick={() => {
              onClose();
              onOpenDisposalForPoint(point);
            }}
            type="button"
            className="py-3 px-4 bg-status-okBg text-status-okFg border border-status-okBorder font-bold text-sm rounded-xl transition-colors"
          >
            Registrar descarte neste ponto
          </button>
        )}

        <button
          onClick={onClose}
          type="button"
          className="py-3 px-4 text-ink-base bg-surface-muted hover:bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold transition-colors"
        >
          Fechar
        </button>
      </div>

      <div className="mt-4 flex items-center gap-1.5 text-[11px] text-ink-muted">
        <Info className="w-3.5 h-3.5 shrink-0" />
        <span>
          {point.demonstrationOnly
            ? "Dados fictícios de demonstração — não representam um ponto real em operação."
            : "Informações mantidas pelo responsável pelo ponto. Dados ausentes não são presumidos."}
        </span>
      </div>
    </AccessibleModal>
  );
};
