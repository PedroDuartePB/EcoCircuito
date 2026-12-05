import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Link2,
  PlusCircle,
  Search,
  XCircle,
} from "lucide-react";
import { ApiError } from "../../../api/client";
import { DEFAULT_REGION } from "../../../shared/config/regionConfig";
import {
  type ManagerDirectoryPoint,
  type ManagerPointRequest,
  type PointRequestStatus,
  type ReceivingCostStatus,
} from "../../../shared/types/domain";
import {
  fetchManagerDirectoryPoints,
  fetchManagerRequests,
  submitLinkExistingRequest,
  submitNewPointRequest,
} from "../services/capacityService";

type ActiveRequestPanel = "none" | "new-point" | "link-existing";

interface ManagerRequestsSectionProps {
  hasAssignedPoints: boolean;
  refreshKey?: number;
}

const REQUEST_STATUS_STYLES: Record<
  PointRequestStatus,
  { label: string; className: string; icon: React.ReactNode }
> = {
  PENDING: {
    label: "Pendente",
    className: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
    icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
  },
  APPROVED: {
    label: "Aprovada",
    className: "bg-status-okBg text-status-okFg border-status-okBorder",
    icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
  },
  REJECTED: {
    label: "Rejeitada",
    className: "bg-status-errBg text-status-errFg border-status-errBorder",
    icon: <XCircle className="w-3.5 h-3.5 shrink-0" />,
  },
};

export const ManagerRequestsSection: React.FC<ManagerRequestsSectionProps> = ({
  hasAssignedPoints,
  refreshKey = 0,
}) => {
  const [activePanel, setActivePanel] = useState<ActiveRequestPanel>("none");
  const [requests, setRequests] = useState<ManagerPointRequest[]>([]);
  const [isLoadingRequests, setIsLoadingRequests] = useState(true);
  const [requestsError, setRequestsError] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Formulário de cadastro de novo ponto (proposta pendente)
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState<string>(DEFAULT_REGION.city);
  const [stateCode, setStateCode] = useState<string>(DEFAULT_REGION.state);
  const [openingHours, setOpeningHours] = useState("Seg a Sex, 08h às 17h");
  const [receivingCost, setReceivingCost] = useState<ReceivingCostStatus>("NOT_INFORMED");
  const [receivingCostDetails, setReceivingCostDetails] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [newPointNotes, setNewPointNotes] = useState("");
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);

  // Fluxo de solicitação de vínculo a ponto existente
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [directoryPoints, setDirectoryPoints] = useState<ManagerDirectoryPoint[]>([]);
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(false);
  const [linkNotes, setLinkNotes] = useState("");
  const [submittingPointId, setSubmittingPointId] = useState<string | null>(null);

  const loadRequests = useCallback(async (signal?: AbortSignal) => {
    setIsLoadingRequests(true);
    setRequestsError(null);
    try {
      const list = await fetchManagerRequests(signal);
      setRequests(list);
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_ABORTED") {
        return;
      }
      setRequestsError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar suas solicitações no momento."
      );
    } finally {
      setIsLoadingRequests(false);
    }
  }, []);

  const loadDirectory = useCallback(async (queryText?: string, signal?: AbortSignal) => {
    setIsLoadingDirectory(true);
    setActionError(null);
    try {
      const items = await fetchManagerDirectoryPoints(queryText, signal);
      setDirectoryPoints(items);
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_ABORTED") {
        return;
      }
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar os pontos disponíveis para vínculo."
      );
    } finally {
      setIsLoadingDirectory(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadRequests(controller.signal);
    return () => controller.abort();
  }, [loadRequests, refreshKey]);

  const handleOpenPanel = (panel: ActiveRequestPanel) => {
    setActionError(null);
    setFeedbackMsg(null);
    setActivePanel((prev) => {
      const next = prev === panel ? "none" : panel;
      if (next === "link-existing") {
        void loadDirectory(directoryQuery);
      }
      return next;
    });
  };

  const handleSubmitNewPoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setFeedbackMsg(null);

    const hasLat = latitude.trim() !== "";
    const hasLon = longitude.trim() !== "";
    if (hasLat !== hasLon) {
      setActionError("Informe latitude e longitude em conjunto ou deixe ambas vazias.");
      return;
    }

    const parsedLat = hasLat ? Number(latitude) : null;
    const parsedLon = hasLon ? Number(longitude) : null;
    if (
      (parsedLat !== null && !Number.isFinite(parsedLat)) ||
      (parsedLon !== null && !Number.isFinite(parsedLon))
    ) {
      setActionError("Informe coordenadas geográficas numéricas válidas.");
      return;
    }

    setIsSubmittingNew(true);
    try {
      await submitNewPointRequest({
        name,
        address,
        neighborhood,
        city,
        state: stateCode,
        latitude: parsedLat,
        longitude: parsedLon,
        openingHours,
        receivingCost,
        receivingCostDetails,
        requestNotes: newPointNotes,
      });
      setName("");
      setAddress("");
      setNeighborhood("");
      setReceivingCostDetails("");
      setLatitude("");
      setLongitude("");
      setNewPointNotes("");
      setActivePanel("none");
      setFeedbackMsg(
        "Solicitação de novo ponto enviada para análise administrativa. O local será vinculado após aprovação."
      );
      await loadRequests();
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Não foi possível enviar a solicitação de cadastro."
      );
    } finally {
      setIsSubmittingNew(false);
    }
  };

  const handleSearchDirectory = (e: React.FormEvent) => {
    e.preventDefault();
    void loadDirectory(directoryQuery);
  };

  const handleRequestLink = async (pointId: string, pointName: string) => {
    setActionError(null);
    setFeedbackMsg(null);
    setSubmittingPointId(pointId);
    try {
      await submitLinkExistingRequest(pointId, linkNotes);
      setLinkNotes("");
      setFeedbackMsg(
        `Solicitação de vínculo para "${pointName}" enviada com sucesso (status pendente).`
      );
      await Promise.all([loadRequests(), loadDirectory(directoryQuery)]);
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Não foi possível enviar a solicitação de vínculo."
      );
    } finally {
      setSubmittingPointId(null);
    }
  };

  return (
    <div className="space-y-6 mt-8">
      <div className="p-6 rounded-3xl bg-surface-card border border-edge-subtle space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold text-ink-heading">
              {hasAssignedPoints
                ? "Expandir gestão de locais"
                : "Informe qual ponto de coleta você administra"}
            </h2>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Solicite o cadastro de um novo ponto ou peça vínculo a um local já cadastrado. Todas
              as solicitações passam por análise administrativa antes de liberar edição ou publicação.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => handleOpenPanel("new-point")}
              aria-expanded={activePanel === "new-point"}
              className="px-4 py-2.5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg text-xs font-bold shadow-sm inline-flex items-center gap-2 transition-colors"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>Cadastrar meu ponto de coleta</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenPanel("link-existing")}
              aria-expanded={activePanel === "link-existing"}
              className="px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-strong text-ink-base text-xs font-bold inline-flex items-center gap-2 transition-colors"
            >
              <Link2 className="w-4 h-4 shrink-0 text-ink-accent" />
              <span>Solicitar gestão de ponto existente</span>
            </button>
          </div>
        </div>

        {actionError && (
          <div
            className="p-3.5 rounded-2xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
            role="alert"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        {feedbackMsg && (
          <div
            className="p-3.5 rounded-2xl bg-status-okBg border border-status-okBorder text-xs text-status-okFg flex items-start gap-2"
            role="status"
            aria-live="polite"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {activePanel === "new-point" && (
          <form
            onSubmit={(e) => void handleSubmitNewPoint(e)}
            className="p-5 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-4"
          >
            <div>
              <h3 className="text-sm font-extrabold text-ink-heading">
                Proposta de novo ponto de coleta
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Após aprovação do administrador, o ponto será criado inicialmente em rascunho
                (DRAFT) e vinculado à sua conta.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="mgr-req-name"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Nome do ponto
                </label>
                <input
                  id="mgr-req-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Cooperativa EcoSul"
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
              <div>
                <label
                  htmlFor="mgr-req-address"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Endereço completo
                </label>
                <input
                  id="mgr-req-address"
                  type="text"
                  required
                  minLength={4}
                  maxLength={280}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Rua, número e complemento"
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
              <div>
                <label
                  htmlFor="mgr-req-neighborhood"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Bairro
                </label>
                <input
                  id="mgr-req-neighborhood"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder="Ex.: Bancários"
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
              <div>
                <label
                  htmlFor="mgr-req-city"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Cidade
                </label>
                <input
                  id="mgr-req-city"
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
              <div>
                <label
                  htmlFor="mgr-req-state"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  UF
                </label>
                <input
                  id="mgr-req-state"
                  type="text"
                  required
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
              <div>
                <label
                  htmlFor="mgr-req-hours"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Horário de funcionamento
                </label>
                <input
                  id="mgr-req-hours"
                  type="text"
                  required
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
              <div>
                <label
                  htmlFor="mgr-req-cost"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Política de recebimento
                </label>
                <select
                  id="mgr-req-cost"
                  value={receivingCost}
                  onChange={(e) => setReceivingCost(e.target.value as ReceivingCostStatus)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                >
                  <option value="NOT_INFORMED">Não informado</option>
                  <option value="FREE">Gratuito</option>
                  <option value="PAID">Pago</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="mgr-req-lat"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Latitude (opcional)
                </label>
                <input
                  id="mgr-req-lat"
                  type="text"
                  inputMode="decimal"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  placeholder="-7.145"
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
              <div>
                <label
                  htmlFor="mgr-req-lon"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Longitude (opcional)
                </label>
                <input
                  id="mgr-req-lon"
                  type="text"
                  inputMode="decimal"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="-34.841"
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="mgr-req-cost-details"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Observação sobre taxa/recebimento (opcional)
                </label>
                <input
                  id="mgr-req-cost-details"
                  type="text"
                  maxLength={240}
                  value={receivingCostDetails}
                  onChange={(e) => setReceivingCostDetails(e.target.value)}
                  placeholder="Ex.: Gratuito para entregas residenciais"
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
              <div>
                <label
                  htmlFor="mgr-req-notes"
                  className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                >
                  Justificativa / informações adicionais (opcional)
                </label>
                <input
                  id="mgr-req-notes"
                  type="text"
                  maxLength={500}
                  value={newPointNotes}
                  onChange={(e) => setNewPointNotes(e.target.value)}
                  placeholder="Ex.: Responsável operacional pela unidade"
                  className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isSubmittingNew}
                className="px-5 py-2.5 rounded-xl bg-action-primary hover:bg-action-primaryHover disabled:opacity-60 text-action-primaryFg text-xs font-bold shadow-sm"
              >
                {isSubmittingNew ? "Enviando solicitação..." : "Enviar solicitação de cadastro"}
              </button>
              <button
                type="button"
                onClick={() => setActivePanel("none")}
                className="px-4 py-2.5 rounded-xl bg-surface-card border border-edge-strong text-xs font-bold text-ink-base hover:bg-surface-muted"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {activePanel === "link-existing" && (
          <div className="p-5 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-4">
            <div>
              <h3 className="text-sm font-extrabold text-ink-heading">
                Solicitar vínculo com ponto existente
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Localize o ponto pela identificação pública e envie o pedido de responsabilidade
                para aprovação administrativa.
              </p>
            </div>

            <form onSubmit={handleSearchDirectory} className="flex flex-wrap gap-2">
              <label htmlFor="mgr-directory-search" className="sr-only">
                Buscar ponto existente por nome, bairro ou cidade
              </label>
              <input
                id="mgr-directory-search"
                type="text"
                value={directoryQuery}
                onChange={(e) => setDirectoryQuery(e.target.value)}
                placeholder="Buscar por nome, endereço, bairro ou cidade"
                className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
              />
              <button
                type="submit"
                disabled={isLoadingDirectory}
                className="px-4 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs font-bold text-ink-base hover:bg-surface-muted inline-flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{isLoadingDirectory ? "Buscando..." : "Buscar pontos"}</span>
              </button>
            </form>

            <div>
              <label
                htmlFor="mgr-link-notes"
                className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
              >
                Justificativa do vínculo (opcional)
              </label>
              <input
                id="mgr-link-notes"
                type="text"
                maxLength={500}
                value={linkNotes}
                onChange={(e) => setLinkNotes(e.target.value)}
                placeholder="Ex.: Coordeno o ponto no turno da manhã"
                className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-sm text-ink-base"
              />
            </div>

            {isLoadingDirectory ? (
              <p className="text-xs text-ink-muted">Carregando pontos disponíveis...</p>
            ) : directoryPoints.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Nenhum ponto existente encontrado para o filtro informado.
              </p>
            ) : (
              <div className="space-y-2.5">
                {directoryPoints.map((pt) => (
                  <div
                    key={pt.id}
                    className="p-3.5 rounded-2xl bg-surface-card border border-edge-subtle flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink-heading inline-flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-ink-accent shrink-0" />
                          {pt.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-surface-muted text-ink-base border border-edge-subtle">
                          {pt.publication_status}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {pt.address} — {pt.neighborhood}, {pt.city}/{pt.state} ({pt.opening_hours})
                      </p>
                    </div>

                    {pt.already_assigned ? (
                      <span className="px-3 py-1.5 rounded-xl bg-status-okBg border border-status-okBorder text-status-okFg text-xs font-bold">
                        Já atribuído a você
                      </span>
                    ) : pt.has_pending_request ? (
                      <span className="px-3 py-1.5 rounded-xl bg-status-warnBg border border-status-warnBorder text-status-warnFg text-xs font-bold">
                        Solicitação pendente
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={submittingPointId === pt.id}
                        onClick={() => void handleRequestLink(pt.id, pt.name)}
                        className="px-3.5 py-2 rounded-xl bg-action-primary hover:bg-action-primaryHover disabled:opacity-60 text-action-primaryFg text-xs font-bold"
                      >
                        {submittingPointId === pt.id ? "Enviando..." : "Solicitar vínculo"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="p-6 rounded-3xl bg-surface-card border border-edge-subtle space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-ink-heading">Minhas solicitações</h2>
          <span className="text-xs font-bold text-ink-muted">
            {requests.length} registro(s)
          </span>
        </div>

        {requestsError && (
          <div
            className="p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg"
            role="alert"
          >
            {requestsError}
          </div>
        )}

        {isLoadingRequests ? (
          <p className="text-xs text-ink-muted">Carregando histórico de solicitações...</p>
        ) : requests.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Você ainda não enviou solicitações de novo ponto ou de vínculo.
          </p>
        ) : (
          <div className="space-y-3">
            {requests.map((req) => {
              const statusMeta = REQUEST_STATUS_STYLES[req.status];
              const pointTitle =
                req.request_type === "NEW_POINT"
                  ? req.proposed_name || "Novo ponto proposto"
                  : req.target_point?.name || "Ponto existente";
              const pointLocation =
                req.request_type === "NEW_POINT"
                  ? `${req.proposed_address || ""} — ${req.proposed_neighborhood || ""}, ${req.proposed_city || ""}/${req.proposed_state || ""}`
                  : req.target_point
                    ? `${req.target_point.address} — ${req.target_point.neighborhood}, ${req.target_point.city}/${req.target_point.state}`
                    : "";

              return (
                <div
                  key={req.id}
                  className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink-heading">{pointTitle}</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-surface-card border border-edge-subtle text-ink-muted">
                        {req.request_type === "NEW_POINT"
                          ? "Novo ponto"
                          : req.request_type === "CAPACITY_LIMIT_CHANGE"
                            ? "Alteração de capacidade máxima"
                            : "Vínculo a ponto existente"}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${statusMeta.className}`}
                    >
                      {statusMeta.icon}
                      <span>{statusMeta.label}</span>
                    </span>
                  </div>

                  {req.request_type === "CAPACITY_LIMIT_CHANGE" && (
                    <p className="text-xs text-ink-muted">
                      <strong className="text-ink-base">Material:</strong>{" "}
                      {req.target_material_name || "—"} ·{" "}
                      <strong className="text-ink-base">Novo limite proposto:</strong>{" "}
                      {req.proposed_max_capacity ?? "—"}
                    </p>
                  )}

                  {pointLocation && <p className="text-xs text-ink-muted">{pointLocation}</p>}

                  {req.request_notes && (
                    <p className="text-xs text-ink-muted">
                      <strong className="text-ink-base">Sua observação:</strong> {req.request_notes}
                    </p>
                  )}

                  {req.status === "REJECTED" && req.review_note && (
                    <p className="text-xs text-status-errFg bg-status-errBg border border-status-errBorder rounded-xl px-3 py-2">
                      <strong>Motivo da rejeição:</strong> {req.review_note}
                    </p>
                  )}

                  {req.status === "APPROVED" && req.review_note && (
                    <p className="text-xs text-status-okFg bg-status-okBg border border-status-okBorder rounded-xl px-3 py-2">
                      <strong>Observação da análise:</strong> {req.review_note}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
