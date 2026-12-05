import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  History,
  KeyRound,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  cancelCitizenDisposal,
  claimAnonymousDisposal,
  fetchCitizenDisposalDetail,
  fetchCitizenHistory,
  fetchCitizenPointsSummary,
  markCitizenDisposalPending,
  unlinkCitizenDisposal,
} from "../services/registryService";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import {
  type AuthenticatedUser,
  type CitizenDisposalHistoryItem,
  type CitizenHistoryResponse,
  type CitizenPointsSummary,
  type DisposalItemView,
  type DisposalStatus,
} from "../../../shared/types/domain";

function formatItemDeclared(it: DisposalItemView): string {
  const parts: string[] = [];
  if (it.declaredItemCount !== null && it.declaredItemCount !== undefined) {
    parts.push(`${it.declaredItemCount} un.`);
  }
  if (
    it.declaredMeasurementValue !== null &&
    it.declaredMeasurementValue !== undefined &&
    it.declaredMeasurementUnit
  ) {
    parts.push(`${it.declaredMeasurementValue} ${it.declaredMeasurementUnit}`);
  } else if (it.materialDefaultUnit !== "UNIT" && it.declaredItemCount !== null) {
    parts.push("Peso não informado");
  }
  return parts.join(" • ");
}

function formatItemReceived(it: DisposalItemView): string | null {
  if (it.itemStatus === "PENDING") {
    return null;
  }
  if (it.itemStatus === "REJECTED" || it.itemStatus === "REVERSED") {
    return "Não recebido / recusado";
  }
  const parts: string[] = [];
  if (it.receivedItemCount !== null && it.receivedItemCount !== undefined) {
    parts.push(`${it.receivedItemCount} un.`);
  }
  if (
    it.receivedMeasurementValue !== null &&
    it.receivedMeasurementValue !== undefined &&
    it.receivedMeasurementUnit
  ) {
    parts.push(`${it.receivedMeasurementValue} ${it.receivedMeasurementUnit}`);
  } else if (it.receivedItemCount !== null) {
    parts.push("Sem aferição em kg/L");
  }
  return parts.length > 0 ? parts.join(" • ") : null;
}

interface CitizenHistoryPageProps {
  currentUser: AuthenticatedUser;
  onOpenAccount: () => void;
  onLogout: () => Promise<void>;
}

const HISTORY_STATUS_LABELS: Record<DisposalStatus, { label: string; badgeClass: string }> = {
  REPORTED_UNVERIFIED: {
    label: "Protocolo emitido (REPORTED_UNVERIFIED)",
    badgeClass: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  },
  PENDING_VALIDATION: {
    label: "Aguardando conferência (PENDING_VALIDATION)",
    badgeClass: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  },
  VERIFIED_RECEIPT: {
    label: "Recebimento confirmado (VERIFIED_RECEIPT)",
    badgeClass: "bg-status-okBg text-status-okFg border-status-okBorder",
  },
  REJECTED: {
    label: "Recebimento recusado (REJECTED)",
    badgeClass: "bg-status-errBg text-status-errFg border-status-errBorder",
  },
  CANCELLED: {
    label: "Cancelado (CANCELLED)",
    badgeClass: "bg-surface-subtle text-ink-muted border-edge-subtle",
  },
  EXPIRED: {
    label: "Expirado (EXPIRED)",
    badgeClass: "bg-surface-subtle text-ink-muted border-edge-subtle",
  },
};

export const CitizenHistoryPage: React.FC<CitizenHistoryPageProps> = ({
  currentUser,
  onOpenAccount,
  onLogout,
}) => {
  const [historyData, setHistoryData] = useState<CitizenHistoryResponse | null>(null);
  const [pointsSummary, setPointsSummary] = useState<CitizenPointsSummary | null>(null);
  const [statusFilter, setStatusFilter] = useState<DisposalStatus | "ALL">("ALL");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<CitizenDisposalHistoryItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [claimProtocol, setClaimProtocol] = useState("");
  const [claimSecret, setClaimSecret] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);

  const loadAll = useCallback(
    async (filter: DisposalStatus | "ALL" = statusFilter) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [hist, pts] = await Promise.all([
          fetchCitizenHistory({ statusFilter: filter, limit: 50, offset: 0 }),
          fetchCitizenPointsSummary(),
        ]);
        setHistoryData(hist);
        setPointsSummary(pts);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar seu histórico e extrato de pontos."
        );
      } finally {
        setLoading(false);
      }
    },
    [statusFilter]
  );

  useEffect(() => {
    void loadAll(statusFilter);
  }, [loadAll, statusFilter]);

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);

    if (!claimProtocol.trim() || !claimSecret.trim()) {
      setErrorMsg(
        "Informe o protocolo público (ECO-...) e a credencial privada de vinculação (CLM-...)."
      );
      return;
    }

    setClaimBusy(true);
    try {
      const res = await claimAnonymousDisposal(claimProtocol, claimSecret);
      setFeedbackMsg(res.message);
      setClaimProtocol("");
      setClaimSecret("");
      await loadAll(statusFilter);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Não foi possível vincular o descarte anônimo informado."
      );
    } finally {
      setClaimBusy(false);
    }
  };

  const handleMarkReady = async (disposalId: string) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusyId(disposalId);
    try {
      const updated = await markCitizenDisposalPending(disposalId);
      setFeedbackMsg(
        `Protocolo ${updated.receiptPrefix}... marcado como aguardando conferência no ponto.`
      );
      if (selectedDetail?.disposalId === disposalId) {
        setSelectedDetail(updated);
      }
      await loadAll(statusFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao atualizar status para conferência.");
    } finally {
      setBusyId(null);
    }
  };

  const handleViewDetail = async (disposalId: string) => {
    setErrorMsg(null);
    setBusyId(disposalId);
    try {
      const item = await fetchCitizenDisposalDetail(disposalId);
      setSelectedDetail(item);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao carregar detalhes do registro.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (disposalId: string) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusyId(disposalId);
    try {
      const updated = await cancelCitizenDisposal(disposalId);
      setFeedbackMsg(
        `Relato ${updated.receiptPrefix}... marcado como CANCELLED sem alterar estoques do ponto.`
      );
      if (selectedDetail?.disposalId === disposalId) {
        setSelectedDetail(updated);
      }
      await loadAll(statusFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Não foi possível cancelar o registro.");
    } finally {
      setBusyId(null);
    }
  };

  const handleUnlink = async (disposalId: string) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusyId(disposalId);
    try {
      await unlinkCitizenDisposal(disposalId);
      setFeedbackMsg(
        "Vínculo removido do seu histórico pessoal (LGPD). As métricas anônimas permanecem preservadas."
      );
      if (selectedDetail?.disposalId === disposalId) {
        setSelectedDetail(null);
      }
      await loadAll(statusFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao desvincular registro.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WorkspaceLayout
      areaBadge="Área do Cidadão — Histórico, Vínculo Retroativo e Pontos"
      currentUser={currentUser}
      onOpenAccount={onOpenAccount}
      onLogout={onLogout}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-accent hover:underline mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar ao mapa público e formulário de descarte</span>
            </Link>
            <h1 className="text-2xl font-extrabold text-ink-heading inline-flex items-center gap-2">
              <History className="w-6 h-6 text-ink-accent" />
              <span>Meu Histórico de Descartes e Pontuação</span>
            </h1>
            <p className="text-xs text-ink-muted mt-1">
              Histórico opt-in protegido pela ADR-013/ADR-014. Acompanhe confirmações reais,
              vincule descartes anônimos elegíveis e consulte seu extrato auditável de pontos.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div
            className="p-3.5 rounded-2xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
            role="alert"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {feedbackMsg && (
          <div
            className="p-3.5 rounded-2xl bg-status-okBg border border-status-okBorder text-xs text-status-okFg flex items-start gap-2"
            role="status"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {historyData && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-4 rounded-2xl bg-surface-card border border-edge-subtle">
              <p className="text-[11px] font-bold text-ink-muted uppercase">Total vinculado</p>
              <p className="text-2xl font-extrabold text-ink-heading mt-1">
                {historyData.indicators.totalRecords}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-surface-card border border-edge-subtle">
              <p className="text-[11px] font-bold text-ink-muted uppercase">
                Pendentes / Conferência
              </p>
              <p className="text-2xl font-extrabold text-ink-heading mt-1">
                {historyData.indicators.reportedUnverifiedCount +
                  (historyData.indicators.pendingValidationCount ?? 0)}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-surface-card border border-edge-subtle">
              <p className="text-[11px] font-bold text-ink-muted uppercase">
                Confirmados pelo gestor
              </p>
              <p className="text-2xl font-extrabold text-ink-heading mt-1">
                {historyData.indicators.verifiedReceiptCount}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-surface-card border border-edge-subtle">
              <p className="text-[11px] font-bold text-ink-muted uppercase">
                Pontos distintos
              </p>
              <p className="text-2xl font-extrabold text-ink-heading mt-1">
                {historyData.indicators.distinctPointsCount}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-surface-card border border-edge-brand">
              <p className="text-[11px] font-bold text-ink-accent uppercase">Saldo de pontos</p>
              <p className="text-2xl font-extrabold text-ink-heading mt-1">
                {pointsSummary?.currentBalance ?? historyData.indicators.pointsBalance ?? 0}
              </p>
            </div>
          </div>
        )}

        {historyData?.indicators.totalsByUnit && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-surface-card border border-edge-subtle">
              <span className="font-bold text-ink-muted">Itens contáveis:</span>{" "}
              <strong className="text-ink-heading">
                {historyData.indicators.totalsByUnit.verifiedItemsTotal} un. confirmada(s)
              </strong>{" "}
              <span className="text-ink-muted">
                ({historyData.indicators.totalsByUnit.declaredItemsTotal} un. declarada(s))
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-surface-card border border-edge-subtle">
              <span className="font-bold text-ink-muted">Massa (kg):</span>{" "}
              <strong className="text-ink-heading">
                {historyData.indicators.totalsByUnit.verifiedKgTotal} kg confirmado(s)
              </strong>{" "}
              <span className="text-ink-muted">
                ({historyData.indicators.totalsByUnit.declaredKgTotal} kg declarado(s))
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-surface-card border border-edge-subtle">
              <span className="font-bold text-ink-muted">Volume (L):</span>{" "}
              <strong className="text-ink-heading">
                {historyData.indicators.totalsByUnit.verifiedLiterTotal} L confirmado(s)
              </strong>{" "}
              <span className="text-ink-muted">
                ({historyData.indicators.totalsByUnit.declaredLiterTotal} L declarado(s))
              </span>
            </div>
          </div>
        )}

        {/* Vincular descarte anonimo retroativamente */}
        <form
          onSubmit={(e) => void handleClaimSubmit(e)}
          className="p-5 rounded-3xl bg-surface-card border border-edge-subtle space-y-4"
        >
          <div>
            <h2 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-ink-accent" />
              <span>Vincular descarte anônimo à minha conta</span>
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              Exige o protocolo operacional (<code>ECO-...</code>) e a credencial privada de uso único (
              <code>CLM-...</code>) emitida na criação do descarte anônimo pelo site. Protocolos
              isolados não permitem reivindicação.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div>
              <label
                htmlFor="claim-protocol-input"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Protocolo de descarte
              </label>
              <input
                id="claim-protocol-input"
                type="text"
                value={claimProtocol}
                onChange={(e) => setClaimProtocol(e.target.value)}
                placeholder="ECO-XXXX-XXXX-XXXX"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-default text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>

            <div>
              <label
                htmlFor="claim-token-input"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Credencial privada de vinculação
              </label>
              <input
                id="claim-token-input"
                type="password"
                autoComplete="off"
                value={claimSecret}
                onChange={(e) => setClaimSecret(e.target.value)}
                placeholder="CLM-XXXX-XXXX-XXXX-XXXX"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-default text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>

            <button
              type="submit"
              disabled={claimBusy}
              className="py-2.5 px-5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg text-xs font-bold transition-colors disabled:opacity-60"
            >
              {claimBusy ? "Validando credencial..." : "Vincular descarte"}
            </button>
          </div>
        </form>

        {/* Listagem do historico opt-in */}
        <div className="p-5 rounded-3xl bg-surface-card border border-edge-subtle space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-ink-heading">
              Registros vinculados ({historyData?.total ?? 0})
            </h2>
            <div className="flex items-center gap-2">
              <label htmlFor="citizen-history-filter" className="text-xs font-bold text-ink-muted">
                Status:
              </label>
              <select
                id="citizen-history-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as DisposalStatus | "ALL")}
                className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-edge-default text-xs font-semibold"
              >
                <option value="ALL">Todos</option>
                <option value="REPORTED_UNVERIFIED">Protocolo emitido</option>
                <option value="PENDING_VALIDATION">Aguardando conferência</option>
                <option value="VERIFIED_RECEIPT">Confirmados</option>
                <option value="REJECTED">Recusados</option>
                <option value="CANCELLED">Cancelados</option>
                <option value="EXPIRED">Expirados</option>
              </select>
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-ink-muted py-4">Carregando registros vinculados...</p>
          ) : !historyData || historyData.items.length === 0 ? (
            <div className="p-6 rounded-2xl bg-surface-subtle border border-edge-subtle text-center space-y-2">
              <p className="text-sm font-bold text-ink-heading">
                Nenhum descarte vinculado ao seu histórico para o filtro selecionado.
              </p>
              <p className="text-xs text-ink-muted">
                Você pode vincular ao registrar pelo site ou reivindicar acima um protocolo anônimo
                usando sua credencial privada.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {historyData.items.map((item) => {
                const statusInfo = HISTORY_STATUS_LABELS[item.status];
                const isBusy = busyId === item.disposalId;
                const canCancel =
                  item.status === "REPORTED_UNVERIFIED" || item.status === "PENDING_VALIDATION";

                return (
                  <div
                    key={item.disposalId}
                    className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-ink-heading text-sm">
                          {item.pointName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>
                        <code className="px-2 py-0.5 rounded bg-surface-card border border-edge-default text-[11px] font-mono">
                          {item.receiptPrefix}...
                        </code>
                        {(item.pointsAwarded ?? 0) > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-status-okBg text-status-okFg border border-status-okBorder text-[11px] font-extrabold">
                            +{item.pointsAwarded} pts
                          </span>
                        )}
                        {item.pointsEligible === false && (
                          <span className="px-2 py-0.5 rounded-full bg-surface-card text-ink-muted border border-edge-default text-[10px] font-bold">
                            Sem crédito extra (cota diária da data já utilizada)
                          </span>
                        )}
                      </div>
                      {item.items && item.items.length > 0 ? (
                        <ul className="space-y-1 text-ink-base">
                          {item.items.map((line) => {
                            const receivedText = formatItemReceived(line);
                            return (
                              <li key={line.id}>
                                <strong>{line.materialName}:</strong>{" "}
                                {formatItemDeclared(line)}
                                {receivedText ? (
                                  <span className="text-ink-accent">
                                    {" "}
                                    → Recebido: {receivedText}
                                  </span>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="text-ink-base font-medium">
                          {item.materialName}: {item.quantity} {item.unit} • {item.pointCity}/
                          {item.pointState}
                          {item.latestValidation &&
                          item.latestValidation.receivedQuantity !== item.quantity &&
                          item.status === "VERIFIED_RECEIPT"
                            ? ` (Recebido conferido: ${item.latestValidation.receivedQuantity} ${item.unit})`
                            : ""}
                        </p>
                      )}
                      <p className="text-[11px] text-ink-muted">
                        {item.pointCity}/{item.pointState} •{" "}
                        Registrado em {new Date(item.createdAt).toLocaleString("pt-BR")}
                        {item.referenceLocalDate
                          ? ` (dia base ${item.referenceLocalDate})`
                          : ""}{" "}
                        • Vínculo:{" "}
                        {item.linkOrigin === "PROTOCOL_CLAIM"
                          ? "Reivindicação retroativa"
                          : "Submissão autenticada"}
                      </p>
                      {item.latestValidation?.reason && (
                        <p className="text-[11px] text-status-errFg font-medium">
                          Observação da validação: {item.latestValidation.reason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleViewDetail(item.disposalId)}
                        className="px-3 py-1.5 rounded-xl bg-surface-card hover:bg-surface-muted border border-edge-default text-xs font-bold text-ink-heading inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Detalhes</span>
                      </button>

                      {item.status === "REPORTED_UNVERIFIED" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleMarkReady(item.disposalId)}
                          className="px-3 py-1.5 rounded-xl bg-surface-card hover:bg-surface-muted border border-edge-brand text-xs font-bold text-ink-accent inline-flex items-center gap-1"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Entreguei no ponto</span>
                        </button>
                      )}

                      {canCancel && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleCancel(item.disposalId)}
                          className="px-3 py-1.5 rounded-xl bg-status-warnBg hover:opacity-90 border border-status-warnBorder text-xs font-bold text-status-warnFg inline-flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Cancelar</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUnlink(item.disposalId)}
                        className="px-3 py-1.5 rounded-xl bg-status-errBg hover:opacity-90 border border-status-errBorder text-xs font-bold text-status-errFg inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Desvincular (LGPD)</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Extrato auditavel de pontuacao */}
        {pointsSummary && (
          <div className="p-5 rounded-3xl bg-surface-card border border-edge-subtle space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
                  <Award className="w-4 h-4 text-ink-accent" />
                  <span>{pointsSummary.programName} — Extrato Auditável</span>
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">{pointsSummary.policyNotes}</p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                  pointsSummary.programActive
                    ? "bg-status-okBg text-status-okFg border-status-okBorder"
                    : "bg-status-warnBg text-status-warnFg border-status-warnBorder"
                }`}
              >
                {pointsSummary.programActive ? "Programa Ativo" : "Programa Inativo (aguardando regras)"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-surface-subtle border border-edge-subtle">
                <span className="text-ink-muted font-bold">Saldo derivado:</span>
                <p className="text-lg font-extrabold text-ink-heading mt-0.5">
                  {pointsSummary.currentBalance} pts
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-surface-subtle border border-edge-subtle">
                <span className="text-ink-muted font-bold">Total creditado:</span>
                <p className="text-lg font-extrabold text-status-okFg mt-0.5">
                  +{pointsSummary.totalCredited} pts
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-surface-subtle border border-edge-subtle">
                <span className="text-ink-muted font-bold">Total estornado:</span>
                <p className="text-lg font-extrabold text-status-errFg mt-0.5">
                  -{pointsSummary.totalReversed} pts
                </p>
              </div>
            </div>

            {pointsSummary.entries.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Nenhum lançamento registrado no extrato até o momento. Créditos ocorrem apenas após
                confirmação pelo gestor e ativação oficial das regras de pontuação.
              </p>
            ) : (
              <div className="space-y-2">
                {pointsSummary.entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-2xl bg-surface-subtle border border-edge-subtle flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-ink-heading">
                        {entry.pointName} — {entry.materialName} ({entry.receiptPrefix}...)
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {entry.reason} • {new Date(entry.createdAt).toLocaleString("pt-BR")}
                      </p>
                    </div>
                    <span
                      className={`font-mono font-extrabold ${
                        entry.pointsDelta >= 0 ? "text-status-okFg" : "text-status-errFg"
                      }`}
                    >
                      {entry.pointsDelta >= 0 ? `+${entry.pointsDelta}` : entry.pointsDelta} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {selectedDetail && (
          <div className="p-5 rounded-3xl bg-surface-card border border-edge-default space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-ink-heading">
                Detalhes do registro ({selectedDetail.receiptPrefix}...)
              </h3>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="text-xs font-bold text-ink-muted hover:underline"
              >
                Fechar
              </button>
            </div>
            <p>
              <strong>Ponto:</strong> {selectedDetail.pointName} ({selectedDetail.pointCity}/
              {selectedDetail.pointState})
            </p>
            {selectedDetail.items && selectedDetail.items.length > 0 ? (
              <div className="space-y-1">
                <p className="font-bold">Itens do protocolo:</p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {selectedDetail.items.map((line) => {
                    const rec = formatItemReceived(line);
                    return (
                      <li key={line.id}>
                        <strong>{line.materialName}</strong> — Declarado:{" "}
                        {formatItemDeclared(line)}
                        {rec ? ` • Conferido: ${rec}` : ""}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <p>
                <strong>Material e quantidade declarada:</strong> {selectedDetail.materialName} —{" "}
                {selectedDetail.quantity} {selectedDetail.unit}
              </p>
            )}
            {selectedDetail.latestValidation && (
              <>
                <p>
                  <strong>Conferência física:</strong>{" "}
                  {selectedDetail.latestValidation.decision} (
                  {selectedDetail.latestValidation.conferenceMode === "IN_PERSON_MANAGER"
                    ? "Pelo gestor pessoalmente"
                    : "Com funcionário responsável declarado"}
                  ) — Recebido: {selectedDetail.latestValidation.receivedQuantity}{" "}
                  {selectedDetail.latestValidation.unit}
                </p>
                {selectedDetail.latestValidation.administrativeNote && (
                  <p>
                    <strong>Observação administrativa:</strong>{" "}
                    {selectedDetail.latestValidation.administrativeNote}
                  </p>
                )}
                {selectedDetail.latestValidation.reason && (
                  <p>
                    <strong>Justificativa:</strong> {selectedDetail.latestValidation.reason}
                  </p>
                )}
              </>
            )}
            {selectedDetail.notes && (
              <p>
                <strong>Observações do registro:</strong> {selectedDetail.notes}
              </p>
            )}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
};
