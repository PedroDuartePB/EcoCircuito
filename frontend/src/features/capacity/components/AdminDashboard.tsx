import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, PlusCircle, Shield, Trash2, UserPlus } from "lucide-react";
import { ApiError } from "../../../api/client";
import {
  type AdminPointOverview,
  type AdminPointRequest,
  type AssignedManagerSummary,
  type AuthenticatedUser,
  type PublicationStatus,
  type ReceivingCostStatus,
} from "../../../shared/types/domain";
import {
  assignManagerToPoint,
  createAdminPoint,
  fetchAdminPoints,
  fetchAdminRequests,
  fetchAssignableManagers,
  removeManagerFromPoint,
  updateAdminPointVerification,
} from "../services/capacityService";
import { AdminRequestsPanel } from "./AdminRequestsPanel";
import { PointCapacityEditor } from "./PointCapacityEditor";

interface AdminDashboardProps {
  currentUser?: AuthenticatedUser | null;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ currentUser = null }) => {
  const [points, setPoints] = useState<AdminPointOverview[]>([]);
  const [managers, setManagers] = useState<AssignedManagerSummary[]>([]);
  const [requests, setRequests] = useState<AdminPointRequest[]>([]);
  const [selectedManagerByPoint, setSelectedManagerByPoint] = useState<Record<string, string>>({});
  const [editingCapacityPointId, setEditingCapacityPointId] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Formulário de cadastro administrativo mínimo de ponto
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState("João Pessoa");
  const [stateCode, setStateCode] = useState("PB");
  const [openingHours, setOpeningHours] = useState("Seg a Sex, 08h às 17h");
  const [receivingCost, setReceivingCost] = useState<ReceivingCostStatus>("NOT_INFORMED");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const loadAdminData = async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [pts, mgrs, reqs] = await Promise.all([
        fetchAdminPoints(signal),
        fetchAssignableManagers(signal),
        fetchAdminRequests(undefined, signal),
      ]);
      setPoints(pts);
      setManagers(mgrs);
      setRequests(reqs);
      if (mgrs.length > 0) {
        setSelectedManagerByPoint((prev) => {
          const next = { ...prev };
          for (const pt of pts) {
            if (!next[pt.id]) {
              next[pt.id] = mgrs[0].id;
            }
          }
          return next;
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_ABORTED") {
        return;
      }
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar o painel administrativo."
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadAdminData(controller.signal);
    return () => controller.abort();
  }, []);

  const handleCreatePoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);

    const hasLat = latitude.trim() !== "";
    const hasLon = longitude.trim() !== "";
    if (hasLat !== hasLon) {
      setErrorMsg("Informe latitude e longitude juntas ou deixe ambas vazias.");
      return;
    }

    const parsedLat = hasLat ? Number(latitude) : null;
    const parsedLon = hasLon ? Number(longitude) : null;
    if (
      (parsedLat !== null && !Number.isFinite(parsedLat)) ||
      (parsedLon !== null && !Number.isFinite(parsedLon))
    ) {
      setErrorMsg("Informe coordenadas numéricas válidas.");
      return;
    }

    setIsCreating(true);
    try {
      const created = await createAdminPoint({
        name,
        address,
        neighborhood,
        city,
        state: stateCode,
        latitude: parsedLat,
        longitude: parsedLon,
        openingHours,
        receivingCost,
      });
      setName("");
      setAddress("");
      setNeighborhood("");
      setLatitude("");
      setLongitude("");
      setFeedbackMsg(`Ponto "${created.name}" criado com status inicial DRAFT.`);
      await loadAdminData();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Não foi possível cadastrar o ponto."
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleVerifyStatus = async (pointId: string, nextStatus: PublicationStatus) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await updateAdminPointVerification(pointId, nextStatus);
      setFeedbackMsg(`Status de publicação atualizado para ${nextStatus}.`);
      await loadAdminData();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Falha ao atualizar status de publicação."
      );
    }
  };

  const handleAssignManager = async (pointId: string) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    const managerId = selectedManagerByPoint[pointId];
    if (!managerId) {
      setErrorMsg("Selecione um gestor POINT_MANAGER antes de atribuir.");
      return;
    }
    try {
      const assigned = await assignManagerToPoint(pointId, managerId);
      setFeedbackMsg(`Gestor ${assigned.email} atribuído com sucesso.`);
      await loadAdminData();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Não foi possível atribuir o gestor."
      );
    }
  };

  const handleRemoveManager = async (pointId: string, userId: string) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await removeManagerFromPoint(pointId, userId);
      setFeedbackMsg("Vínculo de responsável removido.");
      await loadAdminData();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Não foi possível remover o responsável."
      );
    }
  };

  return (
    <section
      className="py-10 sm:py-14 bg-surface-subtle"
      aria-labelledby="admin-dashboard-heading"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-ink-accent inline-flex items-center gap-1.5 mb-1">
            <Shield className="w-3.5 h-3.5" />
            Área Administrativa Privada
          </span>
          <h1
            id="admin-dashboard-heading"
            className="text-2xl sm:text-3xl font-extrabold text-ink-heading"
          >
            Painel Administrativo
          </h1>
          {currentUser && (
            <p className="text-xs sm:text-sm text-ink-muted mt-1">
              Administrador(a) autenticado(a):{" "}
              <strong className="text-ink-base">
                {currentUser.display_name || currentUser.email}
              </strong>
            </p>
          )}
        </div>

        {errorMsg && (
          <div
            className="p-4 rounded-2xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
            role="alert"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {feedbackMsg && (
          <div
            className="p-4 rounded-2xl bg-status-okBg border border-status-okBorder text-xs text-status-okFg flex items-start gap-2"
            role="status"
            aria-live="polite"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        <AdminRequestsPanel
          requests={requests}
          onRequestDecided={() => loadAdminData()}
          onFeedback={(msg) => {
            setErrorMsg(null);
            setFeedbackMsg(msg);
          }}
          onError={(msg) => {
            setFeedbackMsg(null);
            setErrorMsg(msg);
          }}
        />

        <form
          onSubmit={(e) => void handleCreatePoint(e)}
          className="p-6 rounded-3xl bg-surface-card border border-edge-subtle space-y-4"
        >
          <h3 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-ink-accent" />
            Cadastrar ponto de coleta (inicia como DRAFT)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="admin-point-name"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Nome do ponto
              </label>
              <input
                id="admin-point-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="EcoPonto Centro"
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base"
              />
            </div>

            <div>
              <label
                htmlFor="admin-point-address"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Endereço
              </label>
              <input
                id="admin-point-address"
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Av. Epitácio Pessoa, 1200"
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base"
              />
            </div>

            <div>
              <label
                htmlFor="admin-point-neighborhood"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Bairro
              </label>
              <input
                id="admin-point-neighborhood"
                type="text"
                required
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder="Expedicionários"
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base"
              />
            </div>

            <div>
              <label
                htmlFor="admin-point-city"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Cidade
              </label>
              <input
                id="admin-point-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base"
              />
            </div>

            <div>
              <label
                htmlFor="admin-point-state"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                UF / Estado
              </label>
              <input
                id="admin-point-state"
                type="text"
                required
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base"
              />
            </div>

            <div>
              <label
                htmlFor="admin-point-hours"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Horário de funcionamento
              </label>
              <input
                id="admin-point-hours"
                type="text"
                required
                value={openingHours}
                onChange={(e) => setOpeningHours(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base"
              />
            </div>

            <div>
              <label
                htmlFor="admin-point-cost"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Custo de recebimento
              </label>
              <select
                id="admin-point-cost"
                value={receivingCost}
                onChange={(e) => setReceivingCost(e.target.value as ReceivingCostStatus)}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base"
              >
                <option value="NOT_INFORMED">Não informado</option>
                <option value="FREE">Gratuito</option>
                <option value="PAID">Pago</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="admin-point-lat"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Latitude (opcional)
              </label>
              <input
                id="admin-point-lat"
                type="number"
                step="any"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                placeholder="-7.1195"
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base"
              />
            </div>

            <div>
              <label
                htmlFor="admin-point-lon"
                className="block text-xs font-bold text-ink-base mb-1"
              >
                Longitude (opcional)
              </label>
              <input
                id="admin-point-lon"
                type="number"
                step="any"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                placeholder="-34.845"
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-sm text-ink-base"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isCreating}
            className="px-6 py-2.5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm shadow-sm disabled:opacity-60"
          >
            {isCreating ? "Cadastrando..." : "Criar ponto (DRAFT)"}
          </button>
        </form>

        <div className="space-y-4">
          <h3 className="text-base font-extrabold text-ink-heading">
            Pontos cadastrados ({points.length})
          </h3>

          {isLoading && points.length === 0 ? (
            <div className="p-6 rounded-2xl bg-surface-card border border-edge-subtle text-sm text-ink-muted">
              Carregando pontos e gestores...
            </div>
          ) : points.length === 0 ? (
            <div className="p-6 rounded-2xl bg-surface-card border border-edge-subtle text-sm text-ink-muted">
              Nenhum ponto cadastrado no PostgreSQL ainda.
            </div>
          ) : (
            points.map((pt) => (
              <div
                key={pt.id}
                className="p-5 rounded-3xl bg-surface-card border border-edge-subtle space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-extrabold text-ink-heading">{pt.name}</h4>
                      <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-surface-muted border border-edge-subtle text-ink-base">
                        {pt.publication_status}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-surface-subtle border border-edge-subtle text-ink-muted">
                        Capacidade: {pt.capacity_status} ({pt.configured_materials_count})
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted mt-1">
                      {pt.address} — {pt.neighborhood}, {pt.city}/{pt.state}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {pt.publication_status !== "VERIFIED" && (
                      <button
                        type="button"
                        onClick={() => void handleVerifyStatus(pt.id, "VERIFIED")}
                        className="px-3 py-1.5 rounded-xl bg-status-okBg text-status-okFg border border-status-okBorder text-xs font-bold"
                      >
                        Verificar / Publicar
                      </button>
                    )}
                    {pt.publication_status !== "SUSPENDED" && (
                      <button
                        type="button"
                        onClick={() => void handleVerifyStatus(pt.id, "SUSPENDED")}
                        className="px-3 py-1.5 rounded-xl bg-status-warnBg text-status-warnFg border border-status-warnBorder text-xs font-bold"
                      >
                        Suspender
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingCapacityPointId((prev) => (prev === pt.id ? null : pt.id))
                      }
                      className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-edge-strong text-xs font-bold text-ink-base"
                    >
                      {editingCapacityPointId === pt.id
                        ? "Ocultar capacidades"
                        : "Gerenciar capacidade"}
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-edge-subtle space-y-2">
                  <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                    Responsáveis atribuídos
                  </p>
                  {pt.managers.length === 0 ? (
                    <p className="text-xs text-ink-muted">Nenhum gestor vinculado.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {pt.managers.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-subtle border border-edge-subtle text-xs text-ink-base"
                        >
                          <span>{m.display_name ? `${m.display_name} (${m.email})` : m.email}</span>
                          <button
                            type="button"
                            onClick={() => void handleRemoveManager(pt.id, m.id)}
                            aria-label={`Remover ${m.email} do ponto ${pt.name}`}
                            className="text-status-errFg hover:opacity-80"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {managers.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <select
                        aria-label={`Selecionar gestor para ${pt.name}`}
                        value={selectedManagerByPoint[pt.id] || ""}
                        onChange={(e) =>
                          setSelectedManagerByPoint((prev) => ({
                            ...prev,
                            [pt.id]: e.target.value,
                          }))
                        }
                        className="px-3 py-2 rounded-xl bg-surface-subtle border border-edge-subtle text-xs font-semibold text-ink-base"
                      >
                        {managers.map((mgr) => (
                          <option key={mgr.id} value={mgr.id}>
                            {mgr.display_name ? `${mgr.display_name} (${mgr.email})` : mgr.email}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleAssignManager(pt.id)}
                        className="px-3.5 py-2 rounded-xl bg-action-primary text-action-primaryFg text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Atribuir gestor</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-ink-muted">
                      Nenhuma conta POINT_MANAGER ativa cadastrada ainda (provisione via CLI
                      administrativa).
                    </p>
                  )}
                </div>

                {editingCapacityPointId === pt.id && (
                  <div className="pt-4 border-t border-edge-subtle">
                    <PointCapacityEditor
                      pointId={pt.id}
                      mode="admin"
                      onCapacitySaved={() => void loadAdminData()}
                    />
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
};
