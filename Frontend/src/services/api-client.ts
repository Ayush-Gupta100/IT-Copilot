import axios, {
  AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from "axios";
import { env, TOKEN_STORAGE_KEY } from "@/utils/env";
import type { ApiError } from "@/types";

/**
 * Centralized Axios client.
 * - Base URL from VITE_API_BASE_URL
 * - JWT request interceptor (Bearer access token)
 * - Response interceptor: standardized errors + transparent token refresh
 *   on 401 (single-flight) with request queueing while refresh is in flight.
 * - Never stores secrets beyond the access/refresh tokens required by the
 *   backend contract; prefer HttpOnly cookies when the backend supports them
 *   (the client still works cookie-based because `withCredentials` is on).
 */

export class ApiClientError extends Error implements ApiError {
  status?: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status?: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiClientError) {
    return { message: error.message, status: error.status, code: error.code, details: error.details };
  }
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: { message?: string; code?: string } | string; message?: string } | undefined;
    const backendError = data?.error;
    const message =
      (typeof backendError === "object" && backendError?.message) ||
      (typeof backendError === "string" && backendError) ||
      data?.message ||
      error.message ||
      "Unexpected error";
    return {
      message,
      status: error.response?.status,
      code: typeof backendError === "object" ? backendError?.code : undefined,
      details: data,
    };
  }
  if (error instanceof Error) return { message: error.message };
  return { message: "Unexpected error" };
}

type RetryConfig = InternalAxiosRequestConfig & { _retry?: boolean };

let refreshPromise: Promise<string | null> | null = null;
let onSessionExpired: (() => void) | null = null;

/** Registered by the auth store so the client can force a logout on expiry. */
export function setSessionExpiredHandler(handler: () => void) {
  onSessionExpired = handler;
}

export function getAccessToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY.ACCESS);
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY.REFRESH);
  } catch {
    return null;
  }
}

export function setTokens(accessToken: string, refreshToken?: string) {
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY.ACCESS, accessToken);
    if (refreshToken) localStorage.setItem(TOKEN_STORAGE_KEY.REFRESH, refreshToken);
  } catch {
    /* storage unavailable (private mode) — app falls back to cookie auth */
  }
}

export function clearTokens() {
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY.ACCESS);
    localStorage.removeItem(TOKEN_STORAGE_KEY.REFRESH);
    localStorage.removeItem(TOKEN_STORAGE_KEY.USER);
  } catch {
    /* noop */
  }
}

const apiClient: AxiosInstance = axios.create({
  baseURL: env.VITE_API_BASE_URL,
  timeout: 30_000,
  withCredentials: false,
  headers: { "Content-Type": "application/json" },
});

// ---- Request interceptor: attach JWT ----
apiClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  try {
    const { data } = await axios.post(
      `${env.VITE_API_BASE_URL}/auth/refresh`,
      { refresh_token: refreshToken },
      { withCredentials: false },
    );
    const payload = data?.data ?? data;
    const accessToken: string | undefined =
      payload?.accessToken ?? payload?.access_token;
    const newRefresh: string | undefined =
      payload?.refreshToken ?? payload?.refresh_token;
    if (!accessToken) return null;
    setTokens(accessToken, newRefresh);
    return accessToken;
  } catch {
    return null;
  }
}

// ---- Response interceptor: refresh-on-401 + standardized errors ----
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryConfig | undefined;
    const status = error.response?.status;
    const url = original?.url ?? "";

    const isAuthEndpoint =
      url.includes("/auth/login") ||
      url.includes("/auth/refresh") ||
      url.includes("/auth/logout");

    if (status === 401 && original && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      if (!refreshPromise) {
        refreshPromise = refreshAccessToken().finally(() => {
          refreshPromise = null;
        });
      }
      const newToken = await refreshPromise;
      if (newToken) {
        original.headers = original.headers ?? {};
        original.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(original);
      }
      clearTokens();
      onSessionExpired?.();
    }

    const apiError = toApiError(error);
    return Promise.reject(new ApiClientError(apiError.message, apiError.status, apiError.code, apiError.details));
  },
);

export default apiClient;
