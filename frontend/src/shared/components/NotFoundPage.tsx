import React from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { ContrastToggle } from "../accessibility/ContrastToggle";
import { Logo } from "./Logo";

export const NotFoundPage: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col bg-surface-page text-ink-base">
      <header className="w-full bg-surface-card border-b border-edge-subtle py-4">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <Logo />
          <ContrastToggle compact />
        </div>
      </header>
      <main id="conteudo-principal" className="flex-grow flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface-card border border-edge-subtle rounded-3xl p-8 text-center shadow-lg">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-accent mb-2">
            Página não encontrada
          </p>
          <h1 className="text-2xl font-extrabold text-ink-heading mb-2">Rota inexistente</h1>
          <p className="text-sm text-ink-muted mb-6">
            O endereço acessado não existe no EcoCircuito.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-action-primary text-action-primaryFg text-sm font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar à página inicial</span>
          </Link>
        </div>
      </main>
    </div>
  );
};
