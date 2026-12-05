import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  PlusCircle,
  Shield,
  Trash2,
  UserPlus,
} from "lucide-react";
import { ApiError } from "../../../api/client";
import { DEFAULT_REGION } from "../../../shared/config/regionConfig";
import {
  type AdminPointOverview,
  type AdminPointRequest,
  type AdminPointSuggestion,
  type AssignedManagerSummary,
  type AuthenticatedUser,
  type PublicationStatus,
  type ReceivingCostStatus,
  type WeekDayKey,
  type WeeklyOpeningHours,
} from "../../../shared/types/domain";
import {
  detectGeoAddressInconsistency,
  normalizeGeoText,
  validatePointInfoForm,
} from "../../../shared/utils/geoConsistency";
import {
  cloneWeeklyHours,
  formatLegacyOrUnknownHours,
  formatWeeklySummary,
  getWeeklyDayRows,
  validateAndNormalizeWeeklyHours,
} from "../../../shared/utils/openingHours";
import { fetchAdminSuggestions } from "../../search/services/searchService";
import {
  assignManagerToPoint,
  createAdminPoint,
  fetchAdminPoints,
  fetchAdminRequests,
  fetchAssignableManagers,
  removeManagerFromPoint,
  updateAdminPointInfo,
  updateAdminPointLocation,
  updateAdminPointOpeningHours,
  updateAdminPointVerification,
} from "../services/capacityService";
import { AdminEducationPanel } from "../../education/components/AdminEducationPanel";
import { AdminScoringPanel } from "../../registry/components/AdminScoringPanel";
import { AdminDisposalLimitsPanel } from "../../registry/components/AdminDisposalLimitsPanel";
import { AdminRequestsPanel } from "./AdminRequestsPanel";
import { AdminSuggestionsPanel } from "./AdminSuggestionsPanel";
import { PointCapacityEditor } from "./PointCapacityEditor";
import { type PointInfoDraft, PointInfoEditor } from "./PointInfoEditor";
import { WeeklyScheduleEditor } from "./WeeklyScheduleEditor";

interface AdminDashboardProps {
  currentUser?: AuthenticatedUser | null;
  onPublicCatalogChanged?: () => void;
}

const parseCoordinateInput = (raw: string): number | null => {
  const trimmed = raw.trim();
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser = null,
  onPublicCatalogChanged,
}) => {
  const [points, setPoints] = useState<AdminPointOverview[]>([]);
  const [managers, setManagers] = useState<AssignedManagerSummary[]>([]);
  const [requests, setRequests] = useState<AdminPointRequest[]>([]);
  const [suggestions, setSuggestions] = useState<AdminPointSuggestion[]>([]);
  const [selectedManagerByPoint, setSelectedManagerByPoint] = useState<Record<string, string>>({});
  const [editingCapacityPointId, setEditingCapacityPointId] = useState<string | null>(null);
  const [editingLocationPointId, setEditingLocationPointId] = useState<string | null>(null);
  const [editLat, setEditLat] = useState("");
  const [editLon, setEditLon] = useState("");
  const [confirmEditLocation, setConfirmEditLocation] = useState(false);
  const [savingLocationPointId, setSavingLocationPointId] = useState<string | null>(null);
  const [locationFeedbackByPointId, setLocationFeedbackByPointId] = useState<
    Record<string, string>
  >({});
  const [locationErrorByPointId, setLocationErrorByPointId] = useState<Record<string, string>>({});
  const [editingHoursPointId, setEditingHoursPointId] = useState<string | null>(null);
  const [draftWeeklyHours, setDraftWeeklyHours] = useState<WeeklyOpeningHours>(() =>
    cloneWeeklyHours(null)
  );
  const [savingHoursPointId, setSavingHoursPointId] = useState<string | null>(null);
  const [hoursFeedbackByPointId, setHoursFeedbackByPointId] = useState<Record<string, string>>({});
  const [hoursErrorByPointId, setHoursErrorByPointId] = useState<Record<string, string>>({});
  const [editingInfoPointId, setEditingInfoPointId] = useState<string | null>(null);
  const [draftPointInfo, setDraftPointInfo] = useState<PointInfoDraft | null>(null);
  const [savingInfoPointId, setSavingInfoPointId] = useState<string | null>(null);
  const [infoFeedbackByPointId, setInfoFeedbackByPointId] = useState<Record<string, string>>({});
  const [infoErrorByPointId, setInfoErrorByPointId] = useState<Record<string, string>>({});
  const [geoReviewRecommendedByPointId, setGeoReviewRecommendedByPointId] = useState<
    Record<string, boolean>
  >({});

  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Formulário de cadastro administrativo mínimo de ponto
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState<string>(DEFAULT_REGION.city);
  const [stateCode, setStateCode] = useState<string>(DEFAULT_REGION.state);
  const [openingHours, setOpeningHours] = useState("Seg a Sex, 08h às 17h");
  const [receivingCost, setReceivingCost] = useState<ReceivingCostStatus>("NOT_INFORMED");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const loadAdminData = async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [pts, mgrs, reqs, sugs] = await Promise.all([
        fetchAdminPoints(signal),
        fetchAssignableManagers(signal),
        fetchAdminRequests(undefined, signal),
        fetchAdminSuggestions(undefined, signal),
      ]);
      setPoints(pts);
      setManagers(mgrs);
      setRequests(reqs);
      setSuggestions(sugs);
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
      onPublicCatalogChanged?.();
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

  const setPointLocationError = (pointId: string, detail?: string) => {
    const baseMessage =
      "Não foi possível atualizar a localização. Verifique os dados e tente novamente.";
    const fullMessage = detail ? `${baseMessage} (${detail})` : baseMessage;
    setLocationErrorByPointId((prev) => ({ ...prev, [pointId]: fullMessage }));
  };

  const handleOpenLocationEditor = (pt: AdminPointOverview) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setLocationErrorByPointId((prev) => {
      const next = { ...prev };
      delete next[pt.id];
      return next;
    });
    if (editingLocationPointId === pt.id) {
      setEditingLocationPointId(null);
      return;
    }
    setEditingLocationPointId(pt.id);
    setEditLat(pt.latitude !== null ? String(pt.latitude) : "");
    setEditLon(pt.longitude !== null ? String(pt.longitude) : "");
    setConfirmEditLocation(false);
  };

  const handleSavePointLocation = async (e: React.FormEvent, pointId: string) => {
    e.preventDefault();
    if (savingLocationPointId === pointId) {
      return;
    }
    setErrorMsg(null);
    setFeedbackMsg(null);
    setLocationErrorByPointId((prev) => {
      const next = { ...prev };
      delete next[pointId];
      return next;
    });
    setLocationFeedbackByPointId((prev) => {
      const next = { ...prev };
      delete next[pointId];
      return next;
    });

    const hasLat = editLat.trim() !== "";
    const hasLon = editLon.trim() !== "";
    if (!hasLat || !hasLon) {
      setPointLocationError(pointId, "Informe latitude e longitude válidas.");
      return;
    }
    const parsedLat = parseCoordinateInput(editLat);
    const parsedLon = parseCoordinateInput(editLon);
    if (
      parsedLat === null ||
      parsedLon === null ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLon < -180 ||
      parsedLon > 180
    ) {
      setPointLocationError(
        pointId,
        "Informe latitude entre -90 e 90 e longitude entre -180 e 180."
      );
      return;
    }
    if (!confirmEditLocation) {
      setPointLocationError(
        pointId,
        "Confirme explicitamente as coordenadas geográficas antes de salvar."
      );
      return;
    }

    setSavingLocationPointId(pointId);
    try {
      const updated = await updateAdminPointLocation({
        pointId,
        latitude: parsedLat,
        longitude: parsedLon,
        confirmLocation: true,
      });
      if (updated.latitude === null || updated.longitude === null) {
        throw new Error("O servidor não retornou coordenadas geográficas persistidas.");
      }
      setPoints((prev) =>
        prev.map((item) =>
          item.id === pointId
            ? {
                ...item,
                latitude: updated.latitude,
                longitude: updated.longitude,
                publication_status: updated.publication_status,
                updated_at: updated.updated_at,
              }
            : item
        )
      );
      setEditingLocationPointId(null);
      setGeoReviewRecommendedByPointId((prev) => {
        const next = { ...prev };
        delete next[pointId];
        return next;
      });
      setLocationFeedbackByPointId((prev) => ({
        ...prev,
        [pointId]: `Localização atualizada com sucesso. (${updated.latitude?.toFixed(5)}, ${updated.longitude?.toFixed(5)})`,
      }));
      onPublicCatalogChanged?.();
      await loadAdminData();
    } catch (err) {
      const detail = err instanceof ApiError ? err.message : undefined;
      setPointLocationError(pointId, detail);
    } finally {
      setSavingLocationPointId(null);
    }
  };

  const setPointHoursError = (pointId: string, detail?: string) => {
    const baseMessage =
      "Não foi possível atualizar os horários. Verifique os dados e tente novamente.";
    const fullMessage = detail ? `${baseMessage} (${detail})` : baseMessage;
    setHoursErrorByPointId((prev) => ({ ...prev, [pointId]: fullMessage }));
  };

  const handleOpenHoursEditor = (pt: AdminPointOverview) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setHoursErrorByPointId((prev) => {
      const next = { ...prev };
      delete next[pt.id];
      return next;
    });
    if (editingHoursPointId === pt.id) {
      setEditingHoursPointId(null);
      return;
    }
    setEditingHoursPointId(pt.id);
    setDraftWeeklyHours(cloneWeeklyHours(pt.weekly_hours));
  };

  const handleDayModeSelect = (
    day: WeekDayKey,
    option: "NOT_INFORMED" | "CLOSED" | "OPEN_24H" | "CUSTOM_1" | "CUSTOM_2"
  ) => {
    setDraftWeeklyHours((prev) => {
      const current = prev[day];
      if (option === "NOT_INFORMED" || option === "CLOSED" || option === "OPEN_24H") {
        return { ...prev, [day]: { mode: option, intervals: [] } };
      }
      if (option === "CUSTOM_1") {
        const first = current?.intervals?.[0] ?? { start: "", end: "" };
        return { ...prev, [day]: { mode: "CUSTOM", intervals: [first] } };
      }
      const first = current?.intervals?.[0] ?? { start: "", end: "" };
      const second = current?.intervals?.[1] ?? { start: "", end: "" };
      return { ...prev, [day]: { mode: "CUSTOM", intervals: [first, second] } };
    });
  };

  const handleDayIntervalChange = (
    day: WeekDayKey,
    index: number,
    field: "start" | "end",
    value: string
  ) => {
    setDraftWeeklyHours((prev) => {
      const current = prev[day];
      const nextIntervals = [...(current?.intervals ?? [])];
      const existing = nextIntervals[index] ?? { start: "", end: "" };
      nextIntervals[index] = { ...existing, [field]: value };
      return { ...prev, [day]: { mode: "CUSTOM", intervals: nextIntervals } };
    });
  };

  const handleApplyScheduleToDays = (sourceDay: WeekDayKey, targetDays: WeekDayKey[]) => {
    setDraftWeeklyHours((prev) => {
      const source = prev[sourceDay];
      if (!source) {
        return prev;
      }
      const next = { ...prev };
      for (const target of targetDays) {
        next[target] = {
          mode: source.mode,
          intervals: source.intervals.map((it) => ({ ...it })),
        };
      }
      return next;
    });
  };

  const handleSavePointHours = async (e: React.FormEvent, pt: AdminPointOverview) => {
    e.preventDefault();
    if (savingHoursPointId === pt.id) {
      return;
    }
    setErrorMsg(null);
    setFeedbackMsg(null);
    setHoursErrorByPointId((prev) => {
      const next = { ...prev };
      delete next[pt.id];
      return next;
    });
    setHoursFeedbackByPointId((prev) => {
      const next = { ...prev };
      delete next[pt.id];
      return next;
    });

    const { normalized, error } = validateAndNormalizeWeeklyHours(draftWeeklyHours);
    if (!normalized || error) {
      setPointHoursError(pt.id, error ?? undefined);
      return;
    }

    setSavingHoursPointId(pt.id);
    try {
      const updated = await updateAdminPointOpeningHours(pt.id, normalized, pt.updated_at);
      setPoints((prev) =>
        prev.map((item) =>
          item.id === pt.id
            ? {
                ...item,
                opening_hours: updated.opening_hours,
                weekly_hours: updated.weekly_hours ?? null,
                updated_at: updated.updated_at,
              }
            : item
        )
      );
      setEditingHoursPointId(null);
      setHoursFeedbackByPointId((prev) => ({
        ...prev,
        [pt.id]: "Horários de funcionamento atualizados com sucesso.",
      }));
      onPublicCatalogChanged?.();
      await loadAdminData();
    } catch (err) {
      const detail = err instanceof ApiError ? err.message : undefined;
      setPointHoursError(pt.id, detail);
    } finally {
      setSavingHoursPointId(null);
    }
  };

  const setPointInfoError = (pointId: string, detail?: string) => {
    const baseMessage = "Não foi possível atualizar as informações.";
    const fullMessage = detail ? `${baseMessage} (${detail})` : baseMessage;
    setInfoErrorByPointId((prev) => ({ ...prev, [pointId]: fullMessage }));
  };

  const handleOpenInfoEditor = (pt: AdminPointOverview) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setInfoErrorByPointId((prev) => {
      const next = { ...prev };
      delete next[pt.id];
      return next;
    });
    if (editingInfoPointId === pt.id) {
      setEditingInfoPointId(null);
      setDraftPointInfo(null);
      return;
    }
    setEditingInfoPointId(pt.id);
    setDraftPointInfo({
      name: pt.name,
      address: pt.address,
      neighborhood: pt.neighborhood,
      city: pt.city,
      state: pt.state,
      receivingCost: pt.receiving_cost,
      receivingCostDetails: pt.receiving_cost_details ?? "",
      confirmLocationConsistency: false,
    });
  };

  const handleSavePointInfo = async (e: React.FormEvent, pt: AdminPointOverview) => {
    e.preventDefault();
    if (!draftPointInfo || savingInfoPointId === pt.id) {
      return;
    }
    setErrorMsg(null);
    setFeedbackMsg(null);
    setInfoErrorByPointId((prev) => {
      const next = { ...prev };
      delete next[pt.id];
      return next;
    });
    setInfoFeedbackByPointId((prev) => {
      const next = { ...prev };
      delete next[pt.id];
      return next;
    });

    const validationError = validatePointInfoForm({
      name: draftPointInfo.name,
      address: draftPointInfo.address,
      neighborhood: draftPointInfo.neighborhood,
      city: draftPointInfo.city,
      state: draftPointInfo.state,
      receivingCostDetails: draftPointInfo.receivingCostDetails,
    });
    if (validationError) {
      setPointInfoError(pt.id, validationError);
      return;
    }

    const hasCoordinates = pt.latitude !== null && pt.longitude !== null;
    const addressChanged =
      normalizeGeoText(draftPointInfo.address) !== normalizeGeoText(pt.address) ||
      normalizeGeoText(draftPointInfo.neighborhood) !== normalizeGeoText(pt.neighborhood) ||
      normalizeGeoText(draftPointInfo.city) !== normalizeGeoText(pt.city) ||
      draftPointInfo.state.trim().toUpperCase() !== pt.state.trim().toUpperCase();

    if (hasCoordinates && addressChanged && !draftPointInfo.confirmLocationConsistency) {
      setPointInfoError(
        pt.id,
        "Confirme explicitamente que revisou a consistência entre o novo endereço e as coordenadas."
      );
      return;
    }

    setSavingInfoPointId(pt.id);
    try {
      const updated = await updateAdminPointInfo({
        pointId: pt.id,
        name: draftPointInfo.name,
        address: draftPointInfo.address,
        neighborhood: draftPointInfo.neighborhood,
        city: draftPointInfo.city,
        state: draftPointInfo.state,
        receivingCost: draftPointInfo.receivingCost,
        receivingCostDetails: draftPointInfo.receivingCostDetails.trim() || null,
        confirmLocationConsistency: draftPointInfo.confirmLocationConsistency,
        expectedUpdatedAt: pt.updated_at,
      });
      setPoints((prev) =>
        prev.map((item) =>
          item.id === pt.id
            ? {
                ...item,
                name: updated.name,
                address: updated.address,
                neighborhood: updated.neighborhood,
                city: updated.city,
                state: updated.state,
                receiving_cost: updated.receiving_cost,
                receiving_cost_details: updated.receiving_cost_details,
                updated_at: updated.updated_at,
              }
            : item
        )
      );
      if (hasCoordinates && addressChanged) {
        setGeoReviewRecommendedByPointId((prev) => ({ ...prev, [pt.id]: true }));
      }
      setEditingInfoPointId(null);
      setDraftPointInfo(null);
      setInfoFeedbackByPointId((prev) => ({
        ...prev,
        [pt.id]: "Informações do ponto atualizadas com sucesso.",
      }));
      onPublicCatalogChanged?.();
      await loadAdminData();
    } catch (err) {
      const detail = err instanceof ApiError ? err.message : undefined;
      setPointInfoError(pt.id, detail);
    } finally {
      setSavingInfoPointId(null);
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

        <AdminSuggestionsPanel
          suggestions={suggestions}
          allPoints={points}
          onSuggestionModerated={() => loadAdminData()}
          onFeedback={(msg) => {
            setErrorMsg(null);
            setFeedbackMsg(msg);
          }}
          onError={(msg) => {
            setFeedbackMsg(null);
            setErrorMsg(msg);
          }}
        />

        <AdminEducationPanel
          onFeedback={(msg) => {
            setErrorMsg(null);
            setFeedbackMsg(msg);
          }}
          onError={(msg) => {
            setFeedbackMsg(null);
            setErrorMsg(msg);
          }}
        />

        <AdminScoringPanel
          onFeedback={(msg) => {
            setErrorMsg(null);
            setFeedbackMsg(msg);
          }}
          onError={(msg) => {
            setFeedbackMsg(null);
            setErrorMsg(msg);
          }}
        />

        <AdminDisposalLimitsPanel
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
                      {pt.latitude !== null && pt.longitude !== null ? (
                        <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-surface-subtle border border-edge-subtle text-ink-base">
                          Coordenadas: {pt.latitude.toFixed(5)}, {pt.longitude.toFixed(5)}
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-status-warnBg border border-status-warnBorder text-status-warnFg">
                          Sem coordenadas (fora do mapa)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted mt-1">
                      {pt.address} — {pt.neighborhood}, {pt.city}/{pt.state}
                    </p>
                    {(() => {
                      const geoInconsistency = detectGeoAddressInconsistency({
                        city: pt.city,
                        state: pt.state,
                        latitude: pt.latitude,
                        longitude: pt.longitude,
                      });
                      const needsReview =
                        Boolean(geoInconsistency) || Boolean(geoReviewRecommendedByPointId[pt.id]);
                      if (!needsReview) return null;
                      return (
                        <div
                          role="status"
                          className="mt-2 p-2.5 rounded-xl bg-status-warnBg border border-status-warnBorder text-xs font-semibold text-status-warnFg flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="inline-flex items-start gap-1.5">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              {geoInconsistency ||
                                "Endereço alterado recentemente em ponto geolocalizado. Recomenda-se revisar as coordenadas antes da consulta pública."}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenLocationEditor(pt)}
                            className="px-2.5 py-1 rounded-lg bg-surface-card border border-edge-strong text-[11px] font-bold text-ink-base"
                          >
                            Revisar localização
                          </button>
                        </div>
                      );
                    })()}
                    <div className="mt-2 text-xs text-ink-base space-y-1">
                      <p className="inline-flex items-center gap-1.5 font-medium">
                        <Clock className="w-3.5 h-3.5 text-ink-accent shrink-0" />
                        <span>
                          <strong>Horário de funcionamento:</strong>{" "}
                          {pt.weekly_hours
                            ? formatWeeklySummary(pt.weekly_hours)
                            : formatLegacyOrUnknownHours(pt.opening_hours)}
                        </span>
                      </p>
                      {getWeeklyDayRows(pt.weekly_hours) && (
                        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-0.5 pl-5 text-[11px] text-ink-muted">
                          {getWeeklyDayRows(pt.weekly_hours)?.map((row) => (
                            <li key={row.day}>
                              <strong className="text-ink-base">{row.label}:</strong>{" "}
                              <span>{row.text}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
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
                      onClick={() => handleOpenLocationEditor(pt)}
                      className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-edge-strong text-xs font-bold text-ink-base"
                    >
                      {editingLocationPointId === pt.id
                        ? "Cancelar localização"
                        : pt.latitude === null || pt.longitude === null
                          ? "Definir localização"
                          : "Corrigir localização"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenInfoEditor(pt)}
                      className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-edge-strong text-xs font-bold text-ink-base"
                    >
                      {editingInfoPointId === pt.id ? "Cancelar informações" : "Editar informações"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenHoursEditor(pt)}
                      className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-edge-strong text-xs font-bold text-ink-base"
                    >
                      {editingHoursPointId === pt.id ? "Cancelar horários" : "Editar horários"}
                    </button>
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

                {locationFeedbackByPointId[pt.id] && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="p-3 rounded-xl bg-status-okBg border border-status-okBorder text-xs font-semibold text-status-okFg flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{locationFeedbackByPointId[pt.id]}</span>
                  </div>
                )}

                {locationErrorByPointId[pt.id] && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs font-semibold text-status-errFg flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{locationErrorByPointId[pt.id]}</span>
                  </div>
                )}

                {editingLocationPointId === pt.id && (
                  <form
                    noValidate
                    onSubmit={(e) => void handleSavePointLocation(e, pt.id)}
                    aria-busy={savingLocationPointId === pt.id}
                    className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor={`adm-loc-lat-${pt.id}`}
                          className="block text-[11px] font-bold uppercase text-ink-base mb-1"
                        >
                          Latitude (WGS84)
                        </label>
                        <input
                          id={`adm-loc-lat-${pt.id}`}
                          type="text"
                          required
                          value={editLat}
                          onChange={(e) => setEditLat(e.target.value)}
                          placeholder="-6.81136"
                          className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`adm-loc-lon-${pt.id}`}
                          className="block text-[11px] font-bold uppercase text-ink-base mb-1"
                        >
                          Longitude (WGS84)
                        </label>
                        <input
                          id={`adm-loc-lon-${pt.id}`}
                          type="text"
                          required
                          value={editLon}
                          onChange={(e) => setEditLon(e.target.value)}
                          placeholder="-35.07543"
                          className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
                        />
                      </div>
                    </div>
                    <label className="flex items-start gap-2 text-xs text-ink-base cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmEditLocation}
                        onChange={(e) => setConfirmEditLocation(e.target.checked)}
                        className="mt-0.5 rounded border-edge-strong"
                      />
                      <span>
                        Confirmo que as coordenadas correspondem ao endereço real deste ponto.
                      </span>
                    </label>
                    <button
                      type="submit"
                      disabled={savingLocationPointId === pt.id}
                      className="px-4 py-2 rounded-xl bg-action-primary text-action-primaryFg text-xs font-bold disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {savingLocationPointId === pt.id
                        ? "Salvando localização..."
                        : "Confirmar e salvar localização"}
                    </button>
                    {savingLocationPointId === pt.id && (
                      <p
                        role="status"
                        aria-live="polite"
                        className="text-xs font-semibold text-ink-base"
                      >
                        Salvando localização...
                      </p>
                    )}
                  </form>
                )}

                {hoursFeedbackByPointId[pt.id] && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="p-3 rounded-xl bg-status-okBg border border-status-okBorder text-xs font-semibold text-status-okFg flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p>{hoursFeedbackByPointId[pt.id]}</p>
                      <p className="font-normal mt-0.5">
                        Resumo salvo:{" "}
                        {pt.weekly_hours
                          ? formatWeeklySummary(pt.weekly_hours)
                          : formatLegacyOrUnknownHours(pt.opening_hours)}
                      </p>
                    </div>
                  </div>
                )}

                {hoursErrorByPointId[pt.id] && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs font-semibold text-status-errFg flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{hoursErrorByPointId[pt.id]}</span>
                  </div>
                )}

                {infoFeedbackByPointId[pt.id] && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="p-3 rounded-xl bg-status-okBg border border-status-okBorder text-xs font-semibold text-status-okFg flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{infoFeedbackByPointId[pt.id]}</span>
                  </div>
                )}

                {infoErrorByPointId[pt.id] && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs font-semibold text-status-errFg flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{infoErrorByPointId[pt.id]}</span>
                  </div>
                )}

                {editingInfoPointId === pt.id && draftPointInfo && (
                  <PointInfoEditor
                    point={pt}
                    draft={draftPointInfo}
                    isSaving={savingInfoPointId === pt.id}
                    onChange={setDraftPointInfo}
                    onOpenLocationEditor={() => {
                      setEditingInfoPointId(null);
                      setDraftPointInfo(null);
                      if (editingLocationPointId !== pt.id) {
                        handleOpenLocationEditor(pt);
                      }
                    }}
                    onSubmit={(e) => void handleSavePointInfo(e, pt)}
                  />
                )}

                {editingHoursPointId === pt.id && (
                  <WeeklyScheduleEditor
                    pointId={pt.id}
                    draftWeeklyHours={draftWeeklyHours}
                    isSaving={savingHoursPointId === pt.id}
                    onChangeDayMode={handleDayModeSelect}
                    onChangeDayInterval={handleDayIntervalChange}
                    onApplyScheduleToDays={handleApplyScheduleToDays}
                    onSubmit={(e) => void handleSavePointHours(e, pt)}
                  />
                )}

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
