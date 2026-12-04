import React, { useEffect, useMemo, useState } from "react";
import { Link, useInRouterContext } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileSearch,
  KeyRound,
  Minus,
  Plus,
  Recycle,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  fetchDisposalLimitsPolicy,
  lookupDisposalProtocol,
  submitDisposal,
} from "../services/registryService";
import { EMPTY_MATERIALS } from "../../../shared/catalog/materialsCatalogStore";
import { useMaterialsCatalog } from "../../../shared/catalog/useMaterialsCatalog";
import { isDemoModeEnabled } from "../../../shared/config/dataMode";
import { MATERIAL_UNIT_LABELS } from "../../education/data/materialGuidance";
import {
  type AuthenticatedUser,
  type DisposalItemInput,
  type DisposalItemView,
  type DisposalLimitsPolicyView,
  type DisposalReceiptResponse,
  type DisposalStatus,
  type MaterialCatalogItem,
  type MaterialUnit,
  type ProtocolLookupResult,
  type PublicCollectionPoint,
} from "../../../shared/types/domain";

type DeclarationInputMode = "UNITS" | "MEASUREMENT";

interface DraftProtocolItem {
  material: MaterialCatalogItem;
  declaredItemCount: number | null;
  declaredMeasurementValue: number | null;
  declaredMeasurementUnit: MaterialUnit | null;
}

const DEFAULT_FALLBACK_LIMITS: DisposalLimitsPolicyView["policy"] = {
  maxProtocolsPerCitizenPerDay: 1,
  maxMaterialLinesPerProtocol: 5,
  maxUnitCountPerMaterial: 10,
  maxKgPerMaterial: 10,
  maxLiterPerMaterial: 10,
  referenceTimezone: "America/Recife",
  anonymousSessionMaxPerDay: 3,
  policyNotes: "Limites iniciais MVP do EcoCircuito.",
  updatedAt: "",
};

function formatProtocolLineSummary(line: {
  materialName?: string;
  materialDefaultUnit?: MaterialUnit;
  declaredItemCount?: number | null;
  declaredMeasurementValue?: number | null;
  declaredMeasurementUnit?: MaterialUnit | null;
  receivedItemCount?: number | null;
  receivedMeasurementValue?: number | null;
  receivedMeasurementUnit?: MaterialUnit | null;
  itemStatus?: string;
}): string {
  const decl: string[] = [];
  if (line.declaredItemCount !== null && line.declaredItemCount !== undefined) {
    decl.push(`${line.declaredItemCount} un.`);
  }
  if (
    line.declaredMeasurementValue !== null &&
    line.declaredMeasurementValue !== undefined &&
    line.declaredMeasurementUnit
  ) {
    decl.push(`${line.declaredMeasurementValue} ${line.declaredMeasurementUnit}`);
  } else if (line.declaredItemCount !== null && line.declaredItemCount !== undefined) {
    decl.push("Peso não informado");
  }
  return decl.join(" • ");
}

function formatLookupItemsList(items: DisposalItemView[]) {
  return items.map((line) => (
    <li key={line.id} className="text-[11px] text-ink-base">
      <strong>{line.materialName}:</strong> {formatProtocolLineSummary(line)}
      {line.itemStatus !== "PENDING" &&
        (line.receivedItemCount !== null || line.receivedMeasurementValue !== null) && (
          <span className="text-ink-accent">
            {" "}
            → Recebido:{" "}
            {[
              line.receivedItemCount !== null ? `${line.receivedItemCount} un.` : null,
              line.receivedMeasurementValue !== null && line.receivedMeasurementUnit
                ? `${line.receivedMeasurementValue} ${line.receivedMeasurementUnit}`
                : null,
            ]
              .filter(Boolean)
              .join(" • ")}
          </span>
        )}
    </li>
  ));
}

interface DisposalSectionProps {
  points: PublicCollectionPoint[];
  materials?: MaterialCatalogItem[];
  currentUser?: AuthenticatedUser | null;
  preSelectedPoint?: PublicCollectionPoint | null;
  selectedPointId?: string | null;
  onDisposalRecorded?: () => void;
}

const STATUS_BADGE_MAP: Record<DisposalStatus, { label: string; className: string }> = {
  REPORTED_UNVERIFIED: {
    label: "Protocolo emitido (sem entrega confirmada)",
    className: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  },
  PENDING_VALIDATION: {
    label: "Aguardando conferência no ponto",
    className: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  },
  VERIFIED_RECEIPT: {
    label: "Recebimento confirmado pelo gestor",
    className: "bg-status-okBg text-status-okFg border-status-okBorder",
  },
  REJECTED: {
    label: "Recebimento recusado",
    className: "bg-status-errBg text-status-errFg border-status-errBorder",
  },
  CANCELLED: {
    label: "Relato cancelado",
    className: "bg-surface-subtle text-ink-muted border-edge-subtle",
  },
  EXPIRED: {
    label: "Protocolo expirado",
    className: "bg-surface-subtle text-ink-muted border-edge-subtle",
  },
};

export const DisposalSection: React.FC<DisposalSectionProps> = ({
  points,
  materials = EMPTY_MATERIALS,
  currentUser = null,
  preSelectedPoint = null,
  selectedPointId = null,
  onDisposalRecorded,
}) => {
  const verifiedPoints = useMemo(
    () => points.filter((p) => p.verified),
    [points]
  );

  const {
    materials: effectiveMaterials,
    error: catalogError,
    reload: reloadCatalog,
  } = useMaterialsCatalog({
    externalMaterials: materials,
    enabled: !isDemoModeEnabled(),
  });

  const [pointId, setPointId] = useState(verifiedPoints[0]?.id || "");
  const [materialId, setMaterialId] = useState("");
  const [inputMode, setInputMode] = useState<DeclarationInputMode>("UNITS");
  const [itemCountInput, setItemCountInput] = useState("1");
  const [knowsMeasurement, setKnowsMeasurement] = useState(false);
  const [measurementInput, setMeasurementInput] = useState("");
  const [draftItems, setDraftItems] = useState<DraftProtocolItem[]>([]);
  const [limitsView, setLimitsView] = useState<DisposalLimitsPolicyView | null>(null);
  const [notes, setNotes] = useState("");
  const [consideredReuse, setConsideredReuse] = useState(false);
  const [acknowledgedDataSafety, setAcknowledgedDataSafety] = useState(false);
  const [acknowledgedNoPii, setAcknowledgedNoPii] = useState(false);
  const [linkToAccount, setLinkToAccount] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DisposalReceiptResponse | null>(null);
  const [copiedProtocol, setCopiedProtocol] = useState(false);
  const [copiedClaim, setCopiedClaim] = useState(false);

  const [lookupInput, setLookupInput] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<ProtocolLookupResult | null>(null);
  const inRouter = useInRouterContext();

  const effectiveSelectedPointId = preSelectedPoint?.id || selectedPointId;

  useEffect(() => {
    if (effectiveSelectedPointId && verifiedPoints.some((p) => p.id === effectiveSelectedPointId)) {
      setPointId(effectiveSelectedPointId);
    } else if (!verifiedPoints.some((p) => p.id === pointId)) {
      setPointId(verifiedPoints[0]?.id || "");
    }
  }, [effectiveSelectedPointId, verifiedPoints, pointId]);

  const selectedPoint = useMemo(
    () => verifiedPoints.find((p) => p.id === pointId) ?? null,
    [verifiedPoints, pointId]
  );

  const isMaterialAcceptedBySelectedPoint = useMemo(() => {
    return (mat: MaterialCatalogItem): boolean => {
      if (!selectedPoint || selectedPoint.acceptedMaterials.length === 0) {
        return true;
      }
      return selectedPoint.acceptedMaterials.some(
        (acceptedName) => acceptedName.trim().toLowerCase() === mat.name.trim().toLowerCase()
      );
    };
  }, [selectedPoint]);

  useEffect(() => {
    if (effectiveMaterials.length === 0) {
      setMaterialId("");
      return;
    }
    const currentMat = effectiveMaterials.find((m) => m.id === materialId);
    if (!currentMat || !isMaterialAcceptedBySelectedPoint(currentMat)) {
      const firstCompatible = effectiveMaterials.find(isMaterialAcceptedBySelectedPoint);
      setMaterialId(firstCompatible?.id || effectiveMaterials[0]?.id || "");
    }
  }, [effectiveMaterials, materialId, isMaterialAcceptedBySelectedPoint]);

  const selectedMaterial = useMemo(
    () => effectiveMaterials.find((m) => m.id === materialId) ?? null,
    [effectiveMaterials, materialId]
  );

  const selectedMaterialIncompatible =
    selectedMaterial !== null && !isMaterialAcceptedBySelectedPoint(selectedMaterial);

  const isCitizenAuthenticated = currentUser?.role === "CITIZEN";
  const activeLimits = limitsView?.policy ?? DEFAULT_FALLBACK_LIMITS;
  const citizenQuota = limitsView?.citizenQuota ?? null;

  useEffect(() => {
    if (isDemoModeEnabled()) {
      return;
    }
    const controller = new AbortController();
    fetchDisposalLimitsPolicy(controller.signal)
      .then((res) => setLimitsView(res))
      .catch(() => {
        // Fallback silencioso para limites iniciais documentados sem inventar dados de uso
      });
    return () => controller.abort();
  }, [currentUser?.id]);

  useEffect(() => {
    setDraftItems([]);
  }, [pointId]);

  const handleMaterialChange = (nextMatId: string) => {
    setMaterialId(nextMatId);
    setKnowsMeasurement(false);
    setMeasurementInput("");
    setInputMode("UNITS");
    setItemCountInput("1");
  };

  const buildCurrentDraftItem = (): { item: DraftProtocolItem | null; error: string | null } => {
    if (!selectedMaterial) {
      return { item: null, error: "Selecione um material válido do catálogo oficial." };
    }
    if (selectedMaterialIncompatible) {
      return {
        item: null,
        error: `O ponto "${selectedPoint?.name}" não aceita "${selectedMaterial.name}". Escolha um material compatível.`,
      };
    }

    const catUnit = selectedMaterial.default_unit;
    const isCountMode = inputMode === "UNITS" || catUnit === "UNIT";
    let parsedCount: number | null = null;
    let parsedMeasure: number | null = null;
    let measureUnit: MaterialUnit | null = null;

    if (isCountMode) {
      const countNum = Number(itemCountInput);
      if (!Number.isFinite(countNum) || !Number.isInteger(countNum) || countNum < 1) {
        return {
          item: null,
          error: "Informe uma quantidade de itens inteira e maior ou igual a 1.",
        };
      }
      if (countNum > activeLimits.maxUnitCountPerMaterial) {
        return {
          item: null,
          error: `Limite máximo para "${selectedMaterial.name}": ${activeLimits.maxUnitCountPerMaterial} unidade(s) por material.`,
        };
      }
      parsedCount = countNum;

      if (knowsMeasurement) {
        const mNum = Number(measurementInput.replace(",", "."));
        if (!Number.isFinite(mNum) || mNum <= 0) {
          return {
            item: null,
            error:
              "Peso ou volume desconhecido não deve ser preenchido como zero; marque 'Não sei o peso' ou informe um valor maior que zero.",
          };
        }
        const mUnit: MaterialUnit = catUnit === "LITER" ? "LITER" : "KG";
        const maxAllowed =
          mUnit === "KG" ? activeLimits.maxKgPerMaterial : activeLimits.maxLiterPerMaterial;
        if (mNum > maxAllowed) {
          return {
            item: null,
            error: `O valor ${mNum} ${mUnit} excede o limite de ${maxAllowed} ${mUnit} para "${selectedMaterial.name}".`,
          };
        }
        parsedMeasure = mNum;
        measureUnit = mUnit;
      }
    } else {
      const mNum = Number(measurementInput.replace(",", "."));
      if (!Number.isFinite(mNum) || mNum <= 0) {
        return {
          item: null,
          error:
            "Informe peso ou volume maior que zero (zero não é aceito; se não souber, troque para 'Contar por unidades').",
        };
      }
      const mUnit: MaterialUnit = catUnit === "LITER" ? "LITER" : "KG";
      const maxAllowed =
        mUnit === "KG" ? activeLimits.maxKgPerMaterial : activeLimits.maxLiterPerMaterial;
      if (mNum > maxAllowed) {
        return {
          item: null,
          error: `Medição de ${mNum} ${mUnit} excede o limite configurado de ${maxAllowed} ${mUnit} por material.`,
        };
      }
      parsedMeasure = mNum;
      measureUnit = mUnit;
    }

    return {
      item: {
        material: selectedMaterial,
        declaredItemCount: parsedCount,
        declaredMeasurementValue: parsedMeasure,
        declaredMeasurementUnit: measureUnit,
      },
      error: null,
    };
  };

  const handleAddItemToProtocol = () => {
    setFeedbackError(null);
    if (draftItems.length >= activeLimits.maxMaterialLinesPerProtocol) {
      setFeedbackError(
        `Limite atingido: cada protocolo aceita no máximo ${activeLimits.maxMaterialLinesPerProtocol} categorias de materiais.`
      );
      return;
    }
    const { item, error } = buildCurrentDraftItem();
    if (error || !item) {
      setFeedbackError(error || "Preencha corretamente o item antes de adicionar.");
      return;
    }
    if (draftItems.some((d) => d.material.id === item.material.id)) {
      setFeedbackError(
        `O material "${item.material.name}" já está na lista deste protocolo. Remova-o para ajustar a quantidade.`
      );
      return;
    }
    setDraftItems((prev) => [...prev, item]);
    setItemCountInput("1");
    setMeasurementInput("");
    setKnowsMeasurement(false);
  };

  const handleRemoveDraftItem = (matId: string) => {
    setDraftItems((prev) => prev.filter((d) => d.material.id !== matId));
  };

  const handleCopyProtocol = async () => {
    if (!receipt?.receiptProtocol || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(receipt.receiptProtocol);
      setCopiedProtocol(true);
      setTimeout(() => setCopiedProtocol(false), 2500);
    } catch {
      setCopiedProtocol(false);
    }
  };

  const handleCopyClaimToken = async () => {
    if (!receipt?.claimToken || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(receipt.claimToken);
      setCopiedClaim(true);
      setTimeout(() => setCopiedClaim(false), 2500);
    } catch {
      setCopiedClaim(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError(null);
    setReceipt(null);
    setCopiedProtocol(false);
    setCopiedClaim(false);

    if (!acknowledgedDataSafety || !acknowledgedNoPii) {
      setFeedbackError(
        "Leia e confirme os avisos de higiene de dados e privacidade antes de enviar o registro."
      );
      return;
    }

    let itemsToSubmit: DraftProtocolItem[] = draftItems;
    if (itemsToSubmit.length === 0) {
      const { item, error } = buildCurrentDraftItem();
      if (!isDemoModeEnabled() && (error || !item)) {
        setFeedbackError(error || "Preencha ao menos um material válido.");
        return;
      }
      if (item) {
        itemsToSubmit = [item];
      }
    }

    if (!isDemoModeEnabled()) {
      if (!pointId) {
        setFeedbackError("Selecione um ponto de coleta verificado antes de registrar.");
        return;
      }
      if (itemsToSubmit.length === 0) {
        setFeedbackError("Adicione ao menos um material compatível ao protocolo.");
        return;
      }
      if (itemsToSubmit.length > activeLimits.maxMaterialLinesPerProtocol) {
        setFeedbackError(
          `Máximo de ${activeLimits.maxMaterialLinesPerProtocol} categorias por protocolo.`
        );
        return;
      }
      if (
        isCitizenAuthenticated &&
        linkToAccount &&
        citizenQuota &&
        citizenQuota.remainingProtocolsToday <= 0
      ) {
        setFeedbackError(
          `Sua conta já atingiu o limite diário de ${citizenQuota.maxProtocolsPerDay} protocolo(s) para hoje (${citizenQuota.referenceLocalDate}).`
        );
        return;
      }
    }

    const payloadItems: DisposalItemInput[] = itemsToSubmit.map((d) => ({
      materialId: d.material.id,
      declaredItemCount: d.declaredItemCount,
      declaredMeasurementValue: d.declaredMeasurementValue,
      declaredMeasurementUnit: d.declaredMeasurementUnit,
    }));

    setIsSubmitting(true);
    try {
      const response = await submitDisposal({
        pointId,
        materialId: payloadItems[0]?.materialId || selectedMaterial?.id || "",
        items: payloadItems,
        consideredReuse,
        acknowledgedDataSafetyGuidance: acknowledgedDataSafety,
        notes: notes.trim() || undefined,
        linkToAccount: isCitizenAuthenticated ? linkToAccount : false,
      });
      setReceipt(response);
      if (response.receiptProtocol) {
        setLookupInput(response.receiptProtocol);
      }
      setDraftItems([]);
      setNotes("");
      setItemCountInput("1");
      setMeasurementInput("");
      setKnowsMeasurement(false);
      onDisposalRecorded?.();
      if (!isDemoModeEnabled()) {
        fetchDisposalLimitsPolicy()
          .then((res) => setLimitsView(res))
          .catch(() => undefined);
      }
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : "Erro ao processar registro.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupResult(null);

    const trimmed = lookupInput.trim();
    if (!trimmed) {
      setLookupError("Informe um código de protocolo no formato ECO-XXXX-XXXX-XXXX.");
      return;
    }

    setLookupLoading(true);
    try {
      const res = await lookupDisposalProtocol(trimmed);
      setLookupResult(res);
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : "Não foi possível consultar o protocolo informado."
      );
    } finally {
      setLookupLoading(false);
    }
  };

  return (
    <section
      id="meu-impacto"
      className="py-14 bg-surface-subtle border-t border-edge-subtle scroll-mt-16"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-ink-accent">
                Registro cidadão e protocolo
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-ink-heading mt-1">
                Registrar descarte eletrônico
              </h2>
              <p className="text-sm text-ink-muted mt-3 leading-relaxed">
                O registro padrão é anônimo e gera um protocolo exclusivo (
                <code className="font-mono">ECO-XXXX-XXXX-XXXX</code>) para consulta posterior.
                Se desejar, contas de cidadão podem vincular o registro ao seu histórico pessoal.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-surface-card border border-edge-subtle space-y-3 text-xs text-ink-base">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-ink-accent shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-ink-heading">Privacidade por padrão (LGPD)</p>
                  <p className="text-ink-muted mt-0.5 leading-relaxed">
                    A tabela principal de descartes não grava e-mail, IP ou identificação do
                    cidadão. O vínculo pessoal opt-in fica isolado e pode ser desfeito a qualquer
                    momento em{" "}
                    {isCitizenAuthenticated ? (
                      inRouter ? (
                        <Link to="/historico" className="font-bold text-ink-accent underline">
                          Meu Histórico
                        </Link>
                      ) : (
                        <a href="/historico" className="font-bold text-ink-accent underline">
                          Meu Histórico
                        </a>
                      )
                    ) : (
                      <span>sua conta cidadã</span>
                    )}
                    .
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Recycle className="w-4 h-4 text-ink-accent shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-ink-heading">Separação entre relato e estoque</p>
                  <p className="text-ink-muted mt-0.5 leading-relaxed">
                    Sua autodeclaração recebe o status{" "}
                    <code className="font-mono">REPORTED_UNVERIFIED</code> e não altera o volume
                    físico operacional informado pelo gestor do ponto.
                  </p>
                </div>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleLookup(e)}
              className="p-5 rounded-3xl bg-surface-card border border-edge-subtle space-y-3"
            >
              <div className="flex items-center gap-2">
                <FileSearch className="w-4 h-4 text-ink-accent shrink-0" />
                <h3 className="text-sm font-extrabold text-ink-heading">
                  Consultar status por protocolo
                </h3>
              </div>
              <p className="text-xs text-ink-muted">
                Consulta pública não pessoal utilizando o código emitido no registro.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <label htmlFor="protocol-lookup-input" className="sr-only">
                  Código do protocolo
                </label>
                <input
                  id="protocol-lookup-input"
                  type="text"
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  placeholder="Ex.: ECO-ABCD-EFGH-2345"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-default text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-focus-ring"
                />
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="px-4 py-2.5 rounded-xl bg-action-secondary hover:bg-surface-muted border border-edge-default text-xs font-bold text-ink-heading transition-colors disabled:opacity-60"
                >
                  {lookupLoading ? "Consultando..." : "Consultar"}
                </button>
              </div>

              {lookupError && (
                <p className="text-xs text-status-errFg font-medium" role="alert">
                  {lookupError}
                </p>
              )}

              {lookupResult && (
                <div className="p-3.5 rounded-2xl bg-surface-subtle border border-edge-default space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-ink-heading">{lookupResult.pointName}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                        STATUS_BADGE_MAP[lookupResult.status].className
                      }`}
                    >
                      {STATUS_BADGE_MAP[lookupResult.status].label}
                    </span>
                  </div>
                  {lookupResult.items && lookupResult.items.length > 0 ? (
                    <ul className="space-y-1">
                      {formatLookupItemsList(lookupResult.items)}
                    </ul>
                  ) : (
                    <p className="text-ink-base">
                      {lookupResult.materialName} — Declarado: {lookupResult.quantity}{" "}
                      {MATERIAL_UNIT_LABELS[lookupResult.unit] ?? lookupResult.unit}
                      {lookupResult.receivedQuantity !== undefined &&
                      lookupResult.receivedQuantity !== null &&
                      lookupResult.receivedQuantity !== lookupResult.quantity
                        ? ` • Recebido conferido: ${lookupResult.receivedQuantity} ${lookupResult.unit}`
                        : ""}
                    </p>
                  )}
                  <p className="text-[11px] text-ink-muted">
                    Registrado em {new Date(lookupResult.createdAt).toLocaleString("pt-BR")}
                    {lookupResult.validatedAt
                      ? ` • Validado em ${new Date(lookupResult.validatedAt).toLocaleString("pt-BR")}`
                      : ""}
                    {lookupResult.cancelledAt
                      ? ` • Cancelado em ${new Date(lookupResult.cancelledAt).toLocaleString("pt-BR")}`
                      : ""}
                  </p>
                </div>
              )}
            </form>
          </div>

          <form
            noValidate
            onSubmit={(e) => void handleSubmit(e)}
            className="lg:col-span-7 bg-surface-card rounded-3xl border border-edge-subtle p-6 sm:p-8 shadow-sm space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-extrabold text-ink-heading">
                Formulário de registro de descarte
              </h3>
              <span className="px-2.5 py-1 rounded-full bg-surface-subtle border border-edge-subtle text-[11px] font-semibold text-ink-muted">
                Até {activeLimits.maxMaterialLinesPerProtocol} materiais/protocolo • Máx.{" "}
                {activeLimits.maxUnitCountPerMaterial} un. ou {activeLimits.maxKgPerMaterial} kg
              </span>
            </div>

            {!isDemoModeEnabled() && (
              <div className="p-3 rounded-2xl bg-surface-subtle border border-edge-subtle text-[11px] text-ink-muted space-y-1">
                <p>
                  <strong className="text-ink-base">Limites operacionais do MVP:</strong>{" "}
                  máximo de {activeLimits.maxProtocolsPerCitizenPerDay} protocolo/dia por conta
                  cidadã ({activeLimits.referenceTimezone}), {activeLimits.maxUnitCountPerMaterial}{" "}
                  unidades ou {activeLimits.maxKgPerMaterial} kg ({activeLimits.maxLiterPerMaterial}{" "}
                  L) por categoria.
                </p>
                {citizenQuota && (
                  <p className={citizenQuota.remainingProtocolsToday === 0 ? "text-status-warnFg font-bold" : ""}>
                    Cota da sua conta hoje ({citizenQuota.referenceLocalDate}):{" "}
                    {citizenQuota.protocolsCreatedToday}/{citizenQuota.maxProtocolsPerDay} utilizado(s)
                    {citizenQuota.remainingProtocolsToday === 0
                      ? " — limite diário atingido (cancelamentos não liberam novo envio hoje)."
                      : " — disponível."}
                  </p>
                )}
              </div>
            )}

            {verifiedPoints.length === 0 && !isDemoModeEnabled() && (
              <div className="p-3.5 rounded-2xl bg-status-warnBg border border-status-warnBorder text-xs text-status-warnFg">
                Nenhum ponto verificado carregado na busca atual. Amplie a busca no mapa acima para
                selecionar um local ativo.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="disposal-point-select"
                  className="block text-xs font-bold text-ink-base mb-1.5"
                >
                  Ponto de coleta verificado
                </label>
                <select
                  id="disposal-point-select"
                  value={pointId}
                  onChange={(e) => setPointId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-default text-sm focus:outline-none focus:ring-2 focus:ring-focus-ring"
                >
                  {verifiedPoints.length === 0 ? (
                    <option value="">Nenhum ponto disponível</option>
                  ) : (
                    verifiedPoints.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.city}/{p.state})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="disposal-material-select"
                  className="block text-xs font-bold text-ink-base mb-1.5"
                >
                  Material (catálogo oficial)
                </label>
                <select
                  id="disposal-material-select"
                  value={materialId}
                  onChange={(e) => handleMaterialChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-default text-sm focus:outline-none focus:ring-2 focus:ring-focus-ring"
                >
                  {effectiveMaterials.length === 0 ? (
                    <option value="">Catálogo indisponível</option>
                  ) : (
                    effectiveMaterials.map((mat) => {
                      const accepted = isMaterialAcceptedBySelectedPoint(mat);
                      return (
                        <option key={mat.id} value={mat.id} disabled={!accepted}>
                          {mat.name} ({mat.default_unit})
                          {accepted ? "" : " — não aceito neste ponto"}
                        </option>
                      );
                    })
                  )}
                </select>
                {catalogError && effectiveMaterials.length === 0 && (
                  <p className="mt-1 text-[11px] text-status-errFg flex items-center justify-between gap-2">
                    <span>Falha ao carregar catálogo oficial.</span>
                    <button
                      type="button"
                      onClick={() => void reloadCatalog()}
                      className="font-bold underline hover:no-underline"
                    >
                      Tentar novamente
                    </button>
                  </p>
                )}
              </div>
            </div>

            {selectedPoint && selectedPoint.acceptedMaterials.length === 0 && (
              <p className="text-[11px] text-ink-muted">
                Observação: este ponto ainda não detalhou restrições por material; confirme no local
                antes da entrega.
              </p>
            )}

            {selectedMaterialIncompatible && (
              <div
                className="p-3 rounded-xl bg-status-warnBg border border-status-warnBorder text-xs text-status-warnFg flex items-center gap-2"
                role="status"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  O ponto selecionado não aceita o material atual. Escolha um material habilitado.
                </span>
              </div>
            )}

            <div className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-3">
              {selectedMaterial && selectedMaterial.default_unit !== "UNIT" && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-bold text-ink-base">
                    Como deseja informar "{selectedMaterial.name}"?
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Modo de declaração do material"
                    className="flex flex-wrap gap-2"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={inputMode === "UNITS"}
                      onClick={() => {
                        setInputMode("UNITS");
                        setKnowsMeasurement(false);
                        setMeasurementInput("");
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        inputMode === "UNITS"
                          ? "bg-action-primary text-action-primaryFg border-action-primary"
                          : "bg-surface-card text-ink-base border-edge-default hover:bg-surface-muted"
                      }`}
                    >
                      Por unidades (sem precisar pesar)
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={inputMode === "MEASUREMENT"}
                      onClick={() => {
                        setInputMode("MEASUREMENT");
                        setKnowsMeasurement(true);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        inputMode === "MEASUREMENT"
                          ? "bg-action-primary text-action-primaryFg border-action-primary"
                          : "bg-surface-card text-ink-base border-edge-default hover:bg-surface-muted"
                      }`}
                    >
                      Sei o {selectedMaterial.default_unit === "KG" ? "peso em kg" : "volume em L"}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                {(inputMode === "UNITS" || selectedMaterial?.default_unit === "UNIT") && (
                  <div>
                    <label
                      htmlFor="disposal-item-count"
                      className="block text-xs font-bold text-ink-base mb-1.5"
                    >
                      Quantidade de itens (unidades)
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Diminuir unidades"
                        onClick={() =>
                          setItemCountInput((prev) => String(Math.max(1, Number(prev || "1") - 1)))
                        }
                        className="p-2.5 rounded-xl bg-surface-card border border-edge-default hover:bg-surface-muted"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        id="disposal-item-count"
                        type="number"
                        min="1"
                        max={activeLimits.maxUnitCountPerMaterial}
                        step="1"
                        value={itemCountInput}
                        onChange={(e) => setItemCountInput(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-card border border-edge-default text-sm text-center font-bold focus:outline-none focus:ring-2 focus:ring-focus-ring"
                      />
                      <button
                        type="button"
                        aria-label="Aumentar unidades"
                        onClick={() =>
                          setItemCountInput((prev) =>
                            String(
                              Math.min(
                                activeLimits.maxUnitCountPerMaterial,
                                Number(prev || "1") + 1
                              )
                            )
                          )
                        }
                        className="p-2.5 rounded-xl bg-surface-card border border-edge-default hover:bg-surface-muted"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {inputMode === "UNITS" && (
                  <div className="space-y-1.5">
                    <span className="block text-xs font-bold text-ink-base">
                      {selectedMaterial?.default_unit === "LITER" ? "Volume" : "Peso aproximado"}
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Informar peso opcional"
                      className="flex flex-wrap gap-2"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!knowsMeasurement}
                        onClick={() => {
                          setKnowsMeasurement(false);
                          setMeasurementInput("");
                        }}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border ${
                          !knowsMeasurement
                            ? "bg-surface-brandSoft text-ink-heading border-edge-brand"
                            : "bg-surface-card text-ink-muted border-edge-default"
                        }`}
                      >
                        Não sei o peso
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={knowsMeasurement}
                        onClick={() => setKnowsMeasurement(true)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border ${
                          knowsMeasurement
                            ? "bg-surface-brandSoft text-ink-heading border-edge-brand"
                            : "bg-surface-card text-ink-muted border-edge-default"
                        }`}
                      >
                        Informar ({selectedMaterial?.default_unit === "LITER" ? "L" : "kg"})
                      </button>
                    </div>
                  </div>
                )}

                {(inputMode === "MEASUREMENT" || knowsMeasurement) && (
                  <div>
                    <label
                      htmlFor="disposal-quantity"
                      className="block text-xs font-bold text-ink-base mb-1.5"
                    >
                      {selectedMaterial?.default_unit === "LITER"
                        ? "Volume estimado (L)"
                        : "Peso estimado (kg)"}
                    </label>
                    <input
                      id="disposal-quantity"
                      type="number"
                      min="0.01"
                      max={
                        selectedMaterial?.default_unit === "LITER"
                          ? activeLimits.maxLiterPerMaterial
                          : activeLimits.maxKgPerMaterial
                      }
                      step="0.01"
                      placeholder="Ex.: 1.5"
                      value={measurementInput}
                      onChange={(e) => setMeasurementInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-card border border-edge-default text-sm focus:outline-none focus:ring-2 focus:ring-focus-ring"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleAddItemToProtocol}
                  disabled={selectedMaterialIncompatible}
                  className="px-3.5 py-2 rounded-xl bg-surface-card hover:bg-surface-muted border border-edge-strong text-xs font-bold text-ink-heading inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5 text-ink-accent" />
                  <span>Adicionar material ao protocolo</span>
                </button>
                <span className="text-[11px] text-ink-muted">
                  {draftItems.length > 0
                    ? `${draftItems.length}/${activeLimits.maxMaterialLinesPerProtocol} categoria(s) no protocolo`
                    : "Você pode adicionar vários materiais no mesmo protocolo ECO"}
                </span>
              </div>

              {draftItems.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-edge-subtle">
                  <p className="text-xs font-bold text-ink-heading">
                    Resumo dos materiais neste protocolo ({draftItems.length}):
                  </p>
                  <ul className="space-y-1.5">
                    {draftItems.map((line) => (
                      <li
                        key={line.material.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-card border border-edge-subtle text-xs"
                      >
                        <span>
                          <strong>{line.material.name}</strong> —{" "}
                          {formatProtocolLineSummary({
                            declaredItemCount: line.declaredItemCount,
                            declaredMeasurementValue: line.declaredMeasurementValue,
                            declaredMeasurementUnit: line.declaredMeasurementUnit,
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftItem(line.material.id)}
                          aria-label={`Remover ${line.material.name}`}
                          className="text-status-errFg hover:underline inline-flex items-center gap-1 font-bold text-[11px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remover</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="disposal-notes"
                className="block text-xs font-bold text-ink-base mb-1.5"
              >
                Observação opcional (sem dados pessoais)
              </label>
              <input
                id="disposal-notes"
                type="text"
                maxLength={280}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Pilhas embaladas e aparelhos com bateria intacta"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-edge-default text-sm focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>

            {/* Consentimentos explicitos e desmarcados por padrao */}
            <div className="space-y-3 pt-2 border-t border-edge-subtle">
              <label className="flex items-start gap-3 cursor-pointer text-xs text-ink-base">
                <input
                  type="checkbox"
                  checked={consideredReuse}
                  onChange={(e) => setConsideredReuse(e.target.checked)}
                  className="mt-0.5 rounded border-edge-strong text-action-primary focus:ring-focus-ring"
                />
                <span>
                  Avaliei previamente se o aparelho ainda funciona para <strong>reuso, reparo ou doação</strong>{" "}
                  (hierarquia da economia circular).
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer text-xs text-ink-base">
                <input
                  type="checkbox"
                  checked={acknowledgedDataSafety}
                  onChange={(e) => setAcknowledgedDataSafety(e.target.checked)}
                  className="mt-0.5 rounded border-edge-strong text-action-primary focus:ring-focus-ring"
                />
                <span>
                  Confirmo que li as recomendações de <strong>remoção de dados pessoais, backup, chip SIM e restauração de fábrica</strong>{" "}
                  quando aplicável.
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer text-xs text-ink-base">
                <input
                  type="checkbox"
                  checked={acknowledgedNoPii}
                  onChange={(e) => setAcknowledgedNoPii(e.target.checked)}
                  className="mt-0.5 rounded border-edge-strong text-action-primary focus:ring-focus-ring"
                />
                <span>
                  Estou ciente de que este registro possui status inicial{" "}
                  <code className="font-mono">REPORTED_UNVERIFIED</code> e não inclui dados pessoais
                  no registro anônimo.
                </span>
              </label>

              {isCitizenAuthenticated && (
                <label className="flex items-start gap-3 cursor-pointer text-xs text-ink-base p-3 rounded-xl bg-surface-subtle border border-edge-default">
                  <input
                    type="checkbox"
                    checked={linkToAccount}
                    onChange={(e) => setLinkToAccount(e.target.checked)}
                    className="mt-0.5 rounded border-edge-strong text-action-primary focus:ring-focus-ring"
                  />
                  <span>
                    <strong>Vincular este registro ao meu histórico pessoal</strong> (opcional, conta{" "}
                    {currentUser.email}). Pode ser desvinculado a qualquer momento em{" "}
                    {inRouter ? (
                      <Link to="/historico" className="font-bold text-ink-accent underline">
                        Meu Histórico
                      </Link>
                    ) : (
                      <a href="/historico" className="font-bold text-ink-accent underline">
                        Meu Histórico
                      </a>
                    )}
                    .
                  </span>
                </label>
              )}
            </div>

            {feedbackError && (
              <div
                className="p-3.5 rounded-xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2.5"
                role="alert"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{feedbackError}</span>
              </div>
            )}

            {receipt && (
              <div
                className="p-4 rounded-2xl bg-status-okBg border border-status-okBorder text-xs text-status-okFg space-y-2"
                role="status"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-extrabold inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Descarte registrado ({receipt.status})
                  </span>
                  {receipt.linkedToAccount &&
                    (inRouter ? (
                      <Link to="/historico" className="font-bold underline">
                        Ver em Meu Histórico →
                      </Link>
                    ) : (
                      <a href="/historico" className="font-bold underline">
                        Ver em Meu Histórico →
                      </a>
                    ))}
                </div>
                {receipt.receiptProtocol && (
                  <div className="flex flex-wrap items-center gap-2 bg-surface-card/80 text-ink-heading p-2.5 rounded-xl border border-edge-subtle">
                    <span className="font-semibold">Protocolo (apresente no ponto):</span>
                    <code className="font-mono font-extrabold text-sm">
                      {receipt.receiptProtocol}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyProtocol()}
                      className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-subtle hover:bg-surface-muted border border-edge-default text-[11px] font-bold"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedProtocol ? "Copiado!" : "Copiar protocolo"}</span>
                    </button>
                  </div>
                )}
                {receipt.claimToken && (
                  <div className="p-3 rounded-xl bg-status-warnBg border border-status-warnBorder text-status-warnFg space-y-2">
                    <div className="flex items-center gap-1.5 font-extrabold">
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>Credencial privada de vinculação (EXIBIDA UMA ÚNICA VEZ)</span>
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      Guarde em local seguro e <strong>não entregue este código ao ponto</strong>.
                      Use-o com seu protocolo caso crie conta no futuro para vincular o registro e
                      eventuais pontos confirmados
                      {receipt.claimTokenExpiresAt
                        ? ` (expira em ${new Date(receipt.claimTokenExpiresAt).toLocaleDateString("pt-BR")})`
                        : ""}
                      .
                    </p>
                    <div className="flex flex-wrap items-center gap-2 bg-surface-card text-ink-heading p-2 rounded-lg border border-edge-default">
                      <code className="font-mono font-extrabold text-xs">
                        {receipt.claimToken}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyClaimToken()}
                        className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-md bg-surface-subtle hover:bg-surface-muted border border-edge-default text-[11px] font-bold"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedClaim ? "Credencial copiada!" : "Copiar credencial"}</span>
                      </button>
                    </div>
                  </div>
                )}
                {receipt.items && receipt.items.length > 0 && (
                  <ul className="space-y-0.5 text-[11px] bg-surface-card/60 p-2 rounded-lg border border-edge-subtle">
                    {receipt.items.map((it) => (
                      <li key={it.id}>
                        <strong>{it.materialName}:</strong> {formatProtocolLineSummary(it)}
                      </li>
                    ))}
                  </ul>
                )}
                <p>{receipt.message}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || selectedMaterialIncompatible}
              className="w-full py-3.5 px-6 rounded-2xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>{isSubmitting ? "Registrando no servidor..." : "Registrar descarte"}</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};
