import React from "react";
import { ArrowRight, Check, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { type AuthenticatedUser } from "../../../shared/types/domain";

interface ManagementPreviewSectionProps {
  currentUser?: AuthenticatedUser | null;
  onOpenAuth: () => void;
}

export const ManagementPreviewSection: React.FC<ManagementPreviewSectionProps> = ({
  currentUser = null,
  onOpenAuth,
}) => {
  const isCitizen = currentUser?.role === "CITIZEN";
  const isManager = currentUser?.role === "POINT_MANAGER";
  const isAdmin = currentUser?.role === "ADMIN";
  return (
    <section id="para-responsaveis" className="py-16 sm:py-20 lg:py-24 bg-surface-card">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-5">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-accent block mb-2">
              Para Gestores de Pontos de Coleta
            </span>

            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink-heading tracking-tight leading-tight mb-4">
              Mais controle.
              <br />
              Mais espaço para transformar.
            </h2>

            <p className="text-sm sm:text-base text-ink-muted leading-relaxed mb-6 font-normal">
              O painel de gestão permite que responsáveis autenticados acompanhem e atualizem a
              capacidade do seu ponto de coleta sem expor volumes operacionais ao público.
            </p>

            <div className="space-y-3.5 mb-8">
              <div className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-status-okBg text-status-okFg border border-status-okBorder flex items-center justify-center">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
                <span className="text-sm font-semibold text-ink-base">
                  Disponibilidade por tipo de resíduo (Fase 2)
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-status-okBg text-status-okFg border border-status-okBorder flex items-center justify-center">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
                <span className="text-sm font-semibold text-ink-base">
                  Acesso protegido por autenticação e ownership no servidor (Fase 1)
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-status-okBg text-status-okFg border border-status-okBorder flex items-center justify-center">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
                <span className="text-sm font-semibold text-ink-base">
                  Notificações internas quando atingir o limite de armazenamento
                </span>
              </div>
            </div>

            {isCitizen ? (
              <div className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle text-xs text-ink-muted">
                Você está autenticado como cidadão. O gerenciamento de pontos é restrito a contas
                institucionais autorizadas.
              </div>
            ) : isManager ? (
              <Link
                to="/gestor"
                className="px-8 py-3.5 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm sm:text-base rounded-2xl shadow-md transition-all inline-flex items-center gap-2"
              >
                <span>Ver local de gestão</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : isAdmin ? (
              <Link
                to="/admin"
                className="px-8 py-3.5 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm sm:text-base rounded-2xl shadow-md transition-all inline-flex items-center gap-2"
              >
                <span>Painel administrativo</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <button
                onClick={onOpenAuth}
                type="button"
                className="px-8 py-3.5 bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold text-sm sm:text-base rounded-2xl shadow-md transition-all inline-flex items-center gap-2"
              >
                <span>Entrar / Criar conta</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="lg:col-span-7">
            <div className="bg-surface-subtle rounded-3xl p-5 sm:p-7 border border-edge-subtle shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-edge-subtle">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                    Pré-visualização ilustrativa
                  </div>
                  <h3 className="text-lg font-bold text-ink-heading">Painel Restrito do Ponto</h3>
                  <p className="text-xs text-ink-muted">
                    Operações reais disponíveis somente após autenticação (Fases 1 e 2)
                  </p>
                </div>

                <span className="px-3 py-1 rounded-full text-xs font-bold bg-surface-muted text-ink-base border border-edge-subtle flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  Acesso protegido
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-surface-card border border-edge-subtle text-xs text-ink-muted leading-relaxed space-y-2">
                <p className="font-semibold text-ink-base">
                  Por segurança operacional, controles de alteração de capacidade não ficam
                  disponíveis na área pública.
                </p>
                <p>
                  Quando a Fase 1 (JWT em cookie HttpOnly + CSRF + RBAC) e a Fase 2 (módulo{" "}
                  <code>capacity</code>) forem conectadas, responsáveis vinculados visualizarão aqui
                  seus volumes reais por categoria e poderão atualizar o status oficial do ponto.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
