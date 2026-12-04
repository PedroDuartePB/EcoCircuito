import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  Plus,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { ApiError } from "../../../api/client";
import { MATERIAL_UNIT_LABELS } from "../../education/data/materialGuidance";
import {
  EMPTY_MATERIALS,
} from "../../../shared/catalog/materialsCatalogStore";
import { useMaterialsCatalog } from "../../../shared/catalog/useMaterialsCatalog";
import {
  createManagerInPersonDisposal,
  fetchDisposalLimitsPolicy,
  fetchManagerPointDisposals,
  lookupManagerPointDisposal,
  validateManagerPointDisposal,
} from "../services/registryService";
import {
  type ConferenceMode,
  type DisposalItemInput,
  type DisposalItemView,
  type DisposalLimitPolicy,
  type DisposalReceiptResponse,
  type DisposalSourceOrigin,
  type DisposalStatus,
  type ManagerDisposalView,
  type ManagerValidateItemInput,
  type MaterialCatalogItem,
  type MaterialUnit,
} from "../../../shared/types/domain";

interface ItemValidationDraft {
  confirmed: boolean;
  receivedItemCount: string;
  receivedMeasurementValue: string;
  receivedMeasurementUnit: MaterialUnit;
  note: string;
}

interface ManagerInPersonDraftLine {
  material: MaterialCatalogItem;
  declaredItemCount: number | null;
  declaredMeasurementValue: number | null;
  declaredMeasurementUnit: MaterialUnit | null;
}

const DEFAULT_PUBLIC_LIMITS: DisposalLimitPolicy = {
  maxProtocolsPerCitizenPerDay: 1,
  maxMaterialLinesPerProtocol: 5,
  maxUnitCountPerMaterial: 10,
  maxKgPerMaterial: 10,
  maxLiterPerMaterial: 10,
  referenceTimezone: "America/Recife",
  anonymousSessionMaxPerDay: 3,
  policyNotes: "",
  updatedAt: "",
};

function formatManagerItemDeclared(line: DisposalItemView): string {
  const parts: string[] = [];
  if (line.declaredItemCount !== null && line.declaredItemCount !== undefined) {
    parts.push(`${line.declaredItemCount} un.`);
  }
  if (
    line.declaredMeasurementValue !== null &&
    line.declaredMeasurementValue !== undefined &&
    line.declaredMeasurementUnit
  ) {
    parts.push(`${line.declaredMeasurementValue} ${line.declaredMeasurementUnit}`);
  } else if (line.declaredItemCount !== null) {
    parts.push("Peso não informado");
  }
  return parts.join(" • ");
}

function buildInitialItemDrafts(items: DisposalItemView[]): Record<string, ItemValidationDraft> {
  const drafts: Record<string, ItemValidationDraft> = {};
  for (const line of items) {
    drafts[line.id] = {
      confirmed: true,
      receivedItemCount:
        line.declaredItemCount !== null && line.declaredItemCount !== undefined
          ? String(line.declaredItemCount)
          : "",
      receivedMeasurementValue:
        line.declaredMeasurementValue !== null && line.declaredMeasurementValue !== undefined
          ? String(line.declaredMeasurementValue)
          : "",
      receivedMeasurementUnit:
        line.declaredMeasurementUnit ??
        (line.materialDefaultUnit === "LITER" ? "LITER" : "KG"),
      note: "",
    };
  }
  return drafts;
}

interface ManagerDisposalPanelProps {
  pointId: string;
  pointName: string;
  materials?: MaterialCatalogItem[];
}

const ORIGIN_LABELS: Record<DisposalSourceOrigin, string> = {
  WEB_ANONYMOUS: "Site (anônimo)",
  WEB_AUTHENTICATED: "Site (cidadão autenticado)",
  MANAGER_IN_PERSON: "Presencial no ponto (gestor)",
};

const STATUS_BADGE: Record<DisposalStatus, { label: string; className: string }> = {
  REPORTED_UNVERIFIED: {
    label: "Protocolo emitido",
    className: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  },
  PENDING_VALIDATION: {
    label: "Aguardando conferência",
    className: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  },
  VERIFIED_RECEIPT: {
    label: "Recebimento confirmado",
    className: "bg-status-okBg text-status-okFg border-status-okBorder",
  },
  REJECTED: {
    label: "Recusado",
    className: "bg-status-errBg text-status-errFg border-status-errBorder",
  },
  CANCELLED: {
    label: "Cancelado",
    className: "bg-surface-subtle text-ink-muted border-edge-subtle",
  },
  EXPIRED: {
    label: "Expirado",
    className: "bg-surface-subtle text-ink-muted border-edge-subtle",
  },
};

export const ManagerDisposalPanel: React.FC<ManagerDisposalPanelProps> = ({
  pointId,
  pointName,
  materials = EMPTY_MATERIALS,
}) => {
  const {
    materials: catalog,
    isLoading: catalogLoading,
    error: catalogError,
    reload: reloadCatalog,
  } = useMaterialsCatalog({ externalMaterials: materials });
  const [disposals, setDisposals] = useState<ManagerDisposalView[]>([]);
  const [statusFilter, setStatusFilter] = useState<DisposalStatus | "ALL">("ALL");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [protocolQuery, setProtocolQuery] = useState("");
  const [lookupResult, setLookupResult] = useState<ManagerDisposalView | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);

  const [activeValidationId, setActiveValidationId] = useState<string | null>(null);
  const [conferenceMode, setConferenceMode] = useState<ConferenceMode>("IN_PERSON_MANAGER");
  const [receivedQtyInput, setReceivedQtyInput] = useState("");
  const [itemDrafts, setItemDrafts] = useState<Record<string, ItemValidationDraft>>({});
  const [adminNote, setAdminNote] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [validateBusy, setValidateBusy] = useState(false);

  const [publicLimits, setPublicLimits] = useState<DisposalLimitPolicy>(DEFAULT_PUBLIC_LIMITS);
  const [inPersonMaterialId, setInPersonMaterialId] = useState(materials[0]?.id || "");
  const [inPersonInputMode, setInPersonInputMode] = useState<"UNITS" | "MEASUREMENT">("UNITS");
  const [inPersonCount, setInPersonCount] = useState("1");
  const [inPersonQty, setInPersonQty] = useState("");
  const [inPersonLines, setInPersonLines] = useState<ManagerInPersonDraftLine[]>([]);
  const [inPersonConfirmNow, setInPersonConfirmNow] = useState(true);
  const [inPersonConference, setInPersonConference] =
    useState<ConferenceMode>("IN_PERSON_MANAGER");
  const [inPersonNotes, setInPersonNotes] = useState("");
  const [inPersonAdminNote, setInPersonAdminNote] = useState("");
  const [inPersonExceptional, setInPersonExceptional] = useState(false);
  const [inPersonExceptionalReason, setInPersonExceptionalReason] = useState("");
  const [inPersonBusy, setInPersonBusy] = useState(false);
  const [inPersonReceipt, setInPersonReceipt] = useState<DisposalReceiptResponse | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchDisposalLimitsPolicy(controller.signal)
      .then((res) => setPublicLimits(res.policy))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (catalog.length === 0) {
      return;
    }
    setInPersonMaterialId((prev) =>
      prev && catalog.some((item) => item.id === prev) ? prev : catalog[0].id
    );
  }, [catalog]);

  const loadDisposals = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const items = await fetchManagerPointDisposals(pointId, statusFilter);
      setDisposals(items);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar os protocolos deste ponto."
      );
    } finally {
      setLoading(false);
    }
  }, [pointId, statusFilter]);

  useEffect(() => {
    void loadDisposals();
  }, [loadDisposals]);

  const selectedInPersonMaterial = useMemo(
    () => catalog.find((m) => m.id === inPersonMaterialId) ?? null,
    [catalog, inPersonMaterialId]
  );

  const handleProtocolLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLookupResult(null);
    if (!protocolQuery.trim()) {
      setErrorMsg("Informe um protocolo no formato ECO-XXXX-XXXX-XXXX para localizar.");
      return;
    }
    setLookupBusy(true);
    try {
      const found = await lookupManagerPointDisposal(pointId, protocolQuery);
      setLookupResult(found);
      setActiveValidationId(found.disposalId);
      setReceivedQtyInput(String(found.quantity));
      setItemDrafts(found.items && found.items.length > 0 ? buildInitialItemDrafts(found.items) : {});
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Protocolo não localizado neste ponto."
      );
    } finally {
      setLookupBusy(false);
    }
  };

  const openValidationEditor = (item: ManagerDisposalView) => {
    setActiveValidationId(item.disposalId);
    setReceivedQtyInput(String(item.quantity));
    setItemDrafts(item.items && item.items.length > 0 ? buildInitialItemDrafts(item.items) : {});
    setConferenceMode("IN_PERSON_MANAGER");
    setAdminNote("");
    setDecisionReason("");
  };

  const handleDecision = async (item: ManagerDisposalView, approve: boolean) => {
    setErrorMsg(null);
    setFeedbackMsg(null);

    if (!approve && !decisionReason.trim()) {
      setErrorMsg("Informe uma justificativa obrigatória para recusar o recebimento.");
      return;
    }

    const hasDetailedItems = Boolean(item.items && item.items.length > 0);
    let itemValidationsPayload: ManagerValidateItemInput[] | undefined;
    let parsedLegacyQty: number | null = null;

    if (hasDetailedItems && item.items) {
      if (approve) {
        const list: ManagerValidateItemInput[] = [];
        let anyDivergence = false;
        let confirmedCount = 0;

        for (const line of item.items) {
          const draft = itemDrafts[line.id] ?? {
            confirmed: true,
            receivedItemCount: line.declaredItemCount !== null ? String(line.declaredItemCount) : "",
            receivedMeasurementValue:
              line.declaredMeasurementValue !== null ? String(line.declaredMeasurementValue) : "",
            receivedMeasurementUnit:
              line.declaredMeasurementUnit ??
              (line.materialDefaultUnit === "LITER" ? "LITER" : "KG"),
            note: "",
          };

          if (!draft.confirmed) {
            anyDivergence = true;
            list.push({
              itemId: line.id,
              confirmed: false,
              receivedItemCount: line.declaredItemCount !== null ? 0 : null,
              receivedMeasurementValue: null,
              receivedMeasurementUnit: null,
              note: draft.note.trim() || null,
            });
            continue;
          }

          confirmedCount += 1;
          let recCount: number | null = null;
          if (draft.receivedItemCount.trim() !== "") {
            const c = Number(draft.receivedItemCount);
            if (!Number.isFinite(c) || !Number.isInteger(c) || c <= 0) {
              setErrorMsg(`Quantidade recebida de itens inválida para "${line.materialName}".`);
              return;
            }
            recCount = c;
          }

          let recMeasure: number | null = null;
          let recMeasureUnit: MaterialUnit | null = null;
          if (draft.receivedMeasurementValue.trim() !== "") {
            const m = Number(draft.receivedMeasurementValue.replace(",", "."));
            if (!Number.isFinite(m) || m <= 0) {
              setErrorMsg(
                `Medição aferida para "${line.materialName}" deve ser maior que zero (deixe vazio se não pesou).`
              );
              return;
            }
            recMeasure = m;
            recMeasureUnit = draft.receivedMeasurementUnit;
          }

          if (recCount === null && recMeasure === null) {
            setErrorMsg(`Informe itens recebidos ou medição real para "${line.materialName}".`);
            return;
          }

          const countDiverged =
            line.declaredItemCount !== null && recCount !== line.declaredItemCount;
          const measureDiverged =
            line.declaredMeasurementValue !== null && recMeasure !== line.declaredMeasurementValue;
          const exceedsPublic =
            (recCount !== null && recCount > publicLimits.maxUnitCountPerMaterial) ||
            (recMeasure !== null &&
              recMeasureUnit === "KG" &&
              recMeasure > publicLimits.maxKgPerMaterial) ||
            (recMeasure !== null &&
              recMeasureUnit === "LITER" &&
              recMeasure > publicLimits.maxLiterPerMaterial);

          if (countDiverged || measureDiverged || exceedsPublic) {
            anyDivergence = true;
          }

          list.push({
            itemId: line.id,
            confirmed: true,
            receivedItemCount: recCount,
            receivedMeasurementValue: recMeasure,
            receivedMeasurementUnit: recMeasureUnit,
            note: draft.note.trim() || null,
          });
        }

        if (confirmedCount === 0) {
          setErrorMsg("Para recusar todos os itens, utilize o botão 'Recusar recebimento'.");
          return;
        }
        if (anyDivergence && !decisionReason.trim()) {
          setErrorMsg(
            "Informe justificativa quando houver divergência do declarado, item recusado ou valor acima dos limites públicos."
          );
          return;
        }
        itemValidationsPayload = list;
      }
    } else {
      const parsedQty = Number(receivedQtyInput || item.quantity);
      if (approve && (!Number.isFinite(parsedQty) || parsedQty <= 0)) {
        setErrorMsg("Informe uma quantidade recebida válida maior que zero.");
        return;
      }
      if (approve && parsedQty !== item.quantity && !decisionReason.trim()) {
        setErrorMsg(
          "Informe justificativa quando a quantidade recebida divergir da declarada."
        );
        return;
      }
      parsedLegacyQty = approve ? parsedQty : null;
    }

    setValidateBusy(true);
    try {
      const res = await validateManagerPointDisposal(pointId, item.disposalId, {
        approve,
        conferenceMode,
        receivedQuantity: parsedLegacyQty,
        itemValidations: itemValidationsPayload,
        administrativeNote: adminNote.trim() || null,
        reason: decisionReason.trim() || null,
      });

      const ptsInfo =
        res.pointsCredited > 0
          ? ` (+${res.pointsCredited} pts creditados ao titular)`
          : res.creditStatus === "DAILY_SCORING_QUOTA_REACHED"
            ? " (sem crédito: cota diária de pontuação já utilizada)"
            : "";
      setFeedbackMsg(
        approve
          ? `Protocolo ${item.receiptPrefix}... confirmado como VERIFIED_RECEIPT${ptsInfo}.`
          : `Protocolo ${item.receiptPrefix}... recusado (REJECTED) com justificativa registrada.`
      );
      setActiveValidationId(null);
      if (lookupResult?.disposalId === item.disposalId) {
        setLookupResult(res.disposal);
      }
      await loadDisposals();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao processar validação.");
    } finally {
      setValidateBusy(false);
    }
  };

  const buildCurrentInPersonLine = (): {
    line: ManagerInPersonDraftLine | null;
    error: string | null;
  } => {
    if (!selectedInPersonMaterial) {
      return { line: null, error: "Selecione um material oficial válido." };
    }
    const catUnit = selectedInPersonMaterial.default_unit;
    const isCountMode = inPersonInputMode === "UNITS" || catUnit === "UNIT";
    let countVal: number | null = null;
    let measureVal: number | null = null;
    let measureUnit: MaterialUnit | null = null;

    if (isCountMode) {
      const c = Number(inPersonCount);
      if (!Number.isFinite(c) || !Number.isInteger(c) || c < 1) {
        return { line: null, error: "Informe uma quantidade de itens inteira maior ou igual a 1." };
      }
      countVal = c;
    }
    if (inPersonQty.trim() !== "") {
      const m = Number(inPersonQty.replace(",", "."));
      if (!Number.isFinite(m) || m <= 0) {
        return {
          line: null,
          error: "Medição em kg/L deve ser maior que zero (deixe em branco se não foi aferida).",
        };
      }
      measureVal = m;
      measureUnit = catUnit === "LITER" ? "LITER" : "KG";
    } else if (!isCountMode) {
      return { line: null, error: `Informe a medição recebida em ${catUnit} ou mude para unidades.` };
    }

    return {
      line: {
        material: selectedInPersonMaterial,
        declaredItemCount: countVal,
        declaredMeasurementValue: measureVal,
        declaredMeasurementUnit: measureUnit,
      },
      error: null,
    };
  };

  const handleAddInPersonLine = () => {
    setErrorMsg(null);
    const { line, error } = buildCurrentInPersonLine();
    if (error || !line) {
      setErrorMsg(error || "Preencha corretamente os dados do material.");
      return;
    }
    if (inPersonLines.some((l) => l.material.id === line.material.id)) {
      setErrorMsg(`Material "${line.material.name}" já incluído neste protocolo presencial.`);
      return;
    }
    setInPersonLines((prev) => [...prev, line]);
    setInPersonCount("1");
    setInPersonQty("");
  };

  const checkAnyLineExceedsPublicLimits = (lines: ManagerInPersonDraftLine[]): boolean => {
    if (lines.length > publicLimits.maxMaterialLinesPerProtocol) {
      return true;
    }
    return lines.some(
      (l) =>
        (l.declaredItemCount !== null &&
          l.declaredItemCount > publicLimits.maxUnitCountPerMaterial) ||
        (l.declaredMeasurementValue !== null &&
          l.declaredMeasurementUnit === "KG" &&
          l.declaredMeasurementValue > publicLimits.maxKgPerMaterial) ||
        (l.declaredMeasurementValue !== null &&
          l.declaredMeasurementUnit === "LITER" &&
          l.declaredMeasurementValue > publicLimits.maxLiterPerMaterial)
    );
  };

  const handleInPersonSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);
    setInPersonReceipt(null);

    let targetLines = inPersonLines;
    if (targetLines.length === 0) {
      const { line, error } = buildCurrentInPersonLine();
      if (error || !line) {
        setErrorMsg(error || "Selecione um material oficial válido.");
        return;
      }
      targetLines = [line];
    }

    const overLimit = checkAnyLineExceedsPublicLimits(targetLines);
    if (overLimit && (!inPersonExceptional || inPersonExceptionalReason.trim().length < 5)) {
      setErrorMsg(
        "Recebimento presencial acima dos limites públicos exige marcar a confirmação excepcional e informar justificativa (mínimo 5 caracteres)."
      );
      return;
    }

    const itemsInput: DisposalItemInput[] = targetLines.map((l) => ({
      materialId: l.material.id,
      declaredItemCount: l.declaredItemCount,
      declaredMeasurementValue: l.declaredMeasurementValue,
      declaredMeasurementUnit: l.declaredMeasurementUnit,
    }));

    setInPersonBusy(true);
    try {
      const created = await createManagerInPersonDisposal(pointId, {
        materialId: itemsInput[0]?.materialId,
        items: itemsInput,
        confirmImmediately: inPersonConfirmNow,
        conferenceMode: inPersonConference,
        notes: inPersonNotes.trim() || undefined,
        administrativeNote: inPersonAdminNote.trim() || undefined,
        exceptionalOverLimit: overLimit && inPersonExceptional,
        exceptionalLimitReason: overLimit ? inPersonExceptionalReason.trim() : undefined,
      });
      setInPersonReceipt(created);
      setFeedbackMsg(created.message);
      setInPersonLines([]);
      setInPersonCount("1");
      setInPersonQty("");
      setInPersonNotes("");
      setInPersonAdminNote("");
      setInPersonExceptional(false);
      setInPersonExceptionalReason("");
      await loadDisposals();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Não foi possível registrar descarte presencial."
      );
    } finally {
      setInPersonBusy(false);
    }
  };

  return (
    <div className="space-y-6">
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

      {/* Buscar protocolo e validar entregas */}
      <div className="p-5 rounded-3xl bg-surface-card border border-edge-subtle space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-ink-accent" />
              <span>Validar descartes — {pointName}</span>
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Confirme ou recuse entregas físicas por protocolo. A confirmação registra evidência
              administrativa sem alterar automaticamente os volumes operacionais da Fase 2.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDisposals()}
            className="px-3 py-1.5 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-default text-xs font-bold inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </button>
        </div>

        <form onSubmit={(e) => void handleProtocolLookup(e)} className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="mgr-protocol-lookup" className="sr-only">
            Buscar protocolo do ponto
          </label>
          <input
            id="mgr-protocol-lookup"
            type="text"
            value={protocolQuery}
            onChange={(e) => setProtocolQuery(e.target.value)}
            placeholder="Localizar protocolo (ECO-XXXX-XXXX-XXXX)"
            className="flex-1 px-3.5 py-2 rounded-xl bg-surface-subtle border border-edge-default text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-focus-ring"
          />
          <button
            type="submit"
            disabled={lookupBusy}
            className="px-4 py-2 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <FileSearch className="w-3.5 h-3.5" />
            <span>{lookupBusy ? "Buscando..." : "Buscar protocolo"}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-edge-subtle">
          <span className="text-xs font-bold text-ink-base">
            Fila de protocolos do ponto ({disposals.length})
          </span>
          <select
            aria-label="Filtrar protocolos do ponto por status"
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
          </select>
        </div>

        {loading ? (
          <p className="text-xs text-ink-muted">Carregando protocolos...</p>
        ) : disposals.length === 0 && !lookupResult ? (
          <p className="text-xs text-ink-muted py-3">
            Nenhum protocolo encontrado para este ponto com o filtro selecionado.
          </p>
        ) : (
          <div className="space-y-3">
            {(lookupResult
              ? [lookupResult, ...disposals.filter((d) => d.disposalId !== lookupResult.disposalId)]
              : disposals
            ).map((item) => {
              const badge = STATUS_BADGE[item.status];
              const canValidate =
                item.status === "REPORTED_UNVERIFIED" || item.status === "PENDING_VALIDATION";
              const isEditing = activeValidationId === item.disposalId;

              return (
                <div
                  key={item.disposalId}
                  className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="px-2 py-0.5 rounded bg-surface-card border border-edge-default font-mono font-bold">
                          {item.receiptPrefix}...
                        </code>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[11px] text-ink-muted">
                          Origem: {ORIGIN_LABELS[item.sourceOrigin]}
                        </span>
                      </div>
                      {item.items && item.items.length > 0 ? (
                        <ul className="space-y-0.5 text-ink-heading">
                          {item.items.map((line) => (
                            <li key={line.id}>
                              <strong>{line.materialName}:</strong>{" "}
                              {formatManagerItemDeclared(line)}
                              {line.itemStatus !== "PENDING" &&
                                (line.receivedItemCount !== null ||
                                  line.receivedMeasurementValue !== null) && (
                                  <span className="text-ink-accent">
                                    {" "}
                                    → Recebido:{" "}
                                    {[
                                      line.receivedItemCount !== null
                                        ? `${line.receivedItemCount} un.`
                                        : null,
                                      line.receivedMeasurementValue !== null &&
                                      line.receivedMeasurementUnit
                                        ? `${line.receivedMeasurementValue} ${line.receivedMeasurementUnit}`
                                        : null,
                                    ]
                                      .filter(Boolean)
                                      .join(" • ")}
                                  </span>
                                )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-bold text-ink-heading">
                          {item.materialName} — {item.quantity} {item.unit}
                        </p>
                      )}
                      {item.isExceptionalOverLimit && (
                        <p className="text-[11px] font-bold text-status-warnFg">
                          Registro excepcional acima dos limites públicos
                          {item.exceptionalLimitReason ? `: ${item.exceptionalLimitReason}` : ""}
                        </p>
                      )}
                      <p className="text-[11px] text-ink-muted">
                        Titular para conferência:{" "}
                        <strong>
                          {item.isLinkedToCitizen
                            ? item.citizenDisplayName || "Cidadão cadastrado"
                            : "Pessoa anônima"}
                        </strong>{" "}
                        • Registrado em {new Date(item.createdAt).toLocaleString("pt-BR")}
                      </p>
                      {item.notes && <p className="text-ink-base">Obs.: {item.notes}</p>}
                    </div>

                    {canValidate && !isEditing && (
                      <button
                        type="button"
                        onClick={() => openValidationEditor(item)}
                        className="px-3 py-1.5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-xs"
                      >
                        Conferir / Validar
                      </button>
                    )}
                  </div>

                  {isEditing && canValidate && (
                    <div className="p-4 rounded-2xl bg-surface-card border border-edge-brand space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-ink-base mb-1">
                            Forma de conferência
                          </label>
                          <select
                            aria-label="Forma de conferência"
                            value={conferenceMode}
                            onChange={(e) => setConferenceMode(e.target.value as ConferenceMode)}
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default text-xs"
                          >
                            <option value="IN_PERSON_MANAGER">
                              Conferido pessoalmente por mim (gestor)
                            </option>
                            <option value="STAFF_ASSISTED_DECLARED">
                              Conferido por funcionário responsável (declaração auditável)
                            </option>
                          </select>
                        </div>
                        {(!item.items || item.items.length === 0) && (
                          <div>
                            <label className="block font-bold text-ink-base mb-1">
                              Quantidade efetivamente recebida ({item.unit})
                            </label>
                            <input
                              type="number"
                              aria-label="Quantidade recebida"
                              min={item.unit === "UNIT" ? "1" : "0.01"}
                              step={item.unit === "UNIT" ? "1" : "0.01"}
                              value={receivedQtyInput}
                              onChange={(e) => setReceivedQtyInput(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default text-xs"
                            />
                          </div>
                        )}
                      </div>

                      {item.items && item.items.length > 0 && (
                        <div className="space-y-2.5 pt-2 border-t border-edge-subtle">
                          <p className="font-extrabold text-ink-heading">
                            Conferência por item do protocolo:
                          </p>
                          {item.items.map((line) => {
                            const draft = itemDrafts[line.id] ?? {
                              confirmed: true,
                              receivedItemCount:
                                line.declaredItemCount !== null
                                  ? String(line.declaredItemCount)
                                  : "",
                              receivedMeasurementValue:
                                line.declaredMeasurementValue !== null
                                  ? String(line.declaredMeasurementValue)
                                  : "",
                              receivedMeasurementUnit:
                                line.declaredMeasurementUnit ??
                                (line.materialDefaultUnit === "LITER" ? "LITER" : "KG"),
                              note: "",
                            };
                            const updateDraft = (patch: Partial<ItemValidationDraft>) =>
                              setItemDrafts((prev) => ({
                                ...prev,
                                [line.id]: { ...draft, ...patch },
                              }));

                            return (
                              <div
                                key={line.id}
                                className="p-3 rounded-xl bg-surface-subtle border border-edge-subtle space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-ink-heading">
                                    {line.materialName} (Declarado: {formatManagerItemDeclared(line)})
                                  </span>
                                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={draft.confirmed}
                                      onChange={(e) =>
                                        updateDraft({ confirmed: e.target.checked })
                                      }
                                    />
                                    <span className="font-semibold">Item recebido</span>
                                  </label>
                                </div>

                                {draft.confirmed && (
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    {(line.declaredItemCount !== null ||
                                      line.materialDefaultUnit === "UNIT") && (
                                      <div>
                                        <label
                                          htmlFor={`val-count-${line.id}`}
                                          className="block text-[11px] font-bold mb-0.5"
                                        >
                                          Itens recebidos (un.)
                                        </label>
                                        <input
                                          id={`val-count-${line.id}`}
                                          type="number"
                                          min="1"
                                          step="1"
                                          value={draft.receivedItemCount}
                                          onChange={(e) =>
                                            updateDraft({ receivedItemCount: e.target.value })
                                          }
                                          className="w-full px-2.5 py-1.5 rounded-lg bg-surface-card border border-edge-default text-xs"
                                        />
                                      </div>
                                    )}
                                    <div>
                                      <label
                                        htmlFor={`val-meas-${line.id}`}
                                        className="block text-[11px] font-bold mb-0.5"
                                      >
                                        {line.materialDefaultUnit === "LITER"
                                          ? "Volume aferido (L, opcional)"
                                          : "Peso aferido (KG, opcional)"}
                                      </label>
                                      <input
                                        id={`val-meas-${line.id}`}
                                        type="number"
                                        min="0.01"
                                        step="0.01"
                                        placeholder="Vazio = não aferido"
                                        value={draft.receivedMeasurementValue}
                                        onChange={(e) =>
                                          updateDraft({ receivedMeasurementValue: e.target.value })
                                        }
                                        className="w-full px-2.5 py-1.5 rounded-lg bg-surface-card border border-edge-default text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label
                                        htmlFor={`val-note-${line.id}`}
                                        className="block text-[11px] font-bold mb-0.5"
                                      >
                                        Obs. do item (opcional)
                                      </label>
                                      <input
                                        id={`val-note-${line.id}`}
                                        type="text"
                                        maxLength={300}
                                        value={draft.note}
                                        onChange={(e) => updateDraft({ note: e.target.value })}
                                        className="w-full px-2.5 py-1.5 rounded-lg bg-surface-card border border-edge-default text-xs"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-ink-base mb-1">
                            Observação administrativa (opcional)
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            value={adminNote}
                            onChange={(e) => setAdminNote(e.target.value)}
                            placeholder="Ex.: Recebido no balcão principal"
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-ink-base mb-1">
                            Justificativa (obrigatória na recusa ou divergência)
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            value={decisionReason}
                            onChange={(e) => setDecisionReason(e.target.value)}
                            placeholder="Motivo de recusa ou ajuste de quantidade"
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={validateBusy}
                          onClick={() => void handleDecision(item, true)}
                          className="px-4 py-2 rounded-xl bg-status-okBg text-status-okFg border border-status-okBorder font-bold inline-flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Confirmar recebimento</span>
                        </button>
                        <button
                          type="button"
                          disabled={validateBusy}
                          onClick={() => void handleDecision(item, false)}
                          className="px-4 py-2 rounded-xl bg-status-errBg text-status-errFg border border-status-errBorder font-bold inline-flex items-center gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Recusar recebimento</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveValidationId(null)}
                          className="ml-auto px-3 py-2 text-ink-muted font-bold hover:underline"
                        >
                          Cancelar ação
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Registro presencial criado pelo gestor */}
      <form
        onSubmit={(e) => void handleInPersonSubmit(e)}
        className="p-5 rounded-3xl bg-surface-card border border-edge-subtle space-y-4 text-xs"
      >
        <div>
          <h3 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-ink-accent" />
            <span>Registrar descarte presencial — {pointName}</span>
          </h3>
          <p className="text-ink-muted mt-0.5">
            Utilize quando o cidadão comparecer diretamente ao ponto. O registro fica como{" "}
            <strong>Pessoa anônima</strong> (origem <code>MANAGER_IN_PERSON</code>) sem vincular
            contas de terceiros nem gerar chave retroativa insegura na tela do estabelecimento.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="mgr-inperson-mat" className="block font-bold text-ink-base mb-1">
              Material recebido
            </label>
            <select
              id="mgr-inperson-mat"
              value={inPersonMaterialId}
              onChange={(e) => {
                setInPersonMaterialId(e.target.value);
                setInPersonInputMode("UNITS");
                setInPersonCount("1");
                setInPersonQty("");
              }}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            >
              {catalog.length === 0 ? (
                <option value="">
                  {catalogLoading
                    ? "Carregando catálogo oficial..."
                    : "Nenhum material oficial carregado"}
                </option>
              ) : (
                catalog.map((mat) => (
                  <option key={mat.id} value={mat.id}>
                    {mat.name} ({MATERIAL_UNIT_LABELS[mat.default_unit]})
                  </option>
                ))
              )}
            </select>
            {catalogError && catalog.length === 0 && (
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-status-errFg">
                <span>Falha ao carregar catálogo de materiais.</span>
                <button
                  type="button"
                  onClick={() => void reloadCatalog()}
                  className="font-bold underline hover:no-underline"
                >
                  Recarregar materiais
                </button>
              </div>
            )}
          </div>
          {(inPersonInputMode === "UNITS" || selectedInPersonMaterial?.default_unit === "UNIT") && (
            <div>
              <label htmlFor="mgr-inperson-count" className="block font-bold text-ink-base mb-1">
                Itens recebidos (unidades)
              </label>
              <input
                id="mgr-inperson-count"
                type="number"
                min="1"
                step="1"
                value={inPersonCount}
                onChange={(e) => setInPersonCount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
              />
            </div>
          )}
          <div>
            <label htmlFor="mgr-inperson-qty" className="block font-bold text-ink-base mb-1">
              {selectedInPersonMaterial?.default_unit === "LITER"
                ? "Volume aferido (LITER, opcional)"
                : "Peso aferido (KG, opcional)"}
            </label>
            <input
              id="mgr-inperson-qty"
              type="number"
              min="0.01"
              step="0.01"
              placeholder="Vazio = não aferido"
              value={inPersonQty}
              onChange={(e) => setInPersonQty(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleAddInPersonLine}
            className="px-3 py-1.5 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-default font-bold inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5 text-ink-accent" />
            <span>Adicionar item ao protocolo presencial</span>
          </button>
          <span className="text-[11px] text-ink-muted">
            Gestor sem limite de 1 entrega/dia; volumes acima dos limites públicos exigem justificativa.
          </span>
        </div>

        {inPersonLines.length > 0 && (
          <ul className="space-y-1.5 p-3 rounded-2xl bg-surface-subtle border border-edge-subtle">
            {inPersonLines.map((line) => (
              <li
                key={line.material.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span>
                  <strong>{line.material.name}</strong>:{" "}
                  {[
                    line.declaredItemCount !== null ? `${line.declaredItemCount} un.` : null,
                    line.declaredMeasurementValue !== null && line.declaredMeasurementUnit
                      ? `${line.declaredMeasurementValue} ${line.declaredMeasurementUnit}`
                      : line.declaredItemCount !== null
                        ? "Sem aferição de peso"
                        : null,
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setInPersonLines((prev) =>
                      prev.filter((l) => l.material.id !== line.material.id)
                    )
                  }
                  className="text-status-errFg font-bold inline-flex items-center gap-1 hover:underline"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remover</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {(checkAnyLineExceedsPublicLimits(
          inPersonLines.length > 0
            ? inPersonLines
            : (() => {
                const { line } = buildCurrentInPersonLine();
                return line ? [line] : [];
              })()
        ) ||
          inPersonExceptional) && (
          <div className="p-3.5 rounded-2xl bg-status-warnBg border border-status-warnBorder space-y-2 text-status-warnFg">
            <label className="flex items-center gap-2 font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={inPersonExceptional}
                onChange={(e) => setInPersonExceptional(e.target.checked)}
              />
              <span>Confirmar recebimento presencial excepcional acima dos limites públicos</span>
            </label>
            <input
              type="text"
              maxLength={500}
              value={inPersonExceptionalReason}
              onChange={(e) => setInPersonExceptionalReason(e.target.value)}
              placeholder="Justificativa obrigatória (ex.: entrega institucional ou mutirão escolar)"
              className="w-full px-3 py-2 rounded-xl bg-surface-card text-ink-base border border-edge-default"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="mgr-inperson-notes" className="block font-bold text-ink-base mb-1">
              Observação do recebimento (opcional)
            </label>
            <input
              id="mgr-inperson-notes"
              type="text"
              maxLength={280}
              value={inPersonNotes}
              onChange={(e) => setInPersonNotes(e.target.value)}
              placeholder="Ex.: Entrega presencial no balcão"
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
          <div>
            <label htmlFor="mgr-inperson-conf" className="block font-bold text-ink-base mb-1">
              Conferência declarada
            </label>
            <select
              id="mgr-inperson-conf"
              value={inPersonConference}
              onChange={(e) => setInPersonConference(e.target.value as ConferenceMode)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            >
              <option value="IN_PERSON_MANAGER">Conferido pessoalmente pelo gestor</option>
              <option value="STAFF_ASSISTED_DECLARED">
                Conferido com funcionário responsável (declarado)
              </option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={inPersonConfirmNow}
              onChange={(e) => setInPersonConfirmNow(e.target.checked)}
            />
            <span className="font-bold text-ink-base">
              Confirmar recebimento imediatamente (VERIFIED_RECEIPT)
            </span>
          </label>
        </div>

        <div className="p-3 rounded-xl bg-surface-subtle border border-edge-subtle flex items-start gap-2 text-[11px] text-ink-muted">
          <ShieldCheck className="w-4 h-4 shrink-0 text-ink-accent mt-0.5" />
          <span>
            Titularidade: <strong>Pessoa anônima</strong>. Por segurança contra fraude interna e
            ausência de OTP/SMS no MVP, registros presenciais geram apenas o protocolo operacional.
          </span>
        </div>

        {inPersonReceipt?.receiptProtocol && (
          <div className="p-3 rounded-xl bg-status-okBg border border-status-okBorder text-status-okFg font-mono">
            Protocolo gerado: <strong>{inPersonReceipt.receiptProtocol}</strong> ({inPersonReceipt.status})
          </div>
        )}

        <button
          type="submit"
          disabled={inPersonBusy}
          className="px-5 py-2.5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold inline-flex items-center gap-2 disabled:opacity-60"
        >
          <PlusCircle className="w-4 h-4" />
          <span>{inPersonBusy ? "Gerando protocolo..." : "Gerar protocolo presencial"}</span>
        </button>
      </form>
    </div>
  );
};
