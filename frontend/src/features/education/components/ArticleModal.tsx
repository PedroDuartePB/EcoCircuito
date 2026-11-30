import React from "react";
import { BookOpen, CheckCircle2, ShieldCheck, X } from "lucide-react";
import { AccessibleModal } from "../../../shared/accessibility/AccessibleModal";
import { type EducationalArticle } from "../../../shared/types/domain";

interface ArticleModalProps {
  article: EducationalArticle | null;
  onClose: () => void;
}

export const ArticleModal: React.FC<ArticleModalProps> = ({ article, onClose }) => {
  if (!article) return null;

  return (
    <AccessibleModal isOpen={Boolean(article)} onClose={onClose} titleId="article-modal-title">
      <button
        type="button"
        onClick={onClose}
        className="absolute top-5 right-5 p-2 rounded-full text-ink-muted hover:text-ink-base hover:bg-surface-muted transition-colors"
        aria-label="Fechar artigo"
      >
        <X className="w-6 h-6" />
      </button>

      <div className="pr-8 mb-6">
        <span
          className={`inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider mb-2.5 ${article.badgeColor}`}
        >
          {article.tag}
        </span>
        <h2
          id="article-modal-title"
          className="text-2xl sm:text-3xl font-extrabold text-ink-heading leading-tight"
        >
          {article.title}
        </h2>
        <p className="text-sm font-medium text-ink-muted mt-1">{article.subtitle}</p>
      </div>

      <div className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle mb-6">
        <p className="text-sm text-ink-base font-medium leading-relaxed italic">
          &ldquo;{article.summary}&rdquo;
        </p>
      </div>

      <div className="space-y-4 text-sm text-ink-muted leading-relaxed mb-6 font-normal">
        {article.fullContent.map((para) => (
          <p key={para}>{para}</p>
        ))}
      </div>

      <div className="p-4 rounded-2xl bg-status-okBg border border-status-okBorder text-status-okFg mb-6">
        <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 mb-2.5">
          <CheckCircle2 className="w-4 h-4" />
          Recomendações Práticas
        </h4>
        <ul className="space-y-2 text-xs sm:text-sm font-medium">
          {article.keyRecommendations.map((rec) => (
            <li key={rec} className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-status-okFg mt-1.5 shrink-0" />
              <span>{rec}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="pt-4 border-t border-edge-subtle space-y-2 text-xs text-ink-muted">
        <div className="flex items-start gap-2">
          <BookOpen className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <strong>Fonte técnica:</strong> {article.source}
          </span>
        </div>
        <div className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-ink-accent shrink-0 mt-0.5" />
          <span>
            <strong>Status de revisão:</strong> {article.technicalValidation}
          </span>
        </div>
      </div>

      <div className="mt-6 pt-4 border-t border-edge-subtle flex justify-end">
        <button
          onClick={onClose}
          type="button"
          className="py-2.5 px-6 bg-surface-muted hover:bg-surface-subtle border border-edge-subtle text-ink-base font-bold text-sm rounded-xl transition-colors"
        >
          Fechar artigo
        </button>
      </div>
    </AccessibleModal>
  );
};
