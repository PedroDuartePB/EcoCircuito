import React, { useState } from "react";
import { ArrowLeft, LogOut, Menu, UserCircle2, X } from "lucide-react";
import { Link } from "react-router-dom";
import { ContrastToggle } from "../accessibility/ContrastToggle";
import { type AuthenticatedUser } from "../types/domain";
import { Logo } from "./Logo";

interface WorkspaceLayoutProps {
  areaBadge: string;
  currentUser: AuthenticatedUser;
  onOpenAccount: () => void;
  onLogout: () => Promise<void>;
  children: React.ReactNode;
}

export const WorkspaceLayout: React.FC<WorkspaceLayoutProps> = ({
  areaBadge,
  currentUser,
  onOpenAccount,
  onLogout,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-surface-page text-ink-base">
      <header className="sticky top-0 z-40 w-full bg-surface-card border-b border-edge-subtle shadow-sm">
        <a
          href="#conteudo-principal"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-action-primary focus:text-action-primaryFg focus:rounded-md focus:font-bold"
        >
          Ir para o conteúdo principal
        </a>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Logo />
              <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-surface-brandSoft text-ink-heading border border-edge-brand">
                {areaBadge}
              </span>
            </div>

            <div className="hidden lg:flex items-center gap-2.5">
              <ContrastToggle />

              <Link
                to="/"
                className="px-3.5 py-2 text-xs font-bold text-ink-base bg-surface-subtle hover:bg-surface-muted border border-edge-strong rounded-xl transition-colors inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Voltar ao site público</span>
              </Link>

              <button
                type="button"
                onClick={onOpenAccount}
                className="px-3.5 py-2 text-xs font-bold text-ink-base bg-surface-subtle hover:bg-surface-muted border border-edge-strong rounded-xl transition-colors inline-flex items-center gap-1.5"
              >
                <UserCircle2 className="w-4 h-4 text-ink-accent shrink-0" />
                <span>{currentUser.display_name || currentUser.email}</span>
              </button>

              <button
                type="button"
                onClick={() => void onLogout()}
                aria-label="Sair da conta"
                className="px-3.5 py-2 text-xs font-bold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl shadow-sm transition-colors inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            </div>

            <div className="flex items-center gap-2 lg:hidden">
              <ContrastToggle compact />
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="p-2 rounded-xl text-ink-base hover:bg-surface-muted border border-edge-subtle"
                aria-expanded={mobileMenuOpen}
                aria-label={mobileMenuOpen ? "Fechar menu da área privada" : "Abrir menu da área privada"}
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="lg:hidden mt-3 pt-3 border-t border-edge-subtle flex flex-col gap-2">
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-xl bg-surface-subtle border border-edge-strong text-xs font-bold text-ink-base inline-flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Voltar ao site público</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAccount();
                }}
                className="px-3 py-2.5 rounded-xl bg-surface-subtle border border-edge-strong text-xs font-bold text-ink-base text-left"
              >
                Minha conta ({currentUser.display_name || currentUser.email})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void onLogout();
                }}
                className="px-3 py-2.5 rounded-xl bg-action-primary text-action-primaryFg text-xs font-bold text-center"
              >
                Sair da conta
              </button>
            </div>
          )}
        </div>
      </header>

      <main id="conteudo-principal" className="flex-grow bg-surface-subtle" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
};
