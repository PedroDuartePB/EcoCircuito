import React, { useState } from "react";
import { AlertCircle, Key, Mail, ShieldCheck, User, X } from "lucide-react";
import { ApiError } from "../../../api/client";
import { AccessibleModal } from "../../../shared/accessibility/AccessibleModal";
import { type AuthenticatedUser } from "../../../shared/types/domain";
import { loginUser, registerCitizen } from "../services/authService";

export type AuthAudience = "citizen" | "manager";
type CitizenAction = "login" | "register";

interface AuthModalProps {
  isOpen: boolean;
  audience: AuthAudience;
  onAudienceChange: (audience: AuthAudience) => void;
  onClose: () => void;
  onAuthSuccess: (user: AuthenticatedUser) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  audience,
  onAudienceChange,
  onClose,
  onAuthSuccess,
}) => {
  const [citizenAction, setCitizenAction] = useState<CitizenAction>("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consentPrivacy, setConsentPrivacy] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen) {
      setErrorMessage(null);
      setPassword("");
      setConsentPrivacy(false);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const handleAudienceSwitch = (next: AuthAudience) => {
    setErrorMessage(null);
    setPassword("");
    setConsentPrivacy(false);
    onAudienceChange(next);
  };

  const handleCitizenActionSwitch = (next: CitizenAction) => {
    setErrorMessage(null);
    setConsentPrivacy(false);
    setCitizenAction(next);
  };

  const isCitizenRegister = audience === "citizen" && citizenAction === "register";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (isCitizenRegister && !consentPrivacy) {
      setErrorMessage(
        "Aceite explicitamente o aviso de privacidade para criar sua conta opcional."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const authenticated = isCitizenRegister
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

      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-surface-subtle border border-edge-subtle mb-5 mr-8">
        <button
          type="button"
          onClick={() => handleAudienceSwitch("citizen")}
          aria-pressed={audience === "citizen"}
          className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
            audience === "citizen"
              ? "bg-action-primary text-action-primaryFg shadow-sm"
              : "text-ink-base hover:bg-surface-muted"
          }`}
        >
          Cidadão (opcional)
        </button>
        <button
          type="button"
          onClick={() => handleAudienceSwitch("manager")}
          aria-pressed={audience === "manager"}
          className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
            audience === "manager"
              ? "bg-action-primary text-action-primaryFg shadow-sm"
              : "text-ink-base hover:bg-surface-muted"
          }`}
        >
          Área do responsável
        </button>
      </div>

      <div className="mb-5">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="w-2 h-2 rounded-full bg-action-primary" />
          <span className="text-xs font-bold uppercase tracking-wider text-ink-accent">
            {audience === "manager" ? "Acesso Institucional Restrito" : "Conta Opcional de Cidadão"}
          </span>
        </div>

        <h2 id="auth-modal-title" className="text-2xl font-extrabold text-ink-heading">
          {audience === "manager"
            ? "Área do Responsável"
            : isCitizenRegister
              ? "Criar Conta Opcional"
              : "Entrar como Cidadão"}
        </h2>

        <p className="text-xs text-ink-muted mt-1 leading-relaxed">
          {audience === "manager"
            ? "Exclusivo para responsáveis por pontos de coleta e administradores autorizados. Cidadãos não precisam de conta para buscar pontos ou registrar descartes."
            : "Você não precisa de conta para buscar pontos ou registrar descartes anonimamente. Crie uma conta apenas se desejar preparar seu histórico pessoal."}
        </p>
      </div>

      {audience === "citizen" && (
        <div className="flex gap-4 border-b border-edge-subtle mb-4 text-xs font-bold">
          <button
            type="button"
            onClick={() => handleCitizenActionSwitch("login")}
            aria-pressed={citizenAction === "login"}
            className={`pb-2 border-b-2 transition-colors ${
              citizenAction === "login"
                ? "border-edge-brand text-ink-heading"
                : "border-transparent text-ink-muted hover:text-ink-base"
            }`}
          >
            Já tenho conta
          </button>
          <button
            type="button"
            onClick={() => handleCitizenActionSwitch("register")}
            aria-pressed={citizenAction === "register"}
            className={`pb-2 border-b-2 transition-colors ${
              citizenAction === "register"
                ? "border-edge-brand text-ink-heading"
                : "border-transparent text-ink-muted hover:text-ink-base"
            }`}
          >
            Criar conta opcional
          </button>
        </div>
      )}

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
        {isCitizenRegister && (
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
            {audience === "manager" ? "E-mail institucional" : "E-mail"}
          </label>
          <div className="relative">
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={
                audience === "manager" ? "responsavel@cooperativa.org" : "voce@exemplo.com"
              }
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
              autoComplete={isCitizenRegister ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••"
              className="w-full px-4 py-3 bg-surface-subtle border border-edge-subtle rounded-xl text-sm font-semibold text-ink-base placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-edge-brand"
            />
            <Key className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          {isCitizenRegister && (
            <p className="mt-1 text-[11px] text-ink-muted">
              Mínimo de 10 caracteres, combinando maiúsculas, minúsculas, números ou símbolos.
            </p>
          )}
        </div>

        {isCitizenRegister && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-surface-subtle border border-edge-subtle text-xs text-ink-base cursor-pointer">
            <input
              id="auth-consent-privacy"
              type="checkbox"
              checked={consentPrivacy}
              onChange={(e) => setConsentPrivacy(e.target.checked)}
              className="mt-0.5 rounded border-edge-strong"
            />
            <span className="leading-relaxed">
              Li e concordo com o tratamento mínimo do meu e-mail apenas para autenticação da minha
              conta opcional de cidadão (sem exigência de CPF, telefone ou endereço).
            </span>
          </label>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-3.5 px-4 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm rounded-xl shadow-md transition-colors disabled:opacity-60"
        >
          {isSubmitting
            ? "Autenticando..."
            : isCitizenRegister
              ? "Criar conta opcional"
              : "Entrar"}
        </button>
      </form>

      {audience === "manager" && (
        <div className="mt-5 p-3 rounded-xl bg-surface-subtle border border-edge-subtle text-[11px] text-ink-muted leading-relaxed">
          <strong>Cadastro de novos pontos e gestores:</strong> contas de responsáveis são
          provisionadas exclusivamente por mecanismo administrativo autorizado. Não há autocadastro
          público de gestores.
        </div>
      )}

      <div className="mt-4 pt-4 border-t border-edge-subtle flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
        <ShieldCheck className="w-3.5 h-3.5 text-ink-accent shrink-0" />
        <span>Sessão real em cookie HttpOnly com proteção CSRF e RBAC no servidor.</span>
      </div>
    </AccessibleModal>
  );
};
