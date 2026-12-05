import React, { useState } from "react";
import { AlertCircle, Key, Mail, ShieldCheck, User, X } from "lucide-react";
import { ApiError } from "../../../api/client";
import { AccessibleModal } from "../../../shared/accessibility/AccessibleModal";
import { type AuthenticatedUser } from "../../../shared/types/domain";
import { loginUser, registerCitizen } from "../services/authService";

type AuthMode = "login" | "register";

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: AuthMode;
  onClose: () => void;
  onAuthSuccess: (user: AuthenticatedUser) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode = "login",
  onClose,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consentPrivacy, setConsentPrivacy] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
    } else {
      setErrorMessage(null);
      setPassword("");
      setConsentPrivacy(false);
      setIsSubmitting(false);
    }
  }, [isOpen, initialMode]);

  const handleModeSwitch = (next: AuthMode) => {
    setErrorMessage(null);
    setPassword("");
    setConsentPrivacy(false);
    setMode(next);
  };

  const isRegister = mode === "register";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (isRegister && !consentPrivacy) {
      setErrorMessage(
        "Aceite explicitamente o aviso de privacidade para criar sua conta opcional."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const authenticated = isRegister
        ? await registerCitizen({
            email,
            password,
            displayName,
            consentPrivacy,
          })
        : await loginUser({ email, password });

      setPassword("");
      setConsentPrivacy(false);
      onAuthSuccess(authenticated);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Não foi possível concluir a autenticação no momento.");
      }
    } finally {
      setIsSubmitting(false);
    }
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

      <div
        role="tablist"
        aria-label="Modo de acesso"
        className="flex gap-2 p-1 rounded-xl bg-surface-subtle border border-edge-subtle mb-5 mr-8"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          onClick={() => handleModeSwitch("login")}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
            mode === "login"
              ? "bg-action-primary text-action-primaryFg shadow-sm"
              : "text-ink-base hover:bg-surface-muted"
          }`}
        >
          Entrar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "register"}
          onClick={() => handleModeSwitch("register")}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
            mode === "register"
              ? "bg-action-primary text-action-primaryFg shadow-sm"
              : "text-ink-base hover:bg-surface-muted"
          }`}
        >
          Criar conta
        </button>
      </div>

      <div className="mb-5">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="w-2 h-2 rounded-full bg-action-primary" />
          <span className="text-xs font-bold uppercase tracking-wider text-ink-accent">
            {isRegister ? "Cadastro Opcional de Cidadão" : "Acesso Unificado EcoCircuito"}
          </span>
        </div>

        <h2 id="auth-modal-title" className="text-2xl font-extrabold text-ink-heading">
          {isRegister ? "Criar Conta de Cidadão" : "Entrar no EcoCircuito"}
        </h2>

        <p className="text-xs text-ink-muted mt-1 leading-relaxed">
          {isRegister
            ? "O cadastro público cria apenas contas opcionais de cidadão (CITIZEN). Cidadãos não precisam de conta para buscar pontos ou registrar descartes."
            : "Entre com seu e-mail e senha. Cidadãos, responsáveis por pontos e administradores são redirecionados automaticamente após verificação no servidor."}
        </p>
      </div>

      {errorMessage && (
        <div
          className="mb-4 p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {isRegister && (
          <div>
            <label
              htmlFor="auth-display-name"
              className="block text-xs font-bold text-ink-base uppercase tracking-wider mb-1"
            >
              Nome ou apelido (opcional)
            </label>
            <div className="relative">
              <input
                id="auth-display-name"
                type="text"
                maxLength={120}
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Como prefere ser chamado(a)"
                className="w-full px-4 py-3 bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold text-ink-base placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-edge-brand"
              />
              <User className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="auth-email"
            className="block text-xs font-bold text-ink-base uppercase tracking-wider mb-1"
          >
            E-mail
          </label>
          <div className="relative">
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nome@exemplo.com"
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
              minLength={isRegister ? 10 : 1}
              autoComplete={isRegister ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isRegister ? "Mínimo 10 caracteres (Aa1!)" : "••••••••"}
              className="w-full px-4 py-3 bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold text-ink-base placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-edge-brand"
            />
            <Key className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {isRegister && (
          <label className="flex items-start gap-2.5 cursor-pointer p-3 rounded-xl bg-surface-subtle border border-edge-subtle">
            <input
              type="checkbox"
              checked={consentPrivacy}
              onChange={(e) => setConsentPrivacy(e.target.checked)}
              className="mt-0.5 rounded border-edge-strong text-ink-accent focus:ring-edge-brand"
            />
            <span className="text-xs text-ink-muted leading-relaxed">
              Concordo com o tratamento mínimo de dados pessoais (LGPD) exclusivamente para esta
              conta opcional, podendo excluí-la a qualquer momento.
            </span>
          </label>
        )}

        <div className="p-3 rounded-xl bg-surface-subtle border border-edge-subtle flex items-start gap-2 text-[11px] text-ink-muted">
          <ShieldCheck className="w-4 h-4 text-ink-accent shrink-0 mt-0.5" />
          <span>
            {isRegister
              ? "Contas públicas são sempre criadas com perfil de cidadão (CITIZEN). Responsáveis e administradores são provisionados exclusivamente pela equipe."
              : "Sessão protegida por cookies HttpOnly e proteção CSRF no servidor. O painel exibido depende exclusivamente do seu perfil verificado."}
          </span>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-3.5 bg-action-primary hover:bg-action-primaryHover disabled:opacity-60 text-action-primaryFg font-bold rounded-xl shadow-md transition-all"
        >
          {isSubmitting
            ? "Processando..."
            : isRegister
              ? "Criar conta opcional"
              : "Entrar"}
        </button>
      </form>
    </AccessibleModal>
  );
};
