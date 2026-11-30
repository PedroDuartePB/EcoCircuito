import React, { useState } from "react";
import { AlertCircle, Key, Mail, ShieldCheck, X } from "lucide-react";
import { AccessibleModal } from "../../../shared/accessibility/AccessibleModal";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen) {
      setStatusMessage(null);
      setPassword("");
    }
  }, [isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(
      "Autenticação em desenvolvimento (Fase 1). O acesso por cookies HttpOnly, proteção CSRF e RBAC será conectado na próxima etapa."
    );
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="auth-modal-title"
      maxWidthClass="max-w-md"
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-5 right-5 p-2 rounded-full text-ink-muted hover:text-ink-base hover:bg-surface-muted transition-colors"
        aria-label="Fechar diálogo de autenticação"
      >
        <X className="w-5 h-5" />
      </button>

      <div className="mb-6">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-2 h-2 rounded-full bg-action-primary" />
          <span className="text-xs font-bold uppercase tracking-wider text-ink-accent">
            Acesso Institucional Restrito
          </span>
        </div>
        <h2 id="auth-modal-title" className="text-2xl font-extrabold text-ink-heading">
          Área do Responsável
        </h2>
        <p className="text-xs text-ink-muted mt-1">
          Exclusivo para responsáveis por pontos de coleta e administradores autorizados. Cidadãos
          não precisam de conta para buscar pontos ou registrar descartes.
        </p>
      </div>

      {statusMessage && (
        <div
          className="mb-4 p-3 rounded-xl bg-status-warnBg border border-status-warnBorder text-xs text-status-warnFg flex items-start gap-2"
          role="status"
          aria-live="polite"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="auth-email"
            className="block text-xs font-bold text-ink-base uppercase tracking-wider mb-1"
          >
            E-mail institucional
          </label>
          <div className="relative">
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="responsavel@cooperativa.org"
              className="w-full px-4 py-3 bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold text-ink-base placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-edge-brand"
            />
            <Mail className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="block text-xs font-bold text-ink-base uppercase tracking-wider mb-1"
          >
            Senha
          </label>
          <div className="relative">
            <input
              id="auth-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold text-ink-base placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-edge-brand"
            />
            <Key className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-3.5 px-4 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm rounded-xl shadow-md transition-colors"
        >
          Entrar (disponível na Fase 1)
        </button>
      </form>

      <div className="mt-5 p-3 rounded-xl bg-surface-subtle border border-edge-subtle text-[11px] text-ink-muted leading-relaxed">
        <strong>Cadastro de novos pontos e gestores:</strong> para garantir a idoneidade dos locais
        publicados, contas de responsáveis são provisionadas mediante validação administrativa.
      </div>

      <div className="mt-4 pt-4 border-t border-edge-subtle flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
        <ShieldCheck className="w-3.5 h-3.5 text-ink-accent shrink-0" />
        <span>Autenticação por sessão em cookie HttpOnly e CSRF na Fase 1.</span>
      </div>
    </AccessibleModal>
  );
};
