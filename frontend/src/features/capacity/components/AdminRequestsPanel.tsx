import React, { useState } from "react";
import { AlertCircle, CheckCircle2, Clock, Inbox, XCircle } from "lucide-react";
import { ApiError } from "../../../api/client";
import {
  type AdminPointRequest,
  type PointRequestStatus,
} from "../../../shared/types/domain";
import { approveAdminRequest, rejectAdminRequest } from "../services/capacityService";

interface AdminRequestsPanelProps {
  requests: AdminPointRequest[];
  onRequestDecided: () => Promise<void>;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

type StatusFilter = "ALL" | PointRequestStatus;

const STATUS_BADGES: Record<PointRequestStatus, { label: string; className: string }> = {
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

export const AdminRequestsPanel: React.FC<AdminRequestsPanelProps> = ({
  requests,
  onRequestDecided,
  onFeedback,
  onError,
}) => {
  const [filter, setFilter] = useState<StatusFilter>("PENDING");
  const [noteByRequestId, setNoteByRequestId] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const pendingCount = requests.filter((r) => r.status === "PENDING").length;
  const visibleRequests =
    filter === "ALL" ? requests : requests.filter((r) => r.status === filter);

  const handleApprove = async (req: AdminPointRequest) => {
    setLocalError(null);
    setProcessingId(req.id);
    try {
      const note = noteByRequestId[req.id];
      const updated = await approveAdminRequest(req.id, note);
      setNoteByRequestId((prev) => ({ ...prev, [req.id]: "" }));
      onFeedback(
        updated.request_type === "NEW_POINT"
          ? `Solicitação aprovada: ponto "${updated.target_point?.name || updated.proposed_name}" criado em DRAFT e vinculado ao gestor.`
          : updated.request_type === "CAPACITY_LIMIT_CHANGE"
            ? `Solicitação aprovada: capacidade máxima atualizada para "${updated.target_material_name || "material"}" em "${updated.target_point?.name || ""}".`
            : `Solicitação aprovada: gestor vinculado ao ponto "${updated.target_point?.name || ""}".`
      );
      await onRequestDecided();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Não foi possível aprovar a solicitação.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (req: AdminPointRequest) => {
    setLocalError(null);
    const reason = (noteByRequestId[req.id] || "").trim();
    if (reason.length < 4) {
      setLocalError(
        "Informe um motivo da rejeição com pelo menos 4 caracteres antes de rejeitar."
      );
      return;
    }

    setProcessingId(req.id);
    try {
      await rejectAdminRequest(req.id, reason);
      setNoteByRequestId((prev) => ({ ...prev, [req.id]: "" }));
      onFeedback("Solicitação rejeitada com justificativa registrada.");
      await onRequestDecided();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Não foi possível rejeitar a solicitação.");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="p-6 rounded-3xl bg-surface-card border border-edge-subtle space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
            <Inbox className="w-4 h-4 text-ink-accent" />
            <span>Solicitações de Pontos e Vínculos ({requests.length})</span>
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Aprovar cria novos pontos em status DRAFT (sem publicação automática) ou vincula o
            solicitante a um ponto existente preservando seus dados.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar solicitações">
          {(
            [
              ["PENDING", `Pendentes (${pendingCount})`],
              ["ALL", `Todas (${requests.length})`],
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

      {visibleRequests.length === 0 ? (
        <p className="text-xs text-ink-muted">
          Nenhuma solicitação encontrada para o filtro selecionado.
        </p>
      ) : (
        <div className="space-y-3">
          {visibleRequests.map((req) => {
            const statusBadge = STATUS_BADGES[req.status];
            const requesterText = req.requester
              ? `${req.requester.display_name || req.requester.email} (${req.requester.email})`
              : "Solicitante não identificado";
            const title =
              req.request_type === "NEW_POINT"
                ? req.proposed_name || "Novo ponto proposto"
                : req.target_point?.name || "Ponto existente";
            const addressLine =
              req.request_type === "NEW_POINT"
                ? `${req.proposed_address || ""} — ${req.proposed_neighborhood || ""}, ${req.proposed_city || ""}/${req.proposed_state || ""} (${req.proposed_opening_hours || ""})`
                : req.target_point
                  ? `${req.target_point.address} — ${req.target_point.neighborhood}, ${req.target_point.city}/${req.target_point.state} (${req.target_point.publication_status})`
                  : "";

            return (
              <div
                key={req.id}
                className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-ink-heading">{title}</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-surface-card border border-edge-subtle text-ink-base">
                        {req.request_type === "NEW_POINT"
                          ? "Novo ponto (nasce em DRAFT)"
                          : req.request_type === "CAPACITY_LIMIT_CHANGE"
                            ? "Alteração de capacidade máxima"
                            : "Vínculo a ponto existente"}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">
                      <strong className="text-ink-base">Solicitante:</strong> {requesterText}
                    </p>
                    {req.request_type === "CAPACITY_LIMIT_CHANGE" && (
                      <p className="text-xs text-ink-muted mt-0.5">
                        <strong className="text-ink-base">Material:</strong>{" "}
                        {req.target_material_name || "—"} ·{" "}
                        <strong className="text-ink-base">Novo limite proposto:</strong>{" "}
                        {req.proposed_max_capacity ?? "—"}
                      </p>
                    )}
                    {addressLine && <p className="text-xs text-ink-muted mt-0.5">{addressLine}</p>}
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${statusBadge.className}`}
                  >
                    {req.status === "PENDING" ? (
                      <Clock className="w-3.5 h-3.5" />
                    ) : req.status === "APPROVED" ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" />
                    )}
                    <span>{statusBadge.label}</span>
                  </span>
                </div>

                {req.request_notes && (
                  <p className="text-xs text-ink-muted">
                    <strong className="text-ink-base">Observação do gestor:</strong>{" "}
                    {req.request_notes}
                  </p>
                )}

                {req.status === "PENDING" ? (
                  <div className="pt-2 border-t border-edge-subtle flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[220px]">
                      <label
                        htmlFor={`admin-review-note-${req.id}`}
                        className="block text-[11px] font-bold text-ink-base mb-1"
                      >
                        Motivo / observação da análise (obrigatório ao rejeitar)
                      </label>
                      <input
                        id={`admin-review-note-${req.id}`}
                        type="text"
                        maxLength={500}
                        value={noteByRequestId[req.id] || ""}
                        onChange={(e) =>
                          setNoteByRequestId((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                        placeholder="Ex.: Endereço confirmado ou motivo de recusa"
                        className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={processingId === req.id}
                      onClick={() => void handleApprove(req)}
                      className="px-4 py-2 rounded-xl bg-action-primary hover:bg-action-primaryHover disabled:opacity-60 text-action-primaryFg text-xs font-bold"
                    >
                      {processingId === req.id ? "Processando..." : "Aprovar"}
                    </button>
                    <button
                      type="button"
                      disabled={processingId === req.id}
                      onClick={() => void handleReject(req)}
                      className="px-4 py-2 rounded-xl bg-status-errBg hover:bg-surface-muted border border-status-errBorder text-status-errFg text-xs font-bold"
                    >
                      Rejeitar
                    </button>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-edge-subtle text-xs text-ink-muted space-y-1">
                    {req.reviewer && (
                      <p>
                        <strong className="text-ink-base">Analisado por:</strong>{" "}
                        {req.reviewer.display_name || req.reviewer.email}
                      </p>
                    )}
                    {req.review_note && (
                      <p>
                        <strong className="text-ink-base">
                          {req.status === "REJECTED" ? "Motivo da rejeição:" : "Observação:"}
                        </strong>{" "}
                        {req.review_note}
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
