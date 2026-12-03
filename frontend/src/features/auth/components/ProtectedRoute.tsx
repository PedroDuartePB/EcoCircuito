import React from "react";
import { AlertCircle, ArrowLeft, Lock, RefreshCw, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { ContrastToggle } from "../../../shared/accessibility/ContrastToggle";
import { Logo } from "../../../shared/components/Logo";
import { type AuthenticatedUser, type UserRole } from "../../../shared/types/domain";

export type SessionStatus = "loading" | "authenticated" | "unauthenticated" | "error";

interface ProtectedRouteProps {
  allowedRoles: UserRole[];
  sessionStatus: SessionStatus;
  currentUser: AuthenticatedUser | null;
  sessionError: string | null;
  onRetrySession: () => void;
  onOpenAuth: () => void;
  children: React.ReactNode;
}

const AuthGateShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen flex flex-col bg-surface-page text-ink-base">
    <header className="w-full bg-surface-card border-b border-edge-subtle py-4">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
        <Logo />
        <ContrastToggle compact />
      </div>
    </header>
    <main id="conteudo-principal" className="flex-grow flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg bg-surface-card rounded-3xl border border-edge-subtle shadow-xl p-6 sm:p-8">
        {children}
      </div>
    </main>
  </div>
);

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  allowedRoles,
  sessionStatus,
  currentUser,
  sessionError,
  onRetrySession,
  onOpenAuth,
  children,
}) => {
  if (sessionStatus === "loading") {
    return (
      <AuthGateShell>
        <p className="text-sm font-semibold text-ink-muted" role="status" aria-live="polite">
          Verificando sessão autenticada...
        </p>
      </AuthGateShell>
    );
  }

  if (sessionStatus === "error") {
    return (
      <AuthGateShell>
        <div className="flex items-start gap-3 mb-4 text-status-errFg">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-lg font-extrabold text-ink-heading">
              Não foi possível validar sua sessão
            </h1>
            <p className="text-xs text-ink-muted mt-1">
              {sessionError || "Erro de comunicação com o servidor do EcoCircuito."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onRetrySession}
            className="px-4 py-2.5 rounded-xl bg-action-primary text-action-primaryFg text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Tentar novamente</span>
          </button>
          <Link
            to="/"
            className="px-4 py-2.5 rounded-xl bg-surface-subtle border border-edge-strong text-ink-base text-xs font-bold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar à página inicial</span>
          </Link>
        </div>
      </AuthGateShell>
    );
  }

  if (!currentUser || sessionStatus === "unauthenticated") {
    return (
      <AuthGateShell>
        <div className="flex items-start gap-3 mb-4">
          <Lock className="w-5 h-5 text-ink-accent shrink-0 mt-0.5" />
          <div>
            <h1 className="text-xl font-extrabold text-ink-heading">
              Autenticação necessária
            </h1>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Esta área privada é exclusiva para contas institucionais autorizadas. Faça login para
              continuar ou retorne à página pública.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-5 py-2.5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg text-sm font-bold shadow-sm"
          >
            Entrar / Criar conta
          </button>
          <Link
            to="/"
            className="px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-strong text-ink-base text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar à página inicial</span>
          </Link>
        </div>
      </AuthGateShell>
    );
  }

  if (!allowedRoles.includes(currentUser.role)) {
    return (
      <AuthGateShell>
        <div className="flex items-start gap-3 mb-4">
          <ShieldAlert className="w-5 h-5 text-status-errFg shrink-0 mt-0.5" />
          <div>
            <h1 className="text-xl font-extrabold text-ink-heading">Acesso não autorizado</h1>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Seu perfil ({currentUser.role}) não possui permissão para acessar esta página privada.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/"
            className="px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-strong text-ink-base text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar à página inicial</span>
          </Link>
          {currentUser.role === "ADMIN" && (
            <Link
              to="/admin"
              className="px-4 py-2.5 rounded-xl bg-action-primary text-action-primaryFg text-sm font-bold"
            >
              Ir para Painel Administrativo
            </Link>
          )}
          {currentUser.role === "POINT_MANAGER" && (
            <Link
              to="/gestor"
              className="px-4 py-2.5 rounded-xl bg-action-primary text-action-primaryFg text-sm font-bold"
            >
              Ver local de gestão
            </Link>
          )}
        </div>
      </AuthGateShell>
    );
  }

  return <>{children}</>;
};
