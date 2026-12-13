import { describe, it, expect } from "vitest";
import axios from "axios";
import { toApiError, ApiClientError } from "./api-client";

describe("API error standardization", () => {
  it("extracts message/status from a backend envelope error", () => {
    const axiosError = new axios.AxiosError("Request failed");
    axiosError.response = {
      status: 401,
      data: { success: false, error: { message: "Invalid credentials", code: "INVALID_CREDENTIALS" } },
      statusText: "Unauthorized",
      headers: {},
      config: {},
    } as never;

    const result = toApiError(axiosError);
    expect(result.message).toBe("Invalid credentials");
    expect(result.status).toBe(401);
    expect(result.code).toBe("INVALID_CREDENTIALS");
  });

  it("handles ApiClientError instances", () => {
    const err = new ApiClientError("Boom", 500, "SERVER");
    const result = toApiError(err);
    expect(result.message).toBe("Boom");
    expect(result.status).toBe(500);
  });

  it("falls back to a generic message for unknown errors", () => {
    expect(toApiError(new Error("network down")).message).toBe("network down");
    expect(toApiError("string error").message).toBe("Unexpected error");
  });
});
