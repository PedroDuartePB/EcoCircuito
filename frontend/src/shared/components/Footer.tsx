import React from "react";
import { ShieldCheck } from "lucide-react";
import { Logo } from "./Logo";

export const Footer: React.FC = () => {
  return (
    <footer className="bg-surface-card border-t border-edge-subtle pt-14 pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-edge-subtle">
          <div className="lg:col-span-2">
            <Logo className="mb-4" />
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed max-w-sm mb-5 font-normal">
              Conectando cidadãos a pontos de coleta responsáveis para transformar resíduos
              eletrônicos em novos ciclos sustentáveis.
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-subtle border border-edge-subtle text-xs text-ink-muted font-medium">
              <ShieldCheck className="w-4 h-4 text-ink-accent shrink-0" />
              <span>Aderente à Lei Geral de Proteção de Dados (LGPD)</span>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-ink-base mb-4">
              Navegação
            </h4>
            <ul className="space-y-2.5 text-xs sm:text-sm text-ink-muted font-medium">
              <li>
                <a href="#inicio" className="hover:text-ink-accent transition-colors">
                  Início
                </a>
              </li>
              <li>
                <a href="#pontos-de-coleta" className="hover:text-ink-accent transition-colors">
                  Pontos de coleta
                </a>
              </li>
              <li>
                <a href="#como-funciona" className="hover:text-ink-accent transition-colors">
                  Como funciona
                </a>
              </li>
              <li>
                <a href="#guia" className="hover:text-ink-accent transition-colors">
                  Guia de materiais
                </a>
              </li>
              <li>
                <a href="#meu-impacto" className="hover:text-ink-accent transition-colors">
                  Meu impacto
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-ink-base mb-4">
              Transparência
            </h4>
            <ul className="space-y-2.5 text-xs sm:text-sm text-ink-muted font-medium">
              <li>
                <a href="#educacao" className="hover:text-ink-accent transition-colors">
                  Educação ambiental
                </a>
              </li>
              <li>
                <a href="#para-responsaveis" className="hover:text-ink-accent transition-colors">
                  Para responsáveis
                </a>
              </li>
              <li>
                <span className="text-ink-subtle">Política de Imparcialidade</span>
              </li>
              <li>
                <span className="text-ink-subtle">Auditoria de Dados</span>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-ink-base mb-4">
              Institucional
            </h4>
            <p className="text-xs text-ink-muted mb-2 leading-relaxed">
              Projeto socioambiental desenvolvido no DCX / UFPB (Paraíba).
            </p>
            <p className="text-xs text-ink-muted">Contato: ecocircuito@dcx.ufpb.br</p>
          </div>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-ink-muted">
          <div>© {new Date().getFullYear()} EcoCircuito. Projeto Acadêmico Socioambiental.</div>
          <div className="flex items-center gap-6">
            <span>Privacidade &amp; LGPD</span>
            <span>Acessibilidade (WCAG 2.1 AA)</span>
            <span>Termos de Uso</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
