import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  HeartPulse,
  Leaf,
  Lock,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { fetchPublicArticles } from "../services/educationService";
import { isDemoModeEnabled } from "../../../shared/config/dataMode";
import {
  type ArticleCategory,
  type ArticleIconType,
  type EducationalArticle,
} from "../../../shared/types/domain";
import { ArticleModal } from "./ArticleModal";

const CATEGORY_FILTER_OPTIONS: Array<{ value: ArticleCategory | "ALL"; label: string }> = [
  { value: "ALL", label: "Todos os temas" },
  { value: "MEIO_AMBIENTE", label: "Meio ambiente" },
  { value: "SAUDE_SEGURANCA", label: "Saúde & Segurança" },
  { value: "SEGURANCA_DADOS", label: "Reuso & Dados" },
  { value: "SEPARACAO_MATERIAIS", label: "Separação" },
  { value: "ECONOMIA_CIRCULAR", label: "Economia circular" },
];

const BADGE_CLASSES: Record<EducationalArticle["badgeTone"], string> = {
  eco: "bg-status-okBg text-status-okFg border-status-okBorder",
  amber: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  teal: "bg-surface-subtle text-ink-accent border-edge-default",
  alert: "bg-status-errBg text-status-errFg border-status-errBorder",
};

function renderArticleIcon(iconType: ArticleIconType) {
  switch (iconType) {
    case "safety":
    case "health":
      return <HeartPulse className="w-4 h-4 text-status-errFg" />;
    case "privacy":
      return <Lock className="w-4 h-4 text-ink-accent" />;
    case "separation":
      return <PackageCheck className="w-4 h-4 text-status-warnFg" />;
    case "circular":
      return <ShieldCheck className="w-4 h-4 text-ink-accent" />;
    case "environment":
    default:
      return <Leaf className="w-4 h-4 text-status-okFg" />;
  }
}

export const EducationSection: React.FC = () => {
  const [articles, setArticles] = useState<EducationalArticle[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<ArticleCategory | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState<boolean>(() => !isDemoModeEnabled());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<EducationalArticle | null>(null);

  const demoMode = isDemoModeEnabled();

  useEffect(() => {
    if (demoMode) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    fetchPublicArticles(
      { category: selectedCategory, q: searchQuery },
      controller.signal
    )
      .then((items) => {
        setArticles(items);
        setLoading(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar os conteúdos educativos."
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [demoMode, selectedCategory, searchQuery]);

  return (
    <section
      id="educacao"
      className="py-14 bg-surface-card border-t border-edge-subtle scroll-mt-16"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-extrabold uppercase tracking-wider text-ink-accent">
              Educação ambiental e segurança (RF03)
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-ink-heading mt-1">
              Orientações para manuseio e descarte seguro
            </h2>
            <p className="text-sm text-ink-muted mt-2 max-w-2xl">
              Conteúdo técnico público mantido no banco de dados com fontes normativas verificáveis,
              sem apelos comerciais ou estatísticas ambientais inventadas.
            </p>
          </div>

          {articles.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedArticle(articles[0])}
              className="self-start md:self-auto px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-default text-xs font-bold text-ink-heading inline-flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5 text-ink-accent" />
              <span>Ler guia em destaque</span>
            </button>
          )}
        </div>

        {!demoMode && (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar artigos por tema">
              {CATEGORY_FILTER_OPTIONS.map((opt) => {
                const active = selectedCategory === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSelectedCategory(opt.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                      active
                        ? "bg-action-primary text-action-primaryFg border-action-primary"
                        : "bg-surface-subtle text-ink-base border-edge-default hover:bg-surface-muted"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Buscar orientações educativas"
                placeholder="Filtrar por palavra-chave..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-subtle border border-edge-default text-xs focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>
          </div>
        )}

        {demoMode ? (
          <div className="p-5 rounded-3xl bg-surface-subtle border border-edge-subtle text-xs text-ink-muted">
            Os guias educativos completos são carregados do catálogo real no servidor (
            <code>GET /api/v1/education/articles</code>) quando conectado ao backend PostgreSQL.
          </div>
        ) : errorMsg ? (
          <div
            className="p-4 rounded-2xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-center justify-between gap-3"
            role="alert"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("ALL");
                setSearchQuery("");
              }}
              className="px-3 py-1 rounded-lg bg-surface-card border border-edge-default font-bold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Tentar novamente</span>
            </button>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="h-56 rounded-3xl bg-surface-subtle border border-edge-subtle animate-pulse"
              />
            ))}
          </div>
        ) : articles.length === 0 ? (
          <div className="p-6 rounded-3xl bg-surface-subtle border border-edge-subtle text-center text-xs text-ink-muted">
            Nenhuma orientação educativa publicada corresponde aos filtros aplicados.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {articles.map((art) => (
              <article
                key={art.id}
                className="rounded-3xl bg-surface-subtle border border-edge-subtle p-6 flex flex-col justify-between gap-4 hover:border-edge-default transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        BADGE_CLASSES[art.badgeTone]
                      }`}
                    >
                      {renderArticleIcon(art.iconType)}
                      <span>{art.tag}</span>
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-extrabold text-ink-heading leading-snug">
                      {art.title}
                    </h3>
                    <p className="text-xs text-ink-muted mt-1">{art.subtitle}</p>
                  </div>

                  <p className="text-xs text-ink-base leading-relaxed">{art.summary}</p>
                </div>

                <div className="pt-3 border-t border-edge-subtle flex items-center justify-between gap-2">
                  <span className="text-[11px] text-ink-muted truncate" title={art.source}>
                    {art.source}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedArticle(art)}
                    className="shrink-0 text-xs font-extrabold text-ink-accent hover:underline inline-flex items-center gap-1"
                  >
                    <span>Ler artigo</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {selectedArticle && (
        <ArticleModal article={selectedArticle} onClose={() => setSelectedArticle(null)} />
      )}
    </section>
  );
};
