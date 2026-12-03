import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Link2,
  MapPin,
  XCircle,
} from "lucide-react";
import { ApiError } from "../../../api/client";
import {
  type AdminPointOverview,
  type AdminPointSuggestion,
  type SuggestionStatus,
} from "../../../shared/types/domain";
import { approveAdminSuggestion, rejectAdminSuggestion } from "../../search/services/searchService";

interface AdminSuggestionsPanelProps {
  suggestions: AdminPointSuggestion[];
  allPoints: AdminPointOverview[];
  onSuggestionModerated: () => Promise<void>;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

type StatusFilter = "ALL" | SuggestionStatus;

const STATUS_BADGES: Record<SuggestionStatus, { label: string; className: string }> = {
  PENDING: {
    label: "Pendente",
    className: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  },
  APPROVED: {
    label: "Aprovada",
    className: "bg-status-okBg text-status-okFg border-status-okBorder",
  },
  REJECTED: {
    label: "Rejeitada",
    className: "bg-status-errBg text-status-errFg border-status-errBorder",
  },
};

export const AdminSuggestionsPanel: React.FC<AdminSuggestionsPanelProps> = ({
  suggestions,
  allPoints,
  onSuggestionModerated,
  onFeedback,
  onError,
}) => {
  const [filter, setFilter] = useState<StatusFilter>("PENDING");
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [linkPointById, setLinkPointById] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const pendingCount = suggestions.filter((s) => s.status === "PENDING").length;
  const visible =
    filter === "ALL" ? suggestions : suggestions.filter((s) => s.status === filter);

  const handleCreateDraft = async (sug: AdminPointSuggestion) => {
    setLocalError(null);
    setProcessingId(sug.id);
    try {
      await approveAdminSuggestion(sug.id, "CREATE_DRAFT", {
        reviewNote: noteById[sug.id],
      });
      setNoteById((prev) => ({ ...prev, [sug.id]: "" }));
      onFeedback(
        `Sugestão "${sug.proposed_name}" aprovada: ponto criado em status DRAFT (sem publicação automática e sem gestor vinculado).`
      );
      await onSuggestionModerated();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Não foi possível aprovar a sugestão.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleLinkExisting = async (sug: AdminPointSuggestion, pointId: string) => {
    setLocalError(null);
    if (!pointId) {
      setLocalError("Selecione um ponto existente antes de vincular.");
      return;
    }
    setProcessingId(sug.id);
    try {
      await approveAdminSuggestion(sug.id, "LINK_EXISTING", {
        existingPointId: pointId,
        reviewNote: noteById[sug.id] || "Vinculada a ponto já cadastrado para evitar duplicidade",
      });
      setNoteById((prev) => ({ ...prev, [sug.id]: "" }));
      onFeedback("Sugestão vinculada a ponto existente sem criar duplicata.");
      await onSuggestionModerated();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Não foi possível vincular a sugestão.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (sug: AdminPointSuggestion) => {
    setLocalError(null);
    const reason = (noteById[sug.id] || "").trim();
    if (reason.length < 4) {
      setLocalError("Informe o motivo da rejeição com pelo menos 4 caracteres.");
      return;
    }
    setProcessingId(sug.id);
    try {
      await rejectAdminSuggestion(sug.id, reason);
      setNoteById((prev) => ({ ...prev, [sug.id]: "" }));
      onFeedback("Sugestão rejeitada com justificativa administrativa registrada.");
      await onSuggestionModerated();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Não foi possível rejeitar a sugestão.");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="p-6 rounded-3xl bg-surface-card border border-edge-subtle space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
            <MapPin className="w-4 h-4 text-ink-accent" />
            <span>Sugestões de Pontos por Cidadãos ({suggestions.length})</span>
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Indicações públicas exigem análise manual: criar rascunho em <strong>DRAFT</strong> ou
            vincular a ponto existente. Nunca publica automaticamente nem concede papel de gestor.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar sugestões">
          {(
            [
              ["PENDING", `Pendentes (${pendingCount})`],
              ["ALL", `Todas (${suggestions.length})`],
              ["APPROVED", "Aprovadas"],
              ["REJECTED", "Rejeitadas"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                filter === key
                  ? "bg-action-primary text-action-primaryFg border-edge-brand"
                  : "bg-surface-subtle text-ink-base border-edge-subtle hover:bg-surface-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {localError && (
        <div
          className="p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{localError}</span>
        </div>
      )}

      {visible.length === 0 ? (
        <p className="text-xs text-ink-muted">
          Nenhuma sugestão pública encontrada para o filtro selecionado.
        </p>
      ) : (
        <div className="space-y-3">
          {visible.map((sug) => {
            const badge = STATUS_BADGES[sug.status];
            const selectedLinkId =
              linkPointById[sug.id] ||
              sug.potential_duplicates[0]?.point_id ||
              allPoints[0]?.id ||
              "";

            return (
              <div
                key={sug.id}
                className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-ink-heading">{sug.proposed_name}</h4>
                    <p className="text-xs text-ink-muted mt-0.5">
                      {sug.proposed_address} — {sug.proposed_neighborhood}, {sug.proposed_city}/
                      {sug.proposed_state}
                    </p>
                    {sug.location_reference && (
                      <p className="text-xs text-ink-muted mt-0.5">
                        <strong className="text-ink-base">Referência:</strong>{" "}
                        {sug.location_reference}
                      </p>
                    )}
                    {sug.latitude !== null && sug.longitude !== null && (
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        Coordenadas sugeridas: {sug.latitude.toFixed(5)}, {sug.longitude.toFixed(5)}
                      </p>
                    )}
                    {sug.notes && (
                      <p className="text-xs text-ink-muted mt-0.5">
                        <strong className="text-ink-base">Observações:</strong> {sug.notes}
                      </p>
                    )}
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${badge.className}`}
                  >
                    {sug.status === "PENDING" ? (
                      <Clock className="w-3.5 h-3.5" />
                    ) : sug.status === "APPROVED" ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" />
                    )}
                    <span>{badge.label}</span>
                  </span>
                </div>

                {sug.potential_duplicates.length > 0 && sug.status === "PENDING" && (
                  <div className="p-3 rounded-xl bg-status-warnBg border border-status-warnBorder text-xs text-status-warnFg space-y-1.5">
                    <div className="font-extrabold inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Alerta de possível duplicidade na base</span>
                    </div>
                    <ul className="space-y-1">
                      {sug.potential_duplicates.map((dup) => (
                        <li key={dup.point_id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong>{dup.name}</strong> ({dup.address}, {dup.city}/{dup.state}) —{" "}
                            {dup.publication_status}
                            {dup.distance_meters !== null && ` · ${Math.round(dup.distance_meters)} m`}
                          </span>
                          <button
                            type="button"
                            disabled={processingId === sug.id}
                            onClick={() => void handleLinkExisting(sug, dup.point_id)}
                            className="px-2.5 py-1 rounded-lg bg-surface-card border border-edge-strong text-[11px] font-bold text-ink-base inline-flex items-center gap-1"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>Vincular a este ponto</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {sug.status === "PENDING" ? (
                  <div className="pt-2 border-t border-edge-subtle space-y-2.5">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="flex-1 min-w-[220px]">
                        <label
                          htmlFor={`admin-sug-note-${sug.id}`}
                          className="block text-[11px] font-bold text-ink-base mb-1"
                        >
                          Observação da moderação (obrigatória ao rejeitar)
                        </label>
                        <input
                          id={`admin-sug-note-${sug.id}`}
                          type="text"
                          maxLength={500}
                          value={noteById[sug.id] || ""}
                          onChange={(e) =>
                            setNoteById((prev) => ({ ...prev, [sug.id]: e.target.value }))
                          }
                          placeholder="Ex.: Encaminhado para verificação local ou duplicado"
                          className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={processingId === sug.id}
                        onClick={() => void handleCreateDraft(sug)}
                        className="px-3.5 py-2 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg text-xs font-bold disabled:opacity-60"
                      >
                        Aprovar e criar ponto (DRAFT)
                      </button>

                      <button
                        type="button"
                        disabled={processingId === sug.id}
                        onClick={() => void handleReject(sug)}
                        className="px-3.5 py-2 rounded-xl bg-status-errBg border border-status-errBorder text-status-errFg text-xs font-bold disabled:opacity-60"
                      >
                        Rejeitar sugestão
                      </button>
                    </div>

                    {allPoints.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`admin-sug-link-${sug.id}`}
                          className="text-[11px] font-bold text-ink-muted"
                        >
                          Ou vincular manualmente a ponto existente:
                        </label>
                        <select
                          id={`admin-sug-link-${sug.id}`}
                          value={selectedLinkId}
                          onChange={(e) =>
                            setLinkPointById((prev) => ({ ...prev, [sug.id]: e.target.value }))
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
                        >
                          {allPoints.map((pt) => (
                            <option key={pt.id} value={pt.id}>
                              {pt.name} ({pt.city}/{pt.state} - {pt.publication_status})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={processingId === sug.id || !selectedLinkId}
                          onClick={() => void handleLinkExisting(sug, selectedLinkId)}
                          className="px-3 py-1.5 rounded-xl bg-surface-card border border-edge-strong text-xs font-bold text-ink-base inline-flex items-center gap-1"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>Vincular existente</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="pt-2 border-t border-edge-subtle text-xs text-ink-muted space-y-1">
                    {sug.linked_point_name && (
                      <p>
                        <strong className="text-ink-base">Ponto vinculado:</strong>{" "}
                        {sug.linked_point_name}
                      </p>
                    )}
                    {sug.admin_review_note && (
                      <p>
                        <strong className="text-ink-base">Observação administrativa:</strong>{" "}
                        {sug.admin_review_note}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
