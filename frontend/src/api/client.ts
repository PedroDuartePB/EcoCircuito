export interface ReadyStatus {
  status: string;
  database: string;
  postgis_version: string;
  schemas: string[];
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    request_id?: string;
  };
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  credentials?: "omit" | "include";
  includeCsrf?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

const RAW_API_BASE = import.meta.env.VITE_API_BASE_URL || "/api/v1";
const API_BASE = RAW_API_BASE.replace(/\/+$/, "");

/** Token CSRF mantido exclusivamente em memória (nunca em localStorage/sessionStorage). */
let inMemoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

export function getCsrfToken(): string | null {
  return inMemoryCsrfToken;
}

export function buildApiUrl(endpoint: string): string {
  const normalized = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  if (normalized === API_BASE || normalized.startsWith(`${API_BASE}/`)) {
    return normalized;
  }
  return `${API_BASE}${normalized}`;
}

export class ApiClient {
  public async request<T>(endpoint: string, options: ApiRequestOptions = {}): Promise<T> {
    const {
      method = "GET",
      body,
      headers = {},
      credentials = "omit",
      includeCsrf = false,
      signal,
      timeoutMs = 10000,
    } = options;

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        controller.abort();
      } else {
        signal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);

    const requestHeaders: Record<string, string> = {
      Accept: "application/json",
      ...headers,
    };

    if (body !== undefined) {
      requestHeaders["Content-Type"] = "application/json";
    }

    if (includeCsrf) {
      if (!inMemoryCsrfToken) {
        globalThis.clearTimeout(timeoutId);
        if (signal) {
          signal.removeEventListener("abort", onExternalAbort);
        }
        throw new ApiError(
          403,
          "CSRF_TOKEN_MISSING",
          "Token de proteção CSRF não disponível para operação autenticada."
        );
      }
      requestHeaders["X-CSRF-Token"] = inMemoryCsrfToken;
    }

    try {
      const response = await fetch(buildApiUrl(endpoint), {
        method,
        credentials,
        headers: requestHeaders,
        cache: method === "GET" ? "no-store" : "default",
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      if (!response.ok) {
        let code = `HTTP_${response.status}`;
        let message = "Não foi possível concluir a requisição no servidor.";
        let requestId: string | undefined;

        try {
          const payload = (await response.json()) as ApiErrorBody;
          if (payload.error?.code) {
            code = payload.error.code;
          }
          if (payload.error?.message) {
            message = payload.error.message;
          }
          if (payload.error?.request_id) {
            requestId = payload.error.request_id;
          }
        } catch {
          // Mantém mensagem neutra quando resposta de erro não for JSON
        }

        throw new ApiError(response.status, code, message, requestId);
      }

      if (response.status === 204) {
        return undefined as T;
      }

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        return undefined as T;
      }

      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new ApiError(408, "REQUEST_ABORTED", "A requisição expirou ou foi cancelada.");
      }
      throw new ApiError(
        503,
        "NETWORK_ERROR",
        "Não foi possível conectar ao servidor do EcoCircuito."
      );
    } finally {
      globalThis.clearTimeout(timeoutId);
      if (signal) {
        signal.removeEventListener("abort", onExternalAbort);
      }
    }
  }
}

export const apiClient = new ApiClient();

export async function fetchApiReadiness(signal?: AbortSignal): Promise<ReadyStatus> {
  return apiClient.request<ReadyStatus>("/health/ready", {
    method: "GET",
    credentials: "omit",
    signal,
  });
}

export async function ensureCsrfToken(signal?: AbortSignal): Promise<string> {
  if (inMemoryCsrfToken) {
    return inMemoryCsrfToken;
  }
  const response = await apiClient.request<{ csrf_token: string }>("/auth/csrf", {
    method: "GET",
    credentials: "include",
    signal,
  });
  if (!response?.csrf_token) {
    throw new ApiError(
      403,
      "CSRF_TOKEN_MISSING",
      "O servidor não retornou um token de proteção CSRF válido."
    );
  }
  setCsrfToken(response.csrf_token);
  return response.csrf_token;
}
