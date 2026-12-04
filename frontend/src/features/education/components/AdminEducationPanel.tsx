import React, { useCallback, useEffect, useState } from "react";
import { BookOpenCheck, Edit3, PlusCircle, Send, Archive } from "lucide-react";
import {
  createAdminArticle,
  fetchAdminArticles,
  setAdminArticlePublication,
  updateAdminArticle,
} from "../services/educationService";
import {
  type ArticleCategory,
  type ArticleIconType,
  type ArticleStatus,
  type BadgeTone,
  type EducationalArticle,
} from "../../../shared/types/domain";

interface AdminEducationPanelProps {
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
  initialExpanded?: boolean;
}

const CATEGORY_LABELS: Record<ArticleCategory, string> = {
  MEIO_AMBIENTE: "Meio Ambiente",
  SAUDE_SEGURANCA: "Saúde & Segurança",
  ECONOMIA_CIRCULAR: "Economia Circular",
  SEPARACAO_MATERIAIS: "Separação de Materiais",
  SEGURANCA_DADOS: "Segurança de Dados",
};

const STATUS_BADGE: Record<ArticleStatus, string> = {
  DRAFT: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  PUBLISHED: "bg-status-okBg text-status-okFg border-status-okBorder",
  ARCHIVED: "bg-surface-subtle text-ink-muted border-edge-subtle",
};

export const AdminEducationPanel: React.FC<AdminEducationPanelProps> = ({
  onFeedback,
  onError,
  initialExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(initialExpanded);
  const [articles, setArticles] = useState<EducationalArticle[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [category, setCategory] = useState<ArticleCategory>("MEIO_AMBIENTE");
  const [tag, setTag] = useState("Meio ambiente");
  const [badgeTone, setBadgeTone] = useState<BadgeTone>("eco");
  const [iconType, setIconType] = useState<Exclude<ArticleIconType, "health">>("environment");
  const [summary, setSummary] = useState("");
  const [paragraphsText, setParagraphsText] = useState("");
  const [recommendationsText, setRecommendationsText] = useState("");
  const [safetyAlert, setSafetyAlert] = useState("");
  const [sourceReference, setSourceReference] = useState("");
  const [technicalValidationNote, setTechnicalValidationNote] = useState(
    "Curadoria editorial administrativa EcoCircuito"
  );
  const [publishImmediately, setPublishImmediately] = useState(false);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchAdminArticles("ALL");
      setArticles(items);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao carregar conteúdos educativos.");
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    if (expanded) {
      void loadArticles();
    }
  }, [expanded, loadArticles]);

  const resetForm = () => {
    setEditingId(null);
    setSlug("");
    setTitle("");
    setSubtitle("");
    setCategory("MEIO_AMBIENTE");
    setTag("Meio ambiente");
    setBadgeTone("eco");
    setIconType("environment");
    setSummary("");
    setParagraphsText("");
    setRecommendationsText("");
    setSafetyAlert("");
    setSourceReference("");
    setTechnicalValidationNote("Curadoria editorial administrativa EcoCircuito");
    setPublishImmediately(false);
  };

  const startEdit = (art: EducationalArticle) => {
    setEditingId(art.id);
    setSlug(art.slug);
    setTitle(art.title);
    setSubtitle(art.subtitle);
    setCategory(art.category);
    setTag(art.tag);
    setBadgeTone(art.badgeTone);
    setIconType(art.iconType === "health" ? "safety" : art.iconType);
    setSummary(art.summary);
    setParagraphsText(art.fullContent.join("\n"));
    setRecommendationsText(art.keyRecommendations.join("\n"));
    setSafetyAlert(art.safetyAlert || "");
    setSourceReference(art.source);
    setTechnicalValidationNote(art.technicalValidation);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const bodyParagraphs = paragraphsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const keyRecommendations = recommendationsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (bodyParagraphs.length === 0) {
      onError("Informe ao menos um parágrafo de conteúdo para o artigo educativo.");
      return;
    }

    setBusy(true);
    try {
      if (editingId) {
        const updated = await updateAdminArticle(editingId, {
          title,
          subtitle,
          category,
          tag,
          badgeTone,
          iconType,
          summary,
          bodyParagraphs,
          keyRecommendations,
          safetyAlert: safetyAlert.trim() || null,
          sourceReference,
          technicalValidationNote,
        });
        onFeedback(`Artigo "${updated.title}" atualizado com sucesso.`);
      } else {
        const created = await createAdminArticle({
          slug,
          title,
          subtitle,
          category,
          tag,
          badgeTone,
          iconType,
          summary,
          bodyParagraphs,
          keyRecommendations,
          safetyAlert: safetyAlert.trim() || null,
          sourceReference,
          technicalValidationNote,
          publishImmediately,
        });
        onFeedback(
          `Artigo "${created.title}" salvo com status ${created.publicationStatus}.`
        );
      }
      resetForm();
      await loadArticles();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao salvar conteúdo educativo.");
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (articleId: string, nextStatus: ArticleStatus) => {
    setBusy(true);
    try {
      const updated = await setAdminArticlePublication(articleId, nextStatus);
      onFeedback(`Status editorial de "${updated.title}" atualizado para ${nextStatus}.`);
      await loadArticles();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao alterar status de publicação.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="p-6 rounded-3xl bg-surface-card border border-edge-subtle space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-ink-heading inline-flex items-center gap-2">
            <BookOpenCheck className="w-4 h-4 text-ink-accent" />
            <span>Curadoria de Educação Ambiental (Fase 5)</span>
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Gerencie guias educativos com revisão administrativa, alerta de risco e fontes
            verificáveis. Somente itens <code>PUBLISHED</code> são exibidos ao público.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-default text-xs font-bold text-ink-heading transition-colors"
        >
          {expanded ? "Ocultar curadoria educativa" : "Gerenciar conteúdos educativos"}
        </button>
      </div>

      {expanded && (
        <>
          {loading ? (
            <p className="text-xs text-ink-muted">Carregando artigos educativos...</p>
          ) : (
        <div className="space-y-3">
          {articles.map((art) => {
            const st = art.publicationStatus ?? "PUBLISHED";
            return (
              <div
                key={art.id}
                className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-ink-heading text-sm">{art.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${STATUS_BADGE[st]}`}
                    >
                      {st}
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      {CATEGORY_LABELS[art.category]}
                    </span>
                  </div>
                  <p className="text-ink-muted">
                    Slug: <code className="font-mono">{art.slug}</code> • Fonte: {art.source}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => startEdit(art)}
                    className="px-3 py-1.5 rounded-xl bg-surface-card hover:bg-surface-muted border border-edge-default font-bold inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>

                  {st !== "PUBLISHED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStatusChange(art.id, "PUBLISHED")}
                      className="px-3 py-1.5 rounded-xl bg-status-okBg text-status-okFg border border-status-okBorder font-bold inline-flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Publicar</span>
                    </button>
                  )}

                  {st === "PUBLISHED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStatusChange(art.id, "ARCHIVED")}
                      className="px-3 py-1.5 rounded-xl bg-surface-card hover:bg-surface-muted border border-edge-default text-ink-muted font-bold inline-flex items-center gap-1"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Arquivar</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <form
        onSubmit={(e) => void handleSave(e)}
        className="pt-5 border-t border-edge-subtle space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-extrabold text-ink-heading inline-flex items-center gap-1.5">
            <PlusCircle className="w-4 h-4 text-ink-accent" />
            <span>
              {editingId ? "Editar artigo selecionado" : "Novo conteúdo educativo"}
            </span>
          </h4>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-bold text-ink-muted hover:underline"
            >
              Cancelar edição
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="edu-slug" className="block font-bold text-ink-base mb-1">
              Slug URL-safe
            </label>
            <input
              id="edu-slug"
              type="text"
              required
              disabled={Boolean(editingId)}
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="ex.: descarte-nobreaks-casa"
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="edu-category" className="block font-bold text-ink-base mb-1">
              Categoria temática
            </label>
            <select
              id="edu-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ArticleCategory)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            >
              {Object.entries(CATEGORY_LABELS).map(([val, lbl]) => (
                <option key={val} value={val}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="edu-tag" className="block font-bold text-ink-base mb-1">
              Rótulo curto
            </label>
            <input
              id="edu-tag"
              type="text"
              required
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label htmlFor="edu-title" className="block font-bold text-ink-base mb-1">
              Título
            </label>
            <input
              id="edu-title"
              type="text"
              required
              minLength={5}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
          <div>
            <label htmlFor="edu-subtitle" className="block font-bold text-ink-base mb-1">
              Subtítulo
            </label>
            <input
              id="edu-subtitle"
              type="text"
              required
              minLength={5}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
        </div>

        <div>
          <label htmlFor="edu-summary" className="block font-bold text-ink-base mb-1">
            Resumo objetivo
          </label>
          <textarea
            id="edu-summary"
            rows={2}
            required
            minLength={10}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label htmlFor="edu-paragraphs" className="block font-bold text-ink-base mb-1">
              Parágrafos (1 por linha)
            </label>
            <textarea
              id="edu-paragraphs"
              rows={4}
              required
              value={paragraphsText}
              onChange={(e) => setParagraphsText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
          <div>
            <label htmlFor="edu-recs" className="block font-bold text-ink-base mb-1">
              Recomendações práticas (1 por linha)
            </label>
            <textarea
              id="edu-recs"
              rows={4}
              value={recommendationsText}
              onChange={(e) => setRecommendationsText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label htmlFor="edu-source" className="block font-bold text-ink-base mb-1">
              Fonte institucional / normativa verificável
            </label>
            <input
              id="edu-source"
              type="text"
              required
              minLength={4}
              value={sourceReference}
              onChange={(e) => setSourceReference(e.target.value)}
              placeholder="Ex.: Lei 12.305/2010 (PNRS) / ABNT NBR 10004"
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
          <div>
            <label htmlFor="edu-safety-alert" className="block font-bold text-ink-base mb-1">
              Alerta de segurança opcional
            </label>
            <input
              id="edu-safety-alert"
              type="text"
              value={safetyAlert}
              onChange={(e) => setSafetyAlert(e.target.value)}
              placeholder="Ex.: Nunca perfure ou incinere baterias."
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="edu-validation" className="block font-bold text-ink-base mb-1">
              Nota de validação técnica
            </label>
            <input
              id="edu-validation"
              type="text"
              required
              value={technicalValidationNote}
              onChange={(e) => setTechnicalValidationNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-edge-default"
            />
          </div>
          <div>
            <label htmlFor="edu-badge" className="block font-bold text-ink-base mb-1">
              Tom / Ícone
            </label>
            <div className="flex gap-2">
              <select
                id="edu-badge"
                value={badgeTone}
                onChange={(e) => setBadgeTone(e.target.value as BadgeTone)}
                className="flex-1 px-2.5 py-2 rounded-xl bg-surface-subtle border border-edge-default"
              >
                <option value="eco">Verde (Eco)</option>
                <option value="alert">Alerta (Risco)</option>
                <option value="teal">Azul/Dados</option>
                <option value="amber">Âmbar</option>
              </select>
              <select
                aria-label="Ícone editorial"
                value={iconType}
                onChange={(e) =>
                  setIconType(e.target.value as Exclude<ArticleIconType, "health">)
                }
                className="flex-1 px-2.5 py-2 rounded-xl bg-surface-subtle border border-edge-default"
              >
                <option value="environment">Ambiente</option>
                <option value="safety">Segurança</option>
                <option value="privacy">Dados</option>
                <option value="separation">Separação</option>
                <option value="circular">Circular</option>
              </select>
            </div>
          </div>

          {!editingId && (
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-subtle border border-edge-default cursor-pointer">
              <input
                type="checkbox"
                checked={publishImmediately}
                onChange={(e) => setPublishImmediately(e.target.checked)}
              />
              <span className="font-bold text-ink-base">Publicar imediatamente</span>
            </label>
          )}
        </div>

        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 rounded-xl bg-action-primary hover:bg-action-primaryHover text-action-primaryFg font-bold inline-flex items-center gap-2 disabled:opacity-60"
        >
          <span>{editingId ? "Salvar alterações" : "Criar conteúdo educativo"}</span>
        </button>
      </form>
        </>
      )}
    </section>
  );
};
