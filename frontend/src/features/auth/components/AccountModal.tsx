import React, { useState } from "react";
import { AlertCircle, LogOut, ShieldCheck, Trash2, UserCheck, X } from "lucide-react";
import { Link, useInRouterContext } from "react-router-dom";
import { ApiError } from "../../../api/client";
import { AccessibleModal } from "../../../shared/accessibility/AccessibleModal";
import { type AuthenticatedUser, type UserRole } from "../../../shared/types/domain";
import { deleteCitizenAccount } from "../services/authService";

interface AccountModalProps {
  isOpen: boolean;
  user: AuthenticatedUser | null;
  onClose: () => void;
  onLogout: () => Promise<void>;
  onAccountDeleted: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  CITIZEN: "Cidadão cadastrado (opcional)",
  POINT_MANAGER: "Responsável por ponto de coleta",
  ADMIN: "Administrador da plataforma",
};

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  user,
  onClose,
  onLogout,
  onAccountDeleted,
}) => {
  const [showDeleteForm, setShowDeleteForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [confirmDeletion, setConfirmDeletion] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inRouter = useInRouterContext();

  React.useEffect(() => {
    if (!isOpen) {
      setShowDeleteForm(false);
      setCurrentPassword("");
      setConfirmDeletion(false);
      setErrorMsg(null);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!user) {
    return null;
  }

  const handleLogoutClick = async () => {
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onLogout();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Não foi possível encerrar a sessão no momento.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!confirmDeletion) {
      setErrorMsg("Marque a confirmação explícita antes de excluir sua conta.");
      return;
    }

    setIsSubmitting(true);
    try {
      await deleteCitizenAccount({
        currentPassword,
        confirmDeletion: true,
      });
      onAccountDeleted();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Não foi possível concluir a exclusão da conta.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="account-modal-title"
      maxWidthClass="max-w-lg"
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-5 right-5 p-2 rounded-full text-ink-muted hover:text-ink-base hover:bg-surface-muted transition-colors"
        aria-label="Fechar janela da conta"
      >
        <X className="w-5 h-5" />
      </button>

      <div className="mb-5">
        <div className="flex items-center gap-2 mb-2">
          <UserCheck className="w-4 h-4 text-ink-accent shrink-0" />
          <span className="text-xs font-bold uppercase tracking-wider text-ink-accent">
            Sessão Autenticada
          </span>
        </div>
        <h2 id="account-modal-title" className="text-2xl font-extrabold text-ink-heading">
          {user.display_name || user.email}
        </h2>
        <p className="text-xs text-ink-muted mt-1">{ROLE_LABELS[user.role]}</p>
      </div>

      {errorMsg && (
        <div
          className="mb-4 p-3 rounded-xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-2 text-xs text-ink-base mb-5">
        <div>
          <span className="font-bold text-ink-muted">E-mail: </span>
          <span>{user.email}</span>
        </div>
        <div>
          <span className="font-bold text-ink-muted">Papel: </span>
          <span>{user.role}</span>
        </div>
        <div>
          <span className="font-bold text-ink-muted">Verificação de e-mail: </span>
          <span>
            {user.email_verified ? "Verificado" : "Não verificada (fluxo futuro pós-MVP)"}
          </span>
        </div>
      </div>

      <div className="p-3.5 rounded-xl bg-surface-subtle border border-edge-subtle text-xs text-ink-muted leading-relaxed mb-5">
        {user.role === "CITIZEN" ? (
          <span>
            Sua sessão utiliza cookies seguros <code>HttpOnly</code>. Acompanhe os registros
            vinculados opcionalmente à sua conta em{" "}
            {inRouter ? (
              <Link
                to="/historico"
                onClick={onClose}
                className="font-bold underline text-ink-accent"
              >
                Meu Histórico de Descartes
              </Link>
            ) : (
              <a
                href="/historico"
                onClick={onClose}
                className="font-bold underline text-ink-accent"
              >
                Meu Histórico de Descartes
              </a>
            )}
            ; o envio anônimo continua disponível normalmente.
          </span>
        ) : (
          <span>
            Sessão institucional verificada no servidor. Acesse{" "}
            <Link
              to={user.role === "ADMIN" ? "/admin" : "/gestor"}
              onClick={onClose}
              className="font-bold underline text-ink-accent"
            >
              {user.role === "ADMIN" ? "o painel administrativo" : "a área privada de gestão"}
            </Link>{" "}
            para utilizar os controles reais de gestão de pontos e capacidade.
          </span>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <button
          type="button"
          onClick={() => void handleLogoutClick()}
          disabled={isSubmitting}
          className="flex-1 py-3 px-4 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <LogOut className="w-4 h-4" />
          <span>{isSubmitting ? "Saindo..." : "Sair da conta"}</span>
        </button>
      </div>

      {user.role === "CITIZEN" && (
        <div className="pt-4 border-t border-edge-subtle">
          {!showDeleteForm ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setShowDeleteForm(true);
              }}
              className="text-xs font-bold text-status-errFg hover:underline inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Encerrar conta definitivamente (LGPD)</span>
            </button>
          ) : (
            <form
              onSubmit={(e) => void handleDeleteSubmit(e)}
              className="space-y-3 p-4 rounded-2xl bg-status-errBg border border-status-errBorder"
            >
              <p className="text-xs font-bold text-status-errFg">
                Exclusão definitiva de conta (LGPD)
              </p>
              <p className="text-[11px] text-status-errFg leading-relaxed">
                Esta ação revoga todas as suas sessões e apaga permanentemente seus dados pessoais da
                plataforma.
              </p>

              <div>
                <label
                  htmlFor="delete-account-password"
                  className="block text-[11px] font-bold text-status-errFg uppercase tracking-wider mb-1"
                >
                  Confirme sua senha atual
                </label>
                <input
                  id="delete-account-password"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-card border border-edge-strong rounded-xl text-sm text-ink-base focus:outline-none focus:ring-2 focus:ring-edge-brand"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-status-errFg cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmDeletion}
                  onChange={(e) => setConfirmDeletion(e.target.checked)}
                  className="mt-0.5 rounded border-edge-strong"
                />
                <span>Confirmo que desejo excluir definitivamente minha conta de cidadão.</span>
              </label>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-action-primary text-action-primaryFg font-bold text-xs disabled:opacity-60"
                >
                  {isSubmitting ? "Excluindo..." : "Confirmar exclusão"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteForm(false)}
                  className="px-3 py-2 rounded-xl bg-surface-card text-ink-base border border-edge-subtle text-xs font-semibold"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-edge-subtle flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
        <ShieldCheck className="w-3.5 h-3.5 text-ink-accent shrink-0" />
        <span>Sessão verificada via servidor com proteção CSRF e RBAC.</span>
      </div>
    </AccessibleModal>
  );
};
