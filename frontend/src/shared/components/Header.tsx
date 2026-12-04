import React, { useEffect, useState } from "react";
import { History, LayoutDashboard, LogOut, Menu, Shield, UserCircle2, X } from "lucide-react";
import { Link } from "react-router-dom";
import { ContrastToggle } from "../accessibility/ContrastToggle";
import { type AuthenticatedUser } from "../types/domain";
import { Logo } from "./Logo";

interface HeaderProps {
  currentUser: AuthenticatedUser | null;
  onOpenAuth: () => void;
  onOpenAccount: () => void;
  onLogout: () => Promise<void>;
}

export const Header: React.FC<HeaderProps> = ({
  currentUser,
  onOpenAuth,
  onOpenAccount,
  onLogout,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-all duration-200 ${
        isScrolled
          ? "bg-surface-card/95 backdrop-blur-md shadow-sm py-3.5 border-b border-edge-subtle"
          : "bg-surface-card py-4 border-b border-edge-subtle/50"
      }`}
    >
      <a
        href="#conteudo-principal"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-action-primary focus:text-action-primaryFg focus:rounded-md focus:font-bold"
      >
        Ir para o conteúdo principal
      </a>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex-shrink-0">
            <Logo />
          </div>

          <nav
            className="hidden lg:flex items-center gap-7 text-sm font-medium text-ink-base"
            aria-label="Navegação Principal"
          >
            <a href="#inicio" className="hover:text-ink-accent transition-colors py-1 rounded px-1">
              Início
            </a>
            <a
              href="#pontos-de-coleta"
              className="hover:text-ink-accent transition-colors py-1 rounded px-1"
            >
              Pontos de coleta
            </a>
            <a
              href="#como-funciona"
              className="hover:text-ink-accent transition-colors py-1 rounded px-1"
            >
              Ajuda
            </a>
            <a
              href="#meu-impacto"
              className="hover:text-ink-accent transition-colors py-1 rounded px-1"
            >
              Meu impacto
            </a>
            <a
              href="#para-responsaveis"
              className="hover:text-ink-accent transition-colors py-1 rounded px-1"
            >
              Para responsáveis
            </a>
          </nav>

          <div className="hidden lg:flex items-center gap-2.5">
            <ContrastToggle />

            {currentUser ? (
              <>
                {currentUser.role === "CITIZEN" && (
                  <Link
                    to="/historico"
                    className="px-3.5 py-2 text-xs font-bold text-ink-heading bg-surface-subtle hover:bg-surface-muted border border-edge-strong rounded-xl transition-all inline-flex items-center gap-1.5"
                  >
                    <History className="w-3.5 h-3.5 text-ink-accent shrink-0" />
                    <span>Meu histórico</span>
                  </Link>
                )}
                {currentUser.role === "POINT_MANAGER" && (
                  <Link
                    to="/gestor"
                    className="px-3.5 py-2 text-xs font-bold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl shadow-sm transition-all inline-flex items-center gap-1.5"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                    <span>Ver local de gestão</span>
                  </Link>
                )}
                {currentUser.role === "ADMIN" && (
                  <Link
                    to="/admin"
                    className="px-3.5 py-2 text-xs font-bold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl shadow-sm transition-all inline-flex items-center gap-1.5"
                  >
                    <Shield className="w-3.5 h-3.5 shrink-0" />
                    <span>Painel administrativo</span>
                  </Link>
                )}
                <button
                  onClick={onOpenAccount}
                  type="button"
                  title="Minha conta"
                  className="px-3.5 py-2 text-xs font-bold text-ink-base bg-surface-subtle hover:bg-surface-muted border border-edge-strong rounded-xl transition-all inline-flex items-center gap-2"
                >
                  <UserCircle2 className="w-4 h-4 text-ink-accent shrink-0" />
                  <span>{currentUser.display_name || currentUser.email}</span>
                </button>
                <button
                  onClick={() => void onLogout()}
                  type="button"
                  aria-label="Sair da conta"
                  className="px-3.5 py-2 text-xs font-semibold text-ink-base bg-surface-subtle hover:bg-surface-muted border border-edge-subtle rounded-xl transition-all inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sair</span>
                </button>
              </>
            ) : (
              <button
                onClick={onOpenAuth}
                type="button"
                className="px-4 py-2.5 text-sm font-semibold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl shadow-sm transition-all"
              >
                Entrar / Criar conta
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <ContrastToggle compact />

            <button
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              type="button"
              className="p-2 rounded-xl text-ink-base hover:bg-surface-muted border border-edge-subtle transition-colors"
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? "Fechar menu de navegação" : "Abrir menu de navegação"}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden mt-4 pt-4 pb-6 border-t border-edge-subtle animate-fadeIn">
            <nav className="flex flex-col gap-3 font-medium text-ink-base" aria-label="Menu móvel">
              <a
                href="#inicio"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg hover:bg-surface-muted transition-colors"
              >
                Início
              </a>
              <a
                href="#pontos-de-coleta"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg hover:bg-surface-muted transition-colors"
              >
                Pontos de coleta
              </a>
              <a
                href="#como-funciona"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg hover:bg-surface-muted transition-colors"
              >
                Ajuda
              </a>
              <a
                href="#meu-impacto"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg hover:bg-surface-muted transition-colors"
              >
                Meu impacto
              </a>
              <a
                href="#para-responsaveis"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg hover:bg-surface-muted transition-colors"
              >
                Para responsáveis
              </a>

              <div className="pt-3 border-t border-edge-subtle flex flex-col gap-2.5">
                {currentUser ? (
                  <>
                    {currentUser.role === "CITIZEN" && (
                      <Link
                        to="/historico"
                        onClick={() => setMobileMenuOpen(false)}
                        className="w-full py-2.5 text-center font-semibold text-ink-heading bg-surface-subtle hover:bg-surface-muted border border-edge-strong rounded-xl transition-colors inline-flex items-center justify-center gap-2"
                      >
                        <History className="w-4 h-4 text-ink-accent shrink-0" />
                        <span>Meu histórico</span>
                      </Link>
                    )}
                    {currentUser.role === "POINT_MANAGER" && (
                      <Link
                        to="/gestor"
                        onClick={() => setMobileMenuOpen(false)}
                        className="w-full py-2.5 text-center font-semibold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl transition-colors shadow-sm inline-flex items-center justify-center gap-2"
                      >
                        <LayoutDashboard className="w-4 h-4 shrink-0" />
                        <span>Ver local de gestão</span>
                      </Link>
                    )}
                    {currentUser.role === "ADMIN" && (
                      <Link
                        to="/admin"
                        onClick={() => setMobileMenuOpen(false)}
                        className="w-full py-2.5 text-center font-semibold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl transition-colors shadow-sm inline-flex items-center justify-center gap-2"
                      >
                        <Shield className="w-4 h-4 shrink-0" />
                        <span>Painel administrativo</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenAccount();
                      }}
                      className="w-full py-2.5 text-center font-semibold text-ink-base bg-surface-subtle hover:bg-surface-muted border border-edge-strong rounded-xl transition-colors"
                    >
                      Minha conta ({currentUser.display_name || currentUser.email})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void onLogout();
                      }}
                      className="w-full py-2.5 text-center font-semibold text-ink-base bg-surface-subtle hover:bg-surface-muted border border-edge-subtle rounded-xl transition-colors"
                    >
                      Sair da conta
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenAuth();
                    }}
                    className="w-full py-2.5 text-center font-semibold text-action-primaryFg bg-action-primary hover:bg-action-primaryHover rounded-xl transition-colors shadow-sm"
                  >
                    Entrar / Criar conta
                  </button>
                )}
              </div>
            </nav>
          </div>
        )}
      </div>
    </header>
  );
};
