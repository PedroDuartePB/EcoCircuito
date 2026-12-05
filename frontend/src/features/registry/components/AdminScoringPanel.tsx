import React, { useCallback, useEffect, useState } from "react";
import { Award, Save } from "lucide-react";
import {
  fetchScoringPolicy,
  updateAdminScoringConfig,
  upsertAdminScoringRule,
} from "../services/registryService";
import { type ScoringProgramPolicy } from "../../../shared/types/domain";

interface AdminScoringPanelProps {
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
  initialExpanded?: boolean;
}

export const AdminScoringPanel: React.FC<AdminScoringPanelProps> = ({
  onFeedback,
  onError,
  initialExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(initialExpanded);
  const [policy, setPolicy] = useState<ScoringProgramPolicy | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [programName, setProgramName] = useState("");
  const [isActive, setIsActive] = useState(false);
  const [policyNotes, setPolicyNotes] = useState("");
  const [ruleDrafts, setRuleDrafts] = useState<
    Record<string, { pointsPerUnit: string; isEnabled: boolean; description: string }>
  >({});

  const loadPolicy = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchScoringPolicy();
      setPolicy(data);
      setProgramName(data.programName);
      setIsActive(data.isActive);
      setPolicyNotes(data.policyNotes);
      const nextDrafts: Record<
        string,
        { pointsPerUnit: string; isEnabled: boolean; description: string }
      > = {};
      for (const rule of data.rules) {
        nextDrafts[rule.materialId] = {
          pointsPerUnit: String(rule.pointsPerUnit),
          isEnabled: rule.isEnabled,
          description: rule.ruleDescription || "",
        };
      }
      setRuleDrafts(nextDrafts);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao carregar política de pontuação.");
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    if (expanded) {
      void loadPolicy();
    }
  }, [expanded, loadPolicy]);

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await updateAdminScoringConfig({
        programName,
        isActive,
        policyNotes,
      });
      setPolicy(updated);
      onFeedback(
        `Programa de pontuação atualizado (${updated.isActive ? "ATIVO" : "INATIVO"}).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao atualizar programa de pontuação.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRule = async (materialId: string, materialName: string) => {
    const draft = ruleDrafts[materialId];
    if (!draft) {
      return;
    }
    const pts = Number(draft.pointsPerUnit);
    if (!Number.isFinite(pts) || pts < 0) {
      onError("Informe um valor de pontos por unidade maior ou igual a zero.");
      return;
    }

    setBusy(true);
    try {
      await upsertAdminScoringRule(materialId, {
        pointsPerUnit: pts,
        isEnabled: draft.isEnabled,
        ruleDescription: draft.description,
      });
      onFeedback(`Regra de pontuação de "${materialName}" salva (${pts} pts/unidade).`);
      await loadPolicy();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao salvar regra de pontuação.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="p-6 rounded-3xl bg-surface-card border border-edge-subtle space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
            <Award className="w-4 h-4 text-ink-accent" />
            <span>Política Administrativa de Pontuação (ADR-014)</span>
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            O programa permanece inativo até publicação explícita pela administração. Nenhuma tabela
            numérica arbitrária é inventada sem configuração oficial.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-default text-xs font-bold text-ink-heading transition-colors"
        >
          {expanded ? "Ocultar pontuação" : "Configurar pontuação"}
        </button>
      </div>

      {expanded && (
        <div className="space-y-5 text-xs pt-2 border-t border-edge-subtle">
          {loading || !policy ? (
            <p className="text-ink-muted">Carregando regras de pontuação...</p>
          ) : (
            <>
              <form onSubmit={(e) => void handleSaveProgram(e)} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="scoring-program-name" className="block font-bold mb-1">
                      Nome do programa
                    </label>
                    <input
                      id="scoring-program-name"
                      type="text"
                      value={programName}
                      onChange={(e) => setProgramName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
                    />
                  </div>
                  <label className="flex items-center gap-2 p-3 rounded-xl bg-surface-subtle border border-edge-default cursor-pointer self-end">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                    />
                    <span className="font-bold">
                      Ativar crédito automático após confirmação pelo gestor
                    </span>
                  </label>
                </div>

                <div>
                  <label htmlFor="scoring-policy-notes" className="block font-bold mb-1">
                    Notas públicas da política
                  </label>
                  <input
                    id="scoring-policy-notes"
                    type="text"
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
                  <span>Salvar configuração do programa</span>
                </button>
              </form>

              <div className="space-y-2.5 pt-3 border-t border-edge-subtle">
                <h4 className="font-extrabold text-ink-heading">Regras por material</h4>
                {policy.rules.map((rule) => {
                  const draft = ruleDrafts[rule.materialId] || {
                    pointsPerUnit: String(rule.pointsPerUnit),
                    isEnabled: rule.isEnabled,
                    description: rule.ruleDescription || "",
                  };
                  return (
                    <div
                      key={rule.materialId}
                      className="p-3 rounded-2xl bg-surface-subtle border border-edge-subtle grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                    >
                      <div className="md:col-span-3 font-bold text-ink-heading">
                        {rule.materialName} ({rule.unit})
                      </div>
                      <div className="md:col-span-2">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          aria-label={`Pontos por unidade para ${rule.materialName}`}
                          value={draft.pointsPerUnit}
                          onChange={(e) =>
                            setRuleDrafts((prev) => ({
                              ...prev,
                              [rule.materialId]: { ...draft, pointsPerUnit: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-surface-card border border-edge-default"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <input
                          type="text"
                          placeholder="Descrição da regra"
                          value={draft.description}
                          onChange={(e) =>
                            setRuleDrafts((prev) => ({
                              ...prev,
                              [rule.materialId]: { ...draft, description: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-surface-card border border-edge-default"
                        />
                      </div>
                      <label className="md:col-span-2 flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.isEnabled}
                          onChange={(e) =>
                            setRuleDrafts((prev) => ({
                              ...prev,
                              [rule.materialId]: { ...draft, isEnabled: e.target.checked },
                            }))
                          }
                        />
                        <span>Habilitada</span>
                      </label>
                      <div className="md:col-span-2 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveRule(rule.materialId, rule.materialName)}
                          className="px-3 py-1.5 rounded-xl bg-surface-card hover:bg-surface-muted border border-edge-default font-bold"
                        >
                          Salvar regra
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
