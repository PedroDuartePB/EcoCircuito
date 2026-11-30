import React, { useState } from "react";
import { AlertCircle, Check, HeartHandshake, Lock, ShieldCheck } from "lucide-react";
import { ApiError } from "../../../api/client";
import { isDemoModeEnabled } from "../../../shared/config/dataMode";
import {
  type DisposalReceiptResponse,
  type PublicCollectionPoint,
} from "../../../shared/types/domain";
import { DEMO_MATERIAL_CATEGORIES } from "../../education/data/demoContent";
import { submitAnonymousDisposal } from "../services/registryService";

interface DisposalSectionProps {
  points: PublicCollectionPoint[];
  preSelectedPoint?: PublicCollectionPoint | null;
}

export const DisposalSection: React.FC<DisposalSectionProps> = ({
  points,
  preSelectedPoint,
}) => {
  const [materialId, setMaterialId] = useState(DEMO_MATERIAL_CATEGORIES[0]?.id || "");
  const [quantity, setQuantity] = useState("1");
  const [pointId, setPointId] = useState(preSelectedPoint?.id || points[0]?.id || "");
  const [consideredReuse, setConsideredReuse] = useState(false);
  const [acknowledgedDataSafety, setAcknowledgedDataSafety] = useState(false);
  const [realDeliveryConfirmed, setRealDeliveryConfirmed] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DisposalReceiptResponse | null>(null);

  React.useEffect(() => {
    if (preSelectedPoint) {
      setPointId(preSelectedPoint.id);
    } else if (!pointId && points.length > 0) {
      setPointId(points[0].id);
    }
  }, [preSelectedPoint, points, pointId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setReceipt(null);

    if (!pointId) {
      setErrorMsg("Selecione o ponto de coleta onde o descarte foi realizado.");
      return;
    }

    if (!acknowledgedDataSafety || !realDeliveryConfirmed) {
      setErrorMsg(
        "Confirme explicitamente as declarações de segurança de dados e entrega antes de enviar."
      );
      return;
    }

    const parsedQty = Number.parseInt(quantity, 10);
    if (Number.isNaN(parsedQty) || parsedQty < 1 || parsedQty > 100) {
      setErrorMsg("Informe uma quantidade válida entre 1 e 100 unidades.");
      return;
    }

    try {
      setIsSubmitting(true);
      const response = await submitAnonymousDisposal({
        pointId,
        materialId,
        quantity: parsedQty,
        unit: "unidades",
        consideredReuse,
        acknowledgedDataSafetyGuidance: acknowledgedDataSafety,
      });
      setReceipt(response);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Serviço de registro indisponível no momento.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="meu-impacto" className="py-14 sm:py-20 bg-surface-subtle border-t border-edge-subtle">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start mb-16">
          <div className="lg:col-span-6">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-accent block mb-2">
              Seu Registro
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink-heading tracking-tight mb-4">
              Seu descarte conta.
              <br />E faz a diferença.
            </h2>
            <p className="text-sm sm:text-base text-ink-muted leading-relaxed mb-6 font-normal">
              O registro de descarte não exige cadastro pessoal e recebe protocolo gerado
              exclusivamente pelo servidor com status inicial não verificado (
              <code>REPORTED_UNVERIFIED</code>), sem alterar automaticamente a lotação oficial do
              ponto.
            </p>

            <div className="space-y-3.5 mb-8">
              <div className="flex items-start gap-3">
                <div className="w-5 h-5 rounded-full bg-status-okBg text-status-okFg border border-status-okBorder flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </div>
                <span className="text-xs sm:text-sm text-ink-base font-medium">
                  <strong>Sem identificação pessoal:</strong> não vincula <code>user_id</code>,
                  nome, CPF, telefone ou sessão.
                </span>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-5 h-5 rounded-full bg-status-okBg text-status-okFg border border-status-okBorder flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </div>
                <span className="text-xs sm:text-sm text-ink-base font-medium">
                  <strong>Transparência ambiental:</strong> protocolo reportado não afirma entrega
                  física ou reciclagem concluída sem comprovação.
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-status-warnBg border border-status-warnBorder text-status-warnFg flex items-start gap-3">
              <HeartHandshake className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <strong>Incentivo à Reutilização (ODS 12):</strong> O equipamento ainda funciona ou
                pode ser consertado? Avalie doação ou reparo antes do descarte definitivo.
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            {receipt ? (
              <div className="bg-surface-card rounded-3xl p-6 sm:p-8 shadow-xl border border-status-okBorder">
                <h3 className="text-xl font-extrabold text-ink-heading mb-2">
                  Protocolo recebido pelo servidor
                </h3>
                <p className="text-xs text-ink-muted mb-4">{receipt.message}</p>
                <div className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle text-xs space-y-2 mb-4">
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Protocolo:</span>
                    <span className="font-mono font-bold text-ink-accent">{receipt.receiptCode}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Status oficial:</span>
                    <span className="font-semibold text-ink-base">{receipt.status}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  className="w-full py-3 px-4 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm rounded-xl"
                >
                  Registrar outro descarte
                </button>
              </div>
            ) : (
              <div className="bg-surface-card rounded-3xl p-6 sm:p-8 shadow-xl shadow-slate-900/5 border border-edge-subtle">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-ink-accent">
                      Formulário Sem Identificação
                    </span>
                    <h3 className="text-lg font-bold text-ink-heading">Registrar descarte</h3>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-ink-muted bg-surface-muted border border-edge-subtle px-2.5 py-1 rounded-full">
                    <Lock className="w-3 h-3 text-ink-accent" />
                    <span>Sem conta</span>
                  </div>
                </div>

                {isDemoModeEnabled() && (
                  <div className="mb-4 p-3 rounded-xl bg-status-warnBg border border-status-warnBorder text-xs text-status-warnFg">
                    Pré-visualização em modo demonstração: envios reais serão habilitados na Fase
                    4. Protocolos não são gerados localmente.
                  </div>
                )}

                {errorMsg && (
                  <div
                    className="mb-4 p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
                    role="alert"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="disp-category"
                      className="block text-xs font-bold text-ink-base uppercase tracking-wider mb-1.5"
                    >
                      Categoria do eletrônico
                    </label>
                    <select
                      id="disp-category"
                      value={materialId}
                      onChange={(e) => setMaterialId(e.target.value)}
                      className="w-full px-4 py-3 bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
                      required
                    >
                      {DEMO_MATERIAL_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="disp-quantity"
                      className="block text-xs font-bold text-ink-base uppercase tracking-wider mb-1.5"
                    >
                      Quantidade aproximada (unidades)
                    </label>
                    <input
                      id="disp-quantity"
                      type="number"
                      min="1"
                      max="100"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-full px-4 py-3 bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="disp-point"
                      className="block text-xs font-bold text-ink-base uppercase tracking-wider mb-1.5"
                    >
                      Ponto de coleta utilizado
                    </label>
                    <select
                      id="disp-point"
                      value={pointId}
                      onChange={(e) => setPointId(e.target.value)}
                      className="w-full px-4 py-3 bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
                      required
                    >
                      {points.length === 0 ? (
                        <option value="">Nenhum ponto carregado</option>
                      ) : (
                        points.map((pt) => (
                          <option key={pt.id} value={pt.id}>
                            {pt.name} — {pt.neighborhood}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="space-y-2 pt-2">
                    <label className="flex items-start gap-2.5 text-xs text-ink-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consideredReuse}
                        onChange={(e) => setConsideredReuse(e.target.checked)}
                        className="w-4 h-4 rounded border-edge-strong mt-0.5"
                      />
                      <span>Já avaliei a possibilidade de conserto, reuso ou doação.</span>
                    </label>

                    <label className="flex items-start gap-2.5 text-xs text-ink-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acknowledgedDataSafety}
                        onChange={(e) => setAcknowledgedDataSafety(e.target.checked)}
                        className="w-4 h-4 rounded border-edge-strong mt-0.5"
                        required
                      />
                      <span>
                        Li as orientações de backup e remoção de dados pessoais dos aparelhos.
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 text-xs text-ink-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={realDeliveryConfirmed}
                        onChange={(e) => setRealDeliveryConfirmed(e.target.checked)}
                        className="w-4 h-4 rounded border-edge-strong mt-0.5"
                        required
                      />
                      <span>Declaro que este registro corresponde a um descarte real.</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-3.5 px-4 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm sm:text-base rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <ShieldCheck className="w-5 h-5" />
                    <span>{isSubmitting ? "Enviando..." : "Registrar descarte"}</span>
                  </button>
                </form>

                <div className="mt-4 text-center">
                  <span className="text-[11px] text-ink-muted">
                    Nenhum cookie de identificação ou dado pessoal é associado ao descarte.
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
