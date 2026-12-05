import React from "react";
import { MapPin, ShieldCheck, X } from "lucide-react";
import { AccessibleModal } from "../../../shared/accessibility/AccessibleModal";

interface LocationPermissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const LocationPermissionModal: React.FC<LocationPermissionModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="loc-perm-title"
      maxWidthClass="max-w-md"
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-5 right-5 p-1.5 rounded-full text-ink-muted hover:text-ink-base hover:bg-surface-muted transition-colors"
        aria-label="Fechar diálogo de permissão"
      >
        <X className="w-5 h-5" />
      </button>

      <div className="flex items-center gap-3.5 mb-4">
        <div className="w-12 h-12 rounded-2xl bg-surface-brandSoft flex items-center justify-center text-ink-accent border border-edge-brand">
          <MapPin className="w-6 h-6" />
        </div>
        <div>
          <span className="text-xs font-bold tracking-wider text-ink-accent uppercase">
            Privacidade e LGPD
          </span>
          <h3 id="loc-perm-title" className="text-lg font-bold text-ink-heading">
            Usar sua localização atual?
          </h3>
        </div>
      </div>

      <p className="text-sm text-ink-muted leading-relaxed mb-4">
        O <strong>EcoCircuito</strong> calcula a distância até os pontos de coleta mais próximos para
        facilitar o descarte.
      </p>

      <div className="p-3.5 rounded-2xl bg-surface-subtle border border-edge-subtle text-xs text-ink-muted space-y-2 mb-6">
        <div className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-ink-accent shrink-0 mt-0.5" />
          <span>
            Suas coordenadas geográficas são usadas <strong>exclusivamente</strong> para ordenar os
            pontos nesta consulta.
          </span>
        </div>
        <div className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-ink-accent shrink-0 mt-0.5" />
          <span>
            <strong>Nenhum histórico</strong> de localização é gravado em tabelas, logs ou no seu
            navegador.
          </span>
        </div>
        <div className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-ink-accent shrink-0 mt-0.5" />
          <span>
            A busca manual por cidade ou bairro continua 100% disponível se preferir não
            compartilhar.
          </span>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={onClose}
          type="button"
          className="flex-1 py-3 px-4 text-sm font-semibold text-ink-base bg-surface-muted hover:bg-surface-subtle border border-edge-subtle rounded-xl transition-colors"
        >
          Continuar com busca manual
        </button>
        <button
          onClick={onConfirm}
          type="button"
          className="flex-1 py-3 px-4 text-sm font-semibold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl shadow-md transition-colors"
        >
          Permitir localização
        </button>
      </div>
    </AccessibleModal>
  );
};
