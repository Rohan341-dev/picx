import { apiRequest, ApiError } from "@/lib/api-client";

const ADMIN_TOKEN_STORAGE_KEY = "picx_admin_token";

export const adminTokenStorage = {
  get(): string | null {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
  },
  set(token: string): void {
    window.localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
  },
  clear(): void {
    window.localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  },
};

interface AdminRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * Sends `Authorization: Token <admin token>` on every request. An expired or
 * revoked session (401) clears the token and returns the admin to the login
 * page; 403 is rethrown so pages can explain the missing permission.
 */
export async function adminRequest<T>(
  path: string,
  options: AdminRequestOptions = {},
): Promise<T> {
  try {
    return await apiRequest<T>(path, {
      ...options,
      token: adminTokenStorage.get(),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      adminTokenStorage.clear();
      if (typeof window !== "undefined") {
        window.location.assign("/admin/login");
      }
    }
    throw error;
  }
}

/** Join query params onto a path, skipping empty values. */
export function withQuery(
  path: string,
  params: Record<string, string | number | null | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Human-readable message for an admin API failure. */
export function adminErrorMessage(cause: unknown, fallback: string): string {
  if (cause instanceof ApiError && cause.status === 403) {
    return "You do not have permission to do that. Ask a super administrator to grant the required role.";
  }
  return cause instanceof Error ? cause.message : fallback;
}
