import apiClient, { ApiClientError, clearTokens, getRefreshToken, setTokens } from "./api-client";
import { env } from "@/utils/env";
import { mockAuthApi } from "./mock-api";
import { mapAuthResponse, mapUser } from "./backend-adapters";
import type {
  ForgotPasswordPayload,
  LoginPayload,
  LoginResponse,
  RegisterPayload,
  User,
} from "@/types";

export const authApi = {
  async login(payload: LoginPayload): Promise<LoginResponse> {
    if (env.VITE_USE_MOCK_API) {
      const result = await mockAuthApi.login(payload);
      setTokens(result.tokens.accessToken, result.tokens.refreshToken);
      return result;
    }
    const { data } = await apiClient.post("/auth/login", payload);
    const result = mapAuthResponse(data);
    if (!result.tokens.accessToken) throw new Error("Unexpected login response");
    setTokens(result.tokens.accessToken, result.tokens.refreshToken);
    return result;
  },

  async register(payload: RegisterPayload): Promise<LoginResponse> {
    if (env.VITE_USE_MOCK_API) {
      const result = await mockAuthApi.register(payload);
      setTokens(result.tokens.accessToken, result.tokens.refreshToken);
      return result;
    }
    const { data } = await apiClient.post("/auth/register", {
      email: payload.email,
      password: payload.password,
      full_name: payload.name,
      department: payload.department,
    });
    const result = mapAuthResponse(data);
    if (!result.tokens.accessToken) throw new Error("Unexpected register response");
    setTokens(result.tokens.accessToken, result.tokens.refreshToken);
    return result;
  },

  async forgotPassword(_payload: ForgotPasswordPayload): Promise<{ sent: boolean }> {
    if (env.VITE_USE_MOCK_API) return mockAuthApi.forgotPassword(_payload);
    throw new ApiClientError(
      "Password reset email is not available yet. Please contact an IT administrator.",
      501,
      "PASSWORD_RESET_UNAVAILABLE",
    );
  },

  async me(): Promise<User> {
    if (env.VITE_USE_MOCK_API) return mockAuthApi.me();
    const { data } = await apiClient.get("/auth/me");
    return mapUser(data);
  },

  async logout(): Promise<void> {
    if (env.VITE_USE_MOCK_API) {
      await mockAuthApi.logout();
      clearTokens();
      return;
    }
    try {
      const refreshToken = getRefreshToken();
      await apiClient.post("/auth/logout", refreshToken ? { refresh_token: refreshToken } : {});
    } finally {
      clearTokens();
    }
  },

  async refresh(): Promise<{ accessToken: string }> {
    if (env.VITE_USE_MOCK_API) return mockAuthApi.refresh();
    const refreshToken = getRefreshToken();
    if (!refreshToken) throw new Error("No refresh token available");
    const { data } = await apiClient.post("/auth/refresh", { refresh_token: refreshToken });
    const result = mapAuthResponse(data);
    if (!result.tokens.accessToken) throw new Error("Unexpected refresh response");
    setTokens(result.tokens.accessToken, result.tokens.refreshToken);
    return { accessToken: result.tokens.accessToken };
  },
};
