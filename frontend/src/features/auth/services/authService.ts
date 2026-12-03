import { ApiError, apiClient, ensureCsrfToken, setCsrfToken } from "../../../api/client";
import { type AuthenticatedUser } from "../../../shared/types/domain";

export interface CitizenRegisterInput {
  email: string;
  password: string;
  displayName?: string;
  consentPrivacy: boolean;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface DeleteAccountInput {
  currentPassword: string;
  confirmDeletion: boolean;
}

export async function fetchCurrentUser(signal?: AbortSignal): Promise<AuthenticatedUser | null> {
  try {
    return await apiClient.request<AuthenticatedUser>("/auth/me", {
      method: "GET",
      credentials: "include",
      signal,
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export async function refreshAuthSession(signal?: AbortSignal): Promise<AuthenticatedUser> {
  await ensureCsrfToken(signal);
  return apiClient.request<AuthenticatedUser>("/auth/refresh", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    signal,
  });
}

export async function restoreSessionIfPresent(
  signal?: AbortSignal
): Promise<AuthenticatedUser | null> {
  const user = await fetchCurrentUser(signal);
  if (user) {
    return user;
  }
  try {
    return await refreshAuthSession(signal);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      return null;
    }
    throw err;
  }
}

export async function registerCitizen(
  input: CitizenRegisterInput,
  signal?: AbortSignal
): Promise<AuthenticatedUser> {
  await ensureCsrfToken(signal);
  const trimmedName = input.displayName?.trim();
  return apiClient.request<AuthenticatedUser>("/auth/register", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      email: input.email.trim(),
      password: input.password,
      display_name: trimmedName ? trimmedName : null,
      consent_privacy: input.consentPrivacy,
    },
    signal,
  });
}

export async function loginUser(
  input: LoginInput,
  signal?: AbortSignal
): Promise<AuthenticatedUser> {
  await ensureCsrfToken(signal);
  await apiClient.request<AuthenticatedUser>("/auth/login", {
    method: "POST",
    credentials: "include",
    includeCsrf: true,
    body: {
      email: input.email.trim(),
      password: input.password,
    },
    signal,
  });

  // Papel e permissões são determinados exclusivamente pela sessão validada em GET /auth/me
  const verifiedUser = await fetchCurrentUser(signal);
  if (!verifiedUser) {
    throw new ApiError(
      401,
      "SESSION_VERIFICATION_FAILED",
      "Não foi possível confirmar a sessão autenticada no servidor."
    );
  }
  return verifiedUser;
}

export async function logoutUser(signal?: AbortSignal): Promise<void> {
  try {
    await ensureCsrfToken(signal);
    await apiClient.request<void>("/auth/logout", {
      method: "POST",
      credentials: "include",
      includeCsrf: true,
      signal,
    });
  } finally {
    setCsrfToken(null);
  }
}

export async function deleteCitizenAccount(
  input: DeleteAccountInput,
  signal?: AbortSignal
): Promise<void> {
  await ensureCsrfToken(signal);
  await apiClient.request<void>("/auth/me", {
    method: "DELETE",
    credentials: "include",
    includeCsrf: true,
    body: {
      current_password: input.currentPassword,
      confirm_deletion: input.confirmDeletion,
    },
    signal,
  });
  setCsrfToken(null);
}
