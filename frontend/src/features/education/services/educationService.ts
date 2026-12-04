import { apiClient, ensureCsrfToken } from "../../../api/client";
import {
  type AdminArticleCreateInput,
  type AdminArticleUpdateInput,
  type ArticleCategory,
  type ArticleStatus,
  type EducationalArticle,
} from "../../../shared/types/domain";

interface BackendEducationalArticle {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: ArticleCategory;
  tag: string;
  badge_tone: "eco" | "amber" | "teal" | "alert";
  icon_type: "environment" | "safety" | "circular" | "separation" | "privacy";
  summary: string;
  body_paragraphs: string[];
  key_recommendations: string[];
  safety_alert: string | null;
  source_reference: string;
  technical_validation_note: string;
  publication_status: ArticleStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapArticle(raw: BackendEducationalArticle): EducationalArticle {
  return {
    id: raw.id,
    slug: raw.slug,
    title: raw.title,
    subtitle: raw.subtitle,
    category: raw.category,
    tag: raw.tag,
    badgeTone: raw.badge_tone,
    iconType: raw.icon_type,
    summary: raw.summary,
    fullContent: raw.body_paragraphs,
    keyRecommendations: raw.key_recommendations,
    safetyAlert: raw.safety_alert,
    source: raw.source_reference,
    technicalValidation: raw.technical_validation_note,
    publicationStatus: raw.publication_status,
    publishedAt: raw.published_at,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

export async function fetchPublicArticles(
  options?: { category?: ArticleCategory | "ALL"; q?: string },
  signal?: AbortSignal
): Promise<EducationalArticle[]> {
  const params = new URLSearchParams();
  if (options?.category && options.category !== "ALL") {
    params.set("category", options.category);
  }
  if (options?.q?.trim()) {
    params.set("q", options.q.trim());
  }
  const qs = params.toString() ? `?${params.toString()}` : "";
  const raw = await apiClient.request<BackendEducationalArticle[]>(`/education/articles${qs}`, {
    method: "GET",
    credentials: "omit",
    signal,
  });
  return raw.map(mapArticle);
}

export async function fetchPublicArticleBySlugOrId(
  slugOrId: string,
  signal?: AbortSignal
): Promise<EducationalArticle> {
  const raw = await apiClient.request<BackendEducationalArticle>(
    `/education/articles/${encodeURIComponent(slugOrId)}`,
    {
      method: "GET",
      credentials: "omit",
      signal,
    }
  );
  return mapArticle(raw);
}

export async function fetchAdminArticles(
  statusFilter?: ArticleStatus | "ALL",
  signal?: AbortSignal
): Promise<EducationalArticle[]> {
  const qs =
    statusFilter && statusFilter !== "ALL"
      ? `?status_filter=${encodeURIComponent(statusFilter)}`
      : "";
  const raw = await apiClient.request<BackendEducationalArticle[]>(
    `/admin/education/articles${qs}`,
    {
      method: "GET",
      credentials: "include",
      signal,
    }
  );
  return raw.map(mapArticle);
}

export async function createAdminArticle(
  input: AdminArticleCreateInput,
  signal?: AbortSignal
): Promise<EducationalArticle> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendEducationalArticle>("/admin/education/articles", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      slug: input.slug.trim().toLowerCase(),
      title: input.title.trim(),
      subtitle: input.subtitle.trim(),
      category: input.category,
      tag: input.tag.trim(),
      badge_tone: input.badgeTone,
      icon_type: input.iconType,
      summary: input.summary.trim(),
      body_paragraphs: input.bodyParagraphs,
      key_recommendations: input.keyRecommendations,
      safety_alert: input.safetyAlert?.trim() || null,
      source_reference: input.sourceReference.trim(),
      technical_validation_note: input.technicalValidationNote.trim(),
      publish_immediately: Boolean(input.publishImmediately),
    },
    signal,
  });
  return mapArticle(raw);
}

export async function updateAdminArticle(
  articleId: string,
  input: AdminArticleUpdateInput,
  signal?: AbortSignal
): Promise<EducationalArticle> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendEducationalArticle>(
    `/admin/education/articles/${articleId}`,
    {
      method: "PATCH",
      credentials: "include",
      includeCsrf: true,
      body: {
        title: input.title.trim(),
        subtitle: input.subtitle.trim(),
        category: input.category,
        tag: input.tag.trim(),
        badge_tone: input.badgeTone,
        icon_type: input.iconType,
        summary: input.summary.trim(),
        body_paragraphs: input.bodyParagraphs,
        key_recommendations: input.keyRecommendations,
        safety_alert: input.safetyAlert?.trim() || null,
        source_reference: input.sourceReference.trim(),
        technical_validation_note: input.technicalValidationNote.trim(),
      },
      signal,
    }
  );
  return mapArticle(raw);
}

export async function setAdminArticlePublication(
  articleId: string,
  publicationStatus: ArticleStatus,
  signal?: AbortSignal
): Promise<EducationalArticle> {
  await ensureCsrfToken(signal);
  const raw = await apiClient.request<BackendEducationalArticle>(
    `/admin/education/articles/${articleId}/publication`,
    {
      method: "PATCH",
      credentials: "include",
      includeCsrf: true,
      body: {
        publication_status: publicationStatus,
      },
      signal,
    }
  );
  return mapArticle(raw);
}
