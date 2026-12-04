import React, { useCallback, useEffect, useState } from "react";
import { Save, ShieldAlert } from "lucide-react";
import {
  fetchDisposalLimitsPolicy,
  updateAdminDisposalLimitsPolicy,
} from "../services/registryService";
import { type DisposalLimitPolicy } from "../../../shared/types/domain";

interface AdminDisposalLimitsPanelProps {
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
  initialExpanded?: boolean;
}

export const AdminDisposalLimitsPanel: React.FC<AdminDisposalLimitsPanelProps> = ({
  onFeedback,
  onError,
  initialExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(initialExpanded);
  const [policy, setPolicy] = useState<DisposalLimitPolicy | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [maxProtocolsDay, setMaxProtocolsDay] = useState("1");
  const [maxLinesProtocol, setMaxLinesProtocol] = useState("5");
  const [maxUnitsMaterial, setMaxUnitsMaterial] = useState("10");
  const [maxKgMaterial, setMaxKgMaterial] = useState("10");
  const [maxLiterMaterial, setMaxLiterMaterial] = useState("10");
  const [referenceTimezone, setReferenceTimezone] = useState("America/Recife");
  const [anonSessionMaxDay, setAnonSessionMaxDay] = useState("3");
  const [policyNotes, setPolicyNotes] = useState("");

  const loadPolicy = useCallback(async () => {
    setLoading(true);
    try {
      const view = await fetchDisposalLimitsPolicy();
      const p = view.policy;
      setPolicy(p);
      setMaxProtocolsDay(String(p.maxProtocolsPerCitizenPerDay));
      setMaxLinesProtocol(String(p.maxMaterialLinesPerProtocol));
      setMaxUnitsMaterial(String(p.maxUnitCountPerMaterial));
      setMaxKgMaterial(String(p.maxKgPerMaterial));
      setMaxLiterMaterial(String(p.maxLiterPerMaterial));
      setReferenceTimezone(p.referenceTimezone);
      setAnonSessionMaxDay(String(p.anonymousSessionMaxPerDay));
      setPolicyNotes(p.policyNotes);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao carregar limites diários.");
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    if (expanded) {
      void loadPolicy();
    }
  }, [expanded, loadPolicy]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const pDay = Number(maxProtocolsDay);
    const mLines = Number(maxLinesProtocol);
    const uMax = Number(maxUnitsMaterial);
    const kgMax = Number(maxKgMaterial);
    const literMax = Number(maxLiterMaterial);
    const anonMax = Number(anonSessionMaxDay);

    if (
      !Number.isInteger(pDay) ||
      pDay < 1 ||
      !Number.isInteger(mLines) ||
      mLines < 1 ||
      !Number.isInteger(uMax) ||
      uMax < 1 ||
      !Number.isFinite(kgMax) ||
      kgMax <= 0 ||
      !Number.isFinite(literMax) ||
      literMax <= 0 ||
      !Number.isInteger(anonMax) ||
      anonMax < 1
    ) {
      onError("Informe limites numéricos positivos e válidos para cada unidade separada.");
      return;
    }

    setBusy(true);
    try {
      const updated = await updateAdminDisposalLimitsPolicy({
        maxProtocolsPerCitizenPerDay: pDay,
        maxMaterialLinesPerProtocol: mLines,
        maxUnitCountPerMaterial: uMax,
        maxKgPerMaterial: kgMax,
        maxLiterPerMaterial: literMax,
        referenceTimezone,
        anonymousSessionMaxPerDay: anonMax,
        policyNotes,
      });
      setPolicy(updated);
      onFeedback(
        `Limites atualizados (${updated.maxProtocolsPerCitizenPerDay}/dia, ${updated.maxUnitCountPerMaterial} un, ${updated.maxKgPerMaterial} kg, ${updated.maxLiterPerMaterial} L — fuso ${updated.referenceTimezone}).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao salvar política de limites.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="p-6 rounded-3xl bg-surface-card border border-edge-subtle space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-ink-accent" />
            <span>Limites Diários Antifraude e Quantidades Máximas</span>
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Política operacional do EcoCircuito aplicada por unidade (<code>UNIT</code>,{" "}
            <code>KG</code> e <code>LITER</code> sem conversões). Não representa norma ambiental
            ou limite legal universal.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-default text-xs font-bold text-ink-heading transition-colors"
        >
          {expanded ? "Ocultar limites" : "Configurar limites"}
        </button>
      </div>

      {expanded && (
        <div className="space-y-4 text-xs pt-2 border-t border-edge-subtle">
          {loading || !policy ? (
            <p className="text-ink-muted">Carregando política de limites...</p>
          ) : (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="lim-protocols-day" className="block font-bold mb-1">
                    Protocolos/dia (conta CITIZEN)
                  </label>
                  <input
                    id="lim-protocols-day"
                    type="number"
                    min="1"
                    max="100"
                    value={maxProtocolsDay}
                    onChange={(e) => setMaxProtocolsDay(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
                  />
                </div>
                <div>
                  <label htmlFor="lim-lines-protocol" className="block font-bold mb-1">
                    Categorias por protocolo
                  </label>
                  <input
                    id="lim-lines-protocol"
                    type="number"
                    min="1"
                    max="30"
                    value={maxLinesProtocol}
                    onChange={(e) => setMaxLinesProtocol(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
                  />
                </div>
                <div>
                  <label htmlFor="lim-units-material" className="block font-bold mb-1">
                    Máx. unidades por material (UNIT)
                  </label>
                  <input
                    id="lim-units-material"
                    type="number"
                    min="1"
                    max="10000"
                    value={maxUnitsMaterial}
                    onChange={(e) => setMaxUnitsMaterial(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
                  />
                </div>
                <div>
                  <label htmlFor="lim-kg-material" className="block font-bold mb-1">
                    Máx. quilogramas por material (KG)
                  </label>
                  <input
                    id="lim-kg-material"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="10000"
                    value={maxKgMaterial}
                    onChange={(e) => setMaxKgMaterial(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
                  />
                </div>
                <div>
                  <label htmlFor="lim-liter-material" className="block font-bold mb-1">
                    Máx. litros por material (LITER)
                  </label>
                  <input
                    id="lim-liter-material"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="10000"
                    value={maxLiterMaterial}
                    onChange={(e) => setMaxLiterMaterial(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
                  />
                </div>
                <div>
                  <label htmlFor="lim-anon-day" className="block font-bold mb-1">
                    Proteção sessão anônima/dia
                  </label>
                  <input
                    id="lim-anon-day"
                    type="number"
                    min="1"
                    max="100"
                    value={anonSessionMaxDay}
                    onChange={(e) => setAnonSessionMaxDay(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="lim-timezone" className="block font-bold mb-1">
                    Fuso horário de corte diário (IANA)
                  </label>
                  <input
                    id="lim-timezone"
                    type="text"
                    value={referenceTimezone}
                    onChange={(e) => setReferenceTimezone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default font-mono"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="lim-notes" className="block font-bold mb-1">
                  Observação pública da política operacional
                </label>
                <input
                  id="lim-notes"
                  type="text"
                  maxLength={500}
                  value={policyNotes}
                  onChange={(e) => setPolicyNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar limites operacionais</span>
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
};
