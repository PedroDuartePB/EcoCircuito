import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  History,
  Lock,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { ApiError } from "../../../api/client";
import {
  type ManagerPointCapacityDetails,
  type MaterialUnit,
  type PublicCapacityStatus,
} from "../../../shared/types/domain";
import {
  fetchManagerPointCapacity,
  submitCapacityLimitRequest,
  updateAdminMaxCapacity,
  updatePointCapacity,
} from "../services/capacityService";

interface PointCapacityEditorProps {
  pointId: string;
  mode?: "manager" | "admin";
  onCapacitySaved?: () => void;
  onLimitRequestSubmitted?: () => void;
}

const STATUS_BADGE_MAP: Record<
  PublicCapacityStatus,
  { label: string; badgeClass: string }
> = {
  AVAILABLE: {
    label: "Disponível (< 80%)",
    badgeClass: "bg-status-okBg text-status-okFg border-status-okBorder",
  },
  NEAR_LIMIT: {
    label: "Quase cheio (80% – 99%)",
    badgeClass: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  },
  FULL: {
    label: "Lotado (>= 100%)",
    badgeClass: "bg-status-errBg text-status-errFg border-status-errBorder",
  },
  NOT_INFORMED: {
    label: "Não informado",
    badgeClass: "bg-surface-muted text-ink-base border-edge-subtle",
  },
};

const UNIT_LABELS: Record<MaterialUnit, string> = {
  KG: "kg",
  UNIT: "unidades",
  LITER: "litros",
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export const PointCapacityEditor: React.FC<PointCapacityEditorProps> = ({
  pointId,
  mode = "manager",
  onCapacitySaved,
  onLimitRequestSubmitted,
}) => {
  const [details, setDetails] = useState<ManagerPointCapacityDetails | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedMaterialId, setSelectedMaterialId] = useState("");
  const [maxCapacity, setMaxCapacity] = useState("100");
  const [currentVolume, setCurrentVolume] = useState("0");
  const [expectedVersion, setExpectedVersion] = useState<number | null>(null);
  const [unit, setUnit] = useState<MaterialUnit>("UNIT");

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  // Fluxo separado para alteração de capacidade máxima já estabelecida
  const [showLimitPanel, setShowLimitPanel] = useState(false);
  const [proposedLimit, setProposedLimit] = useState("");
  const [limitReason, setLimitReason] = useState("");
  const [isSubmittingLimit, setIsSubmittingLimit] = useState(false);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [limitSuccess, setLimitSuccess] = useState<string | null>(null);

  const resetLimitPanel = () => {
    setShowLimitPanel(false);
    setProposedLimit("");
    setLimitReason("");
    setLimitError(null);
  };

  const syncFormForMaterial = (
    loaded: ManagerPointCapacityDetails,
    materialId: string
  ) => {
    const existing = loaded.capacities.find((c) => c.material_id === materialId);
    const catalog = loaded.available_materials.find((m) => m.id === materialId);
    if (existing) {
      setUnit(existing.unit);
      setMaxCapacity(String(existing.max_capacity));
      setCurrentVolume(String(existing.current_volume));
      setExpectedVersion(existing.version);
      setProposedLimit(String(existing.max_capacity));
    } else if (catalog) {
      setUnit(catalog.default_unit);
      setMaxCapacity("100");
      setCurrentVolume("0");
      setExpectedVersion(null);
      setProposedLimit("");
    }
    setShowLimitPanel(false);
    setLimitReason("");
    setLimitError(null);
  };

  const loadDetails = async (signal?: AbortSignal) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await fetchManagerPointCapacity(pointId, signal);
      setDetails(data);
      const initialMaterial =
        selectedMaterialId &&
        data.available_materials.some((m) => m.id === selectedMaterialId)
          ? selectedMaterialId
          : data.capacities[0]?.material_id || data.available_materials[0]?.id || "";
      setSelectedMaterialId(initialMaterial);
      if (initialMaterial) {
        syncFormForMaterial(data, initialMaterial);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "REQUEST_ABORTED") {
        return;
      }
      setLoadError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar os dados operacionais do ponto."
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    setSaveError(null);
    setSaveSuccess(null);
    setLimitSuccess(null);
    resetLimitPanel();
    void loadDetails(controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointId]);

  const handleMaterialChange = (materialId: string) => {
    setSelectedMaterialId(materialId);
    setSaveError(null);
    setSaveSuccess(null);
    setLimitSuccess(null);
    if (details) {
      syncFormForMaterial(details, materialId);
    }
  };

  const existingRecord = details?.capacities.find((c) => c.material_id === selectedMaterialId);
  const hasPersistedPointOvercapacity = Boolean(
    details?.capacities.some(
      (c) => Boolean(c.is_overcapacity) || c.current_volume > c.max_capacity
    )
  );

  const parsedMax = Number(maxCapacity);
  const parsedVol = Number(currentVolume);
  const hasValidNumbers =
    Number.isFinite(parsedMax) && parsedMax > 0 && Number.isFinite(parsedVol) && parsedVol >= 0;

  const isMaxLocked = Boolean(existingRecord);
  const prevOvercapacity = Boolean(
    existingRecord && existingRecord.current_volume > existingRecord.max_capacity
  );

  const isFormOvercapacity = hasValidNumbers && parsedVol > parsedMax;
  const formExcess = isFormOvercapacity ? round2(parsedVol - parsedMax) : 0;

  const isCorrectiveReduction = Boolean(
    isFormOvercapacity &&
      prevOvercapacity &&
      existingRecord &&
      parsedVol < existingRecord.current_volume &&
      parsedMax === existingRecord.max_capacity
  );

  const blocksVolumeOverLimit = isFormOvercapacity && !isCorrectiveReduction;

  const isSaveDisabled =
    isSaving ||
    !selectedMaterialId ||
    !hasValidNumbers ||
    blocksVolumeOverLimit;

  const buildExceededMessage = (limitValue: number) =>
    `Este ponto suporta no máximo ${limitValue} ${UNIT_LABELS[unit]} deste material. Você não pode registrar uma quantidade superior ao limite permitido.`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    if (!Number.isFinite(parsedMax) || parsedMax <= 0) {
      setSaveError("Informe uma capacidade máxima válida maior que zero.");
      return;
    }
    if (!Number.isFinite(parsedVol) || parsedVol < 0) {
      setSaveError("O volume atual não pode ser negativo.");
      return;
    }

    if (existingRecord && parsedMax !== existingRecord.max_capacity) {
      setSaveError(
        "A capacidade máxima já foi configurada e não pode ser alterada diretamente neste formulário."
      );
      return;
    }

    if (blocksVolumeOverLimit) {
      setSaveError(buildExceededMessage(parsedMax));
      return;
    }

    setIsSaving(true);
    try {
      const updated = await updatePointCapacity({
        pointId,
        materialId: selectedMaterialId,
        unit,
        maxCapacity: parsedMax,
        currentVolume: parsedVol,
        expectedVersion,
      });
      setSaveSuccess(
        updated.is_overcapacity
          ? `Redução corretiva de ${updated.material_name} salva (excesso remanescente de ${updated.excess_volume ?? round2(updated.current_volume - updated.max_capacity)} ${UNIT_LABELS[updated.unit]}, versão ${updated.version}, status ${STATUS_BADGE_MAP[updated.status].label}).`
          : `Capacidade de ${updated.material_name} salva (versão ${updated.version}, status ${STATUS_BADGE_MAP[updated.status].label}).`
      );
      await loadDetails();
      onCapacitySaved?.();
    } catch (err) {
      setSaveError(
        err instanceof ApiError
          ? err.message
          : "Erro de conexão ao salvar a capacidade do ponto."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleLimitPanelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!existingRecord) {
      return;
    }
    setLimitError(null);
    setLimitSuccess(null);

    const parsedProposed = Number(proposedLimit);
    const trimmedReason = limitReason.trim();
    if (!Number.isFinite(parsedProposed) || parsedProposed <= 0) {
      setLimitError("Informe uma nova capacidade máxima válida maior que zero.");
      return;
    }
    if (parsedProposed === existingRecord.max_capacity) {
      setLimitError("A nova capacidade máxima deve ser diferente do limite atual.");
      return;
    }
    if (trimmedReason.length < 10) {
      setLimitError("Informe uma justificativa operacional válida com pelo menos 10 caracteres.");
      return;
    }

    setIsSubmittingLimit(true);
    try {
      if (mode === "admin") {
        const updated = await updateAdminMaxCapacity({
          pointId,
          materialId: existingRecord.material_id,
          newMaxCapacity: parsedProposed,
          expectedVersion: existingRecord.version,
          reason: trimmedReason,
        });
        setLimitSuccess(
          `Capacidade máxima de ${updated.material_name} ajustada para ${updated.max_capacity} ${UNIT_LABELS[updated.unit]} (v${updated.version}).`
        );
        resetLimitPanel();
        await loadDetails();
        onCapacitySaved?.();
      } else {
        await submitCapacityLimitRequest({
          pointId,
          materialId: existingRecord.material_id,
          proposedMaxCapacity: parsedProposed,
          requestNotes: trimmedReason,
        });
        setLimitSuccess(
          `Solicitação de alteração de capacidade máxima (${existingRecord.material_name} para ${parsedProposed} ${UNIT_LABELS[existingRecord.unit]}) enviada para aprovação administrativa.`
        );
        resetLimitPanel();
        onLimitRequestSubmitted?.();
      }
    } catch (err) {
      setLimitError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível processar a alteração de capacidade máxima."
      );
    } finally {
      setIsSubmittingLimit(false);
    }
  };

  if (isLoading && !details) {
    return (
      <div className="p-6 rounded-2xl bg-surface-card border border-edge-subtle text-sm text-ink-muted">
        Carregando capacidades operacionais...
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        className="p-4 rounded-2xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
        role="alert"
      >
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{loadError}</span>
      </div>
    );
  }

  if (!details) {
    return null;
  }

  const pointBadge = STATUS_BADGE_MAP[details.point.capacity_status];

  return (
    <div className="space-y-6">
      {hasPersistedPointOvercapacity && (
        <div
          className="p-4 rounded-2xl bg-status-errBg border border-status-errBorder text-xs sm:text-sm text-status-errFg flex items-start gap-2.5"
          role="alert"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <strong className="font-extrabold">
              Sobrecarga histórica identificada. Reduza a quantidade armazenada para regularizar a
              capacidade.
            </strong>
            <p className="mt-0.5 leading-relaxed">
              O status público permanece <strong>Lotado</strong> e não é permitido aumentar ou
              registrar novos volumes acima do limite até a regularização do estoque.
            </p>
          </div>
        </div>
      )}

      <div className="p-5 rounded-2xl bg-surface-card border border-edge-subtle">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-edge-subtle">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-lg font-extrabold text-ink-heading">{details.point.name}</h4>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-surface-muted text-ink-base border border-edge-subtle">
                {details.point.publication_status}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              {details.point.address} — {details.point.neighborhood}, {details.point.city}/
              {details.point.state}
            </p>
            <p className="text-xs text-ink-muted">
              <strong className="text-ink-base">Horário:</strong> {details.point.opening_hours}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold border ${pointBadge.badgeClass}`}
            >
              {pointBadge.label}
            </span>
            <button
              type="button"
              onClick={() => void loadDetails()}
              aria-label="Atualizar dados do ponto"
              className="p-2 rounded-xl border border-edge-subtle bg-surface-subtle hover:bg-surface-muted text-ink-base"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-4">
          <p className="text-[11px] text-ink-muted mb-3">
            <strong className="text-ink-base">Materiais disponíveis no catálogo:</strong>{" "}
            {details.available_materials.map((m) => m.name).join(", ")}
          </p>
          <h5 className="text-xs font-bold uppercase tracking-wider text-ink-muted mb-3">
            Capacidade configurada por material (dados privados de gestão)
          </h5>
          {details.capacities.length === 0 ? (
            <p className="text-xs text-ink-muted p-3 rounded-xl bg-surface-subtle border border-edge-subtle">
              Nenhuma categoria configurada ainda (status atual: <strong>Não informado</strong>).
              Utilize o formulário abaixo para registrar a capacidade inicial.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {details.capacities.map((cap) => {
                const badge = STATUS_BADGE_MAP[cap.status];
                const capExcess =
                  cap.excess_volume ?? round2(Math.max(0, cap.current_volume - cap.max_capacity));
                const capOver = Boolean(cap.is_overcapacity) || cap.current_volume > cap.max_capacity;
                return (
                  <div
                    key={cap.material_id}
                    className={`p-3.5 rounded-xl bg-surface-subtle border flex flex-col justify-between gap-2 ${
                      capOver ? "border-status-errBorder" : "border-edge-subtle"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-ink-base">{cap.material_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-xs text-ink-muted">
                      Ocupação:{" "}
                      <strong className="text-ink-base">
                        {cap.current_volume} / {cap.max_capacity} {UNIT_LABELS[cap.unit]}
                      </strong>{" "}
                      ({cap.occupancy_percentage}%) — v{cap.version}
                    </div>
                    {capOver && (
                      <div className="text-[11px] font-bold text-status-errFg">
                        Sobrecarga histórica ativa: excesso de {capExcess} {UNIT_LABELS[cap.unit]}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="p-5 rounded-2xl bg-surface-card border border-edge-subtle space-y-4"
      >
        <h5 className="text-sm font-extrabold text-ink-heading">
          Atualizar capacidade operacional
        </h5>

        {saveError && (
          <div
            className="p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
            role="alert"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{saveError}</span>
          </div>
        )}

        {saveSuccess && (
          <div
            className="p-3 rounded-xl bg-status-okBg border border-status-okBorder text-xs text-status-okFg flex items-start gap-2"
            role="status"
            aria-live="polite"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{saveSuccess}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label
              htmlFor={`cap-material-${pointId}`}
              className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
            >
              Categoria de material
            </label>
            <select
              id={`cap-material-${pointId}`}
              value={selectedMaterialId}
              onChange={(e) => handleMaterialChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm font-semibold text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
            >
              {details.available_materials.map((mat) => (
                <option key={mat.id} value={mat.id}>
                  {mat.name} ({UNIT_LABELS[mat.default_unit]})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`cap-current-${pointId}`}
              className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
            >
              Volume atual ({UNIT_LABELS[unit]})
            </label>
            <input
              id={`cap-current-${pointId}`}
              type="number"
              step="0.01"
              min="0"
              required
              value={currentVolume}
              onChange={(e) => {
                setCurrentVolume(e.target.value);
                setSaveError(null);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm font-semibold text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
            />
          </div>

          <div>
            <label
              htmlFor={`cap-max-${pointId}`}
              className="block text-xs font-bold uppercase tracking-wider text-ink-base mb-1"
            >
              Capacidade máxima ({UNIT_LABELS[unit]})
            </label>
            <input
              id={`cap-max-${pointId}`}
              type="number"
              step="0.01"
              min="0.01"
              required
              disabled={isMaxLocked}
              value={maxCapacity}
              onChange={(e) => {
                setMaxCapacity(e.target.value);
                setSaveError(null);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-subtle text-sm font-semibold text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand disabled:opacity-70 disabled:cursor-not-allowed"
            />
            {isMaxLocked && (
              <p className="text-[11px] text-ink-muted mt-1 inline-flex items-center gap-1">
                <Lock className="w-3 h-3 shrink-0" />
                <span>
                  {mode === "admin"
                    ? "Limite estabelecido. Use o ajuste administrativo abaixo para alterar."
                    : "Limite máximo estabelecido. Alterações exigem aprovação administrativa."}
                </span>
              </p>
            )}
          </div>
        </div>

        {blocksVolumeOverLimit && (
          <div
            className="p-4 rounded-2xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2.5"
            role="alert"
            aria-live="polite"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-extrabold text-sm">Capacidade máxima excedida</div>
              <p className="leading-relaxed">{buildExceededMessage(parsedMax)}</p>
              {prevOvercapacity && existingRecord && parsedVol >= existingRecord.current_volume && (
                <p className="leading-relaxed">
                  Sobrecarga histórica ativa ({existingRecord.current_volume}{" "}
                  {UNIT_LABELS[unit]}): informe uma quantidade menor para reduzir o volume
                  armazenado.
                </p>
              )}
            </div>
          </div>
        )}

        {isCorrectiveReduction && existingRecord && (
          <div
            className="p-4 rounded-2xl bg-status-warnBg border border-status-warnBorder text-xs text-status-warnFg flex items-start gap-2.5"
            role="status"
            aria-live="polite"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-extrabold text-sm">
                Redução corretiva de sobrecarga histórica
              </div>
              <p className="leading-relaxed">
                Volume reduzido de <strong>{existingRecord.current_volume}</strong> para{" "}
                <strong>
                  {parsedVol} {UNIT_LABELS[unit]}
                </strong>{" "}
                (excesso remanescente de <strong>{formExcess} {UNIT_LABELS[unit]}</strong>). Você
                pode salvar esta redução para aproximar o ponto do limite de {parsedMax}{" "}
                {UNIT_LABELS[unit]}.
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-ink-muted">
            {expectedVersion !== null
              ? `Controle otimista: versão esperada v${expectedVersion}`
              : "Configuração inicial desta categoria"}
          </span>
          <button
            type="submit"
            disabled={isSaveDisabled}
            className="px-6 py-2.5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm shadow-sm transition-colors disabled:opacity-60"
          >
            {isSaving
              ? "Salvando..."
              : isCorrectiveReduction
                ? "Salvar redução corretiva"
                : "Salvar capacidade"}
          </button>
        </div>
      </form>

      {existingRecord && (
        <div className="p-5 rounded-2xl bg-surface-card border border-edge-subtle space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-xs font-bold uppercase tracking-wider text-ink-base inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-ink-accent" />
                <span>
                  {mode === "admin"
                    ? "Ajuste administrativo de capacidade máxima"
                    : "Alteração de capacidade máxima"}
                </span>
              </h5>
              <p className="text-xs text-ink-muted mt-0.5">
                {mode === "admin"
                  ? `Limite atual de ${existingRecord.material_name}: ${existingRecord.max_capacity} ${UNIT_LABELS[existingRecord.unit]}.`
                  : "Gestores não podem aumentar ou reduzir diretamente o limite máximo após a configuração inicial."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowLimitPanel((prev) => !prev);
                setLimitError(null);
                setLimitSuccess(null);
                setProposedLimit(String(existingRecord.max_capacity));
              }}
              className="px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-strong text-xs font-bold text-ink-base"
            >
              {mode === "admin"
                ? "Ajustar capacidade máxima (Admin)"
                : "Solicitar alteração de capacidade máxima"}
            </button>
          </div>

          {limitSuccess && (
            <div
              className="p-3 rounded-xl bg-status-okBg border border-status-okBorder text-xs text-status-okFg flex items-start gap-2"
              role="status"
              aria-live="polite"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{limitSuccess}</span>
            </div>
          )}

          {showLimitPanel && (
            <form
              onSubmit={(e) => void handleLimitPanelSubmit(e)}
              className="p-4 rounded-xl bg-surface-subtle border border-edge-subtle space-y-3"
            >
              {limitError && (
                <div
                  className="p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
                  role="alert"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{limitError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`cap-limit-max-${pointId}`}
                    className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                  >
                    Nova capacidade máxima ({UNIT_LABELS[existingRecord.unit]})
                  </label>
                  <input
                    id={`cap-limit-max-${pointId}`}
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={proposedLimit}
                    onChange={(e) => setProposedLimit(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs font-semibold text-ink-base"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`cap-limit-reason-${pointId}`}
                    className="block text-[11px] font-bold uppercase tracking-wider text-ink-base mb-1"
                  >
                    {mode === "admin"
                      ? "Justificativa administrativa (mín. 10 caracteres)"
                      : "Justificativa operacional (mín. 10 caracteres)"}
                  </label>
                  <input
                    id={`cap-limit-reason-${pointId}`}
                    type="text"
                    required
                    minLength={10}
                    maxLength={500}
                    value={limitReason}
                    onChange={(e) => setLimitReason(e.target.value)}
                    placeholder="Ex.: Ampliação física de contêineres da unidade"
                    className="w-full px-3 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={isSubmittingLimit}
                  className="px-4 py-2 rounded-xl bg-action-primary hover:bg-action-primaryHover disabled:opacity-60 text-action-primaryFg text-xs font-bold"
                >
                  {isSubmittingLimit
                    ? "Enviando..."
                    : mode === "admin"
                      ? "Salvar novo limite (Admin)"
                      : "Enviar solicitação de alteração"}
                </button>
                <button
                  type="button"
                  onClick={resetLimitPanel}
                  className="px-4 py-2 rounded-xl bg-surface-card border border-edge-strong text-xs font-bold text-ink-base hover:bg-surface-muted"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {details.recent_audits.length > 0 && (
        <div className="p-5 rounded-2xl bg-surface-card border border-edge-subtle">
          <div className="flex items-center gap-2 mb-3">
            <History className="w-4 h-4 text-ink-accent" />
            <h5 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Histórico recente de auditoria
            </h5>
          </div>
          <ul className="space-y-2 text-xs text-ink-muted">
            {details.recent_audits.slice(0, 5).map((audit) => {
              const exceptional = Boolean(audit.is_exceptional);
              return (
                <li
                  key={audit.id}
                  className={`p-2.5 rounded-lg border space-y-1 ${
                    exceptional
                      ? "bg-status-warnBg border-status-warnBorder text-status-warnFg"
                      : "bg-surface-subtle border-edge-subtle"
                  }`}
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>
                      <strong className="text-ink-base">{audit.material_name}</strong>:{" "}
                      {audit.previous_status} →{" "}
                      <strong className="text-ink-base">{audit.new_status}</strong> (
                      {audit.new_current_volume}/{audit.new_max_capacity}{" "}
                      {UNIT_LABELS[audit.new_unit as MaterialUnit] ?? audit.new_unit})
                      {exceptional && " — Registro histórico de sobrecarga"}
                    </span>
                    <span>
                      v{audit.new_version} ({audit.actor_role})
                    </span>
                  </div>
                  {audit.overcapacity_reason && (
                    <div className="text-[11px] text-ink-base">
                      <strong>Justificativa histórica:</strong> {audit.overcapacity_reason}
                    </div>
                  )}
                  {audit.audit_note && (
                    <div className="text-[11px] text-ink-base">
                      <strong>Observação de auditoria:</strong> {audit.audit_note}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
