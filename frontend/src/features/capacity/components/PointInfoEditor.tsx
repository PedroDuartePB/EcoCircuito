import React from "react";
import { AlertTriangle, MapPin } from "lucide-react";
import { type AdminPointOverview, type ReceivingCostStatus } from "../../../shared/types/domain";
import {
  detectGeoAddressInconsistency,
  normalizeGeoText,
} from "../../../shared/utils/geoConsistency";

export interface PointInfoDraft {
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  receivingCost: ReceivingCostStatus;
  receivingCostDetails: string;
  confirmLocationConsistency: boolean;
}

interface PointInfoEditorProps {
  point: AdminPointOverview;
  draft: PointInfoDraft;
  isSaving: boolean;
  onChange: (next: PointInfoDraft) => void;
  onOpenLocationEditor: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const PointInfoEditor: React.FC<PointInfoEditorProps> = ({
  point,
  draft,
  isSaving,
  onChange,
  onOpenLocationEditor,
  onSubmit,
}) => {
  const hasCoordinates = point.latitude !== null && point.longitude !== null;
  const addressChanged =
    normalizeGeoText(draft.address) !== normalizeGeoText(point.address) ||
    normalizeGeoText(draft.neighborhood) !== normalizeGeoText(point.neighborhood) ||
    normalizeGeoText(draft.city) !== normalizeGeoText(point.city) ||
    draft.state.trim().toUpperCase() !== point.state.trim().toUpperCase();

  const liveInconsistency = detectGeoAddressInconsistency({
    city: draft.city,
    state: draft.state,
    latitude: point.latitude,
    longitude: point.longitude,
  });

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-busy={isSaving}
      className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="text-xs font-extrabold uppercase tracking-wider text-ink-heading">
          Editar informações cadastrais do ponto
        </h5>
        <span className="text-[11px] text-ink-muted">
          Status ({point.publication_status}), coordenadas, horários e capacidades não são alterados por este formulário.
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="sm:col-span-2 lg:col-span-1">
          <label
            htmlFor={`adm-info-name-${point.id}`}
            className="block text-[11px] font-bold uppercase text-ink-base mb-1"
          >
            Nome do estabelecimento
          </label>
          <input
            id={`adm-info-name-${point.id}`}
            type="text"
            value={draft.name}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor={`adm-info-address-${point.id}`}
            className="block text-[11px] font-bold uppercase text-ink-base mb-1"
          >
            Endereço / logradouro e número
          </label>
          <input
            id={`adm-info-address-${point.id}`}
            type="text"
            value={draft.address}
            onChange={(e) => onChange({ ...draft, address: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
          />
        </div>

        <div>
          <label
            htmlFor={`adm-info-neighborhood-${point.id}`}
            className="block text-[11px] font-bold uppercase text-ink-base mb-1"
          >
            Bairro
          </label>
          <input
            id={`adm-info-neighborhood-${point.id}`}
            type="text"
            value={draft.neighborhood}
            onChange={(e) => onChange({ ...draft, neighborhood: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
          />
        </div>

        <div>
          <label
            htmlFor={`adm-info-city-${point.id}`}
            className="block text-[11px] font-bold uppercase text-ink-base mb-1"
          >
            Cidade
          </label>
          <input
            id={`adm-info-city-${point.id}`}
            type="text"
            value={draft.city}
            onChange={(e) => onChange({ ...draft, city: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
          />
        </div>

        <div>
          <label
            htmlFor={`adm-info-state-${point.id}`}
            className="block text-[11px] font-bold uppercase text-ink-base mb-1"
          >
            UF
          </label>
          <input
            id={`adm-info-state-${point.id}`}
            type="text"
            maxLength={2}
            value={draft.state}
            onChange={(e) => onChange({ ...draft, state: e.target.value.toUpperCase() })}
            className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base uppercase"
          />
        </div>

        <div>
          <label
            htmlFor={`adm-info-cost-${point.id}`}
            className="block text-[11px] font-bold uppercase text-ink-base mb-1"
          >
            Custo de recebimento
          </label>
          <select
            id={`adm-info-cost-${point.id}`}
            value={draft.receivingCost}
            onChange={(e) =>
              onChange({ ...draft, receivingCost: e.target.value as ReceivingCostStatus })
            }
            className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
          >
            <option value="FREE">Gratuito</option>
            <option value="PAID">Pago / Taxa</option>
            <option value="NOT_INFORMED">Não informado</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor={`adm-info-cost-details-${point.id}`}
            className="block text-[11px] font-bold uppercase text-ink-base mb-1"
          >
            Condições / observações de recebimento (opcional)
          </label>
          <input
            id={`adm-info-cost-details-${point.id}`}
            type="text"
            maxLength={240}
            value={draft.receivingCostDetails}
            onChange={(e) => onChange({ ...draft, receivingCostDetails: e.target.value })}
            placeholder="Ex.: Recebe gratuitamente descartes residenciais."
            className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
          />
        </div>
      </div>

      {/* Consistência endereço x coordenadas */}
      <div className="p-3 rounded-xl bg-surface-card border border-edge-subtle space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink-base">
            <MapPin className="w-3.5 h-3.5 text-ink-accent shrink-0" />
            <span>
              Coordenadas atualmente persistidas:{" "}
              {hasCoordinates
                ? `${point.latitude?.toFixed(5)}, ${point.longitude?.toFixed(5)}`
                : "Sem coordenadas cadastradas"}
            </span>
          </span>
          <button
            type="button"
            onClick={onOpenLocationEditor}
            className="px-3 py-1 rounded-lg bg-surface-subtle hover:bg-surface-muted border border-edge-strong text-xs font-bold text-ink-base"
          >
            Corrigir localização
          </button>
        </div>
        <p className="text-[11px] text-ink-muted">
          A geolocalização exibida no mapa deve corresponder ao endereço cadastrado. Alterar texto de endereço não cria nem move coordenadas automaticamente.
        </p>

        {liveInconsistency && (
          <div
            role="status"
            aria-live="polite"
            className="p-2.5 rounded-xl bg-status-warnBg border border-status-warnBorder text-xs font-semibold text-status-warnFg flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{liveInconsistency}</span>
          </div>
        )}

        {hasCoordinates && addressChanged && (
          <label className="flex items-start gap-2 text-xs text-ink-base cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={draft.confirmLocationConsistency}
              onChange={(e) =>
                onChange({ ...draft, confirmLocationConsistency: e.target.checked })
              }
              className="mt-0.5 rounded border-edge-strong"
            />
            <span>
              Confirmo que revisei o endereço alterado em relação às coordenadas atuais (e utilizarei &quot;Corrigir localização&quot; se necessário).
            </span>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isSaving}
          className="px-4 py-2 rounded-xl bg-action-primary text-action-primaryFg text-xs font-bold disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isSaving ? "Salvando informações..." : "Salvar informações"}
        </button>
        {isSaving && (
          <span role="status" aria-live="polite" className="text-xs font-semibold text-ink-base">
            Salvando informações...
          </span>
        )}
      </div>
    </form>
  );
};
