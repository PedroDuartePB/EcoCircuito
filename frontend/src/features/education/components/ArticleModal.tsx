import React, { useEffect } from "react";
import { AlertTriangle, BookOpen, CheckCircle2, ShieldAlert, X } from "lucide-react";
import { type EducationalArticle } from "../../../shared/types/domain";

interface ArticleModalProps {
  article: EducationalArticle;
  onClose: () => void;
}

const BADGE_STYLE_BY_TONE: Record<EducationalArticle["badgeTone"], string> = {
  eco: "bg-status-okBg text-status-okFg border-status-okBorder",
  amber: "bg-status-warnBg text-status-warnFg border-status-warnBorder",
  teal: "bg-surface-subtle text-ink-accent border-edge-default",
  alert: "bg-status-errBg text-status-errFg border-status-errBorder",
};

export const ArticleModal: React.FC<ArticleModalProps> = ({ article, onClose }) => {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const badgeClass =
    article.badgeColor ??
    BADGE_STYLE_BY_TONE[article.badgeTone] ??
    "bg-surface-subtle text-ink-accent border-edge-default";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="article-modal-title"
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl bg-surface-card border border-edge-subtle shadow-2xl p-6 sm:p-8 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${badgeClass}`}
            >
              {article.tag}
            </span>
            <h3
              id="article-modal-title"
              className="text-xl sm:text-2xl font-extrabold text-ink-heading mt-2"
            >
              {article.title}
            </h3>
            <p className="text-sm text-ink-muted mt-1">{article.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar artigo"
            className="p-2 rounded-xl hover:bg-surface-subtle text-ink-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {article.safetyAlert && (
          <div
            className="p-4 rounded-2xl bg-status-errBg border border-status-errBorder text-xs text-status-errFg flex items-start gap-2.5"
            role="note"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-semibold leading-relaxed">{article.safetyAlert}</span>
          </div>
        )}

        <div className="space-y-3.5 text-sm text-ink-base leading-relaxed">
          {article.fullContent.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>

        {article.keyRecommendations.length > 0 && (
          <div className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-2.5">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-heading inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-ink-accent" />
              <span>Boas práticas recomendadas</span>
            </h4>
            <ul className="space-y-2 text-xs text-ink-base">
              {article.keyRecommendations.map((rec, index) => (
                <li key={index} className="flex items-start gap-2">
                  <span className="font-bold text-ink-accent">•</span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="pt-4 border-t border-edge-subtle space-y-1.5 text-[11px] text-ink-muted">
          <p className="inline-flex items-center gap-1.5 font-semibold text-ink-base">
            <BookOpen className="w-3.5 h-3.5 text-ink-accent" />
            <span>Fonte referenciada: {article.source}</span>
          </p>
          <p className="inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-ink-muted" />
            <span>{article.technicalValidation}</span>
          </p>
        </div>
      </div>
    </div>
  );
};
