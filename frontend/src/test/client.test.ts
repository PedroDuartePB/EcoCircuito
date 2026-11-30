import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError, buildApiUrl, setCsrfToken } from "../api/client";

describe("ApiClient — Segurança, Erros e Prefixos", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setCsrfToken(null);
  });

  it("não duplica o prefixo /api/v1 na construção de URLs", () => {
    expect(buildApiUrl("/health/ready")).toBe("/api/v1/health/ready");
    expect(buildApiUrl("points")).toBe("/api/v1/points");
    expect(buildApiUrl("/api/v1/points")).toBe("/api/v1/points");
  });

  it.each([400, 401, 403, 404, 409, 422, 429, 500])(
    "propaga ApiError sem mascarar falha HTTP %i como sucesso",
    async (statusCode) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: `ERR_${statusCode}`,
              message: `Falha simulada ${statusCode}`,
              request_id: "req_test123",
            },
          }),
          { status: statusCode, headers: { "Content-Type": "application/json" } }
        )
      );

      const client = new ApiClient();
      await expect(client.request("/points")).rejects.toMatchObject({
        name: "ApiError",
        status: statusCode,
        code: `ERR_${statusCode}`,
        message: `Falha simulada ${statusCode}`,
        requestId: "req_test123",
      });
    }
  );

  it("envia credentials=omit em chamadas públicas e credentials=include + X-CSRF-Token em mutações protegidas", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const client = new ApiClient();
    await client.request("/health/ready");
    expect(fetchSpy.mock.calls[0]?.[1]?.credentials).toBe("omit");

    setCsrfToken("csrf-in-memory-token");
    await client.request("/points/1/capacity", {
      method: "PATCH",
      credentials: "include",
      includeCsrf: true,
      body: { current_volume: 10 },
    });

    const secondInit = fetchSpy.mock.calls[1]?.[1];
    expect(secondInit?.credentials).toBe("include");
    expect((secondInit?.headers as Record<string, string>)["X-CSRF-Token"]).toBe(
      "csrf-in-memory-token"
    );
  });

  it("rejeita mutação marcada com includeCsrf quando não há token CSRF em memória", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const client = new ApiClient();

    await expect(
      client.request("/auth/logout", {
        method: "POST",
        credentials: "include",
        includeCsrf: true,
      })
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
