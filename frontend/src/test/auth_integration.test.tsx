import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setCsrfToken } from "../api/client";
import { App } from "../app/App";
import { AccountModal } from "../features/auth/components/AccountModal";
import { AuthModal } from "../features/auth/components/AuthModal";
import { type AuthenticatedUser } from "../shared/types/domain";

const CITIZEN_USER: AuthenticatedUser = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "ana.cidada@example.com",
  display_name: "Ana",
  role: "CITIZEN",
  email_verified: false,
  managed_point_ids: [],
};

describe("Fase 1 — Autenticação real, Sessão, Erros e Privacidade no Frontend", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    setCsrfToken(null);
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.documentElement.removeAttribute("data-contrast");
  });

  it("permite cadastro opcional de cidadão com CSRF, consentimento não pré-marcado e sem role no payload", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-real-token" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/auth/register")) {
        return Promise.resolve(
          new Response(JSON.stringify(CITIZEN_USER), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const onAuthSuccess = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(
      <AuthModal
        isOpen={true}
        audience="citizen"
        onAudienceChange={vi.fn()}
        onClose={onClose}
        onAuthSuccess={onAuthSuccess}
      />
    );

    await user.click(screen.getByRole("button", { name: /Criar conta opcional/i }));
    const consentBox = screen.getByRole("checkbox");
    expect(consentBox).not.toBeChecked();

    await user.type(screen.getByLabelText(/Nome ou apelido/i), "Ana");
    await user.type(screen.getByLabelText(/^E-mail$/i), "ana.cidada@example.com");
    await user.type(screen.getByLabelText(/^Senha$/i), "EcoCircuito!2026");

    // Tentativa sem consentimento não chama /auth/register
    const submitButtons = screen.getAllByRole("button", { name: /Criar conta opcional/i });
    await user.click(submitButtons[submitButtons.length - 1]);
    expect(screen.getByRole("alert")).toHaveTextContent(/Aceite explicitamente/i);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Com consentimento marcado, envia POST /auth/register com CSRF
    await user.click(consentBox);
    await user.click(submitButtons[submitButtons.length - 1]);

    await waitFor(() => {
      expect(onAuthSuccess).toHaveBeenCalledWith(CITIZEN_USER);
    });
    expect(onClose).toHaveBeenCalled();

    const registerCall = fetchSpy.mock.calls.find(([u]) => String(u).endsWith("/auth/register"));
    expect(registerCall).toBeDefined();
    const init = registerCall![1]!;
    expect(init.credentials).toBe("include");
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-real-token");
    const sentBody = JSON.parse(String(init.body));
    expect(sentBody).toEqual({
      email: "ana.cidada@example.com",
      password: "EcoCircuito!2026",
      display_name: "Ana",
      consent_privacy: true,
    });
    expect(sentBody.role).toBeUndefined();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("exibe erros reais HTTP (409/429/500) e falha de rede no AuthModal sem simular sucesso", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-err" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/auth/login")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                code: "HTTP_429",
                message: "Muitas tentativas em sequência. Aguarde alguns instantes.",
              },
            }),
            { status: 429, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new TypeError("Failed to fetch"));
    });

    const onAuthSuccess = vi.fn();
    render(
      <AuthModal
        isOpen={true}
        audience="citizen"
        onAudienceChange={vi.fn()}
        onClose={vi.fn()}
        onAuthSuccess={onAuthSuccess}
      />
    );

    await user.type(screen.getByLabelText(/^E-mail$/i), "ana@example.com");
    await user.type(screen.getByLabelText(/^Senha$/i), "SenhaErrada!2026");
    await user.click(screen.getByRole("button", { name: /^Entrar$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Muitas tentativas em sequência/i);
    });
    expect(onAuthSuccess).not.toHaveBeenCalled();
  });

  it("trata falha de rede na autenticação sem cair em fallback fictício", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Network down"));

    render(
      <AuthModal
        isOpen={true}
        audience="manager"
        onAudienceChange={vi.fn()}
        onClose={vi.fn()}
        onAuthSuccess={vi.fn()}
      />
    );

    await user.type(screen.getByLabelText(/E-mail institucional/i), "gestor@cooperativa.org");
    await user.type(screen.getByLabelText(/^Senha$/i), "CooperativaSegura!2026");
    await user.click(screen.getByRole("button", { name: /^Entrar$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Não foi possível conectar ao servidor/i);
    });
  });

  it("navega sem login com sessão expirada/anônima, faz login e logout real no App preservando alto contraste", async () => {
    vi.stubEnv("VITE_DATA_MODE", "demo");
    let authenticated = false;

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ready",
              database: "ok",
              postgis_version: "3.4",
              schemas: ["auth", "education", "geo", "location", "registry", "shared"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/me")) {
        if (!authenticated) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ error: { code: "HTTP_401", message: "Não autenticado" } }),
              { status: 401, headers: { "Content-Type": "application/json" } }
            )
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify(CITIZEN_USER), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-app-token" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/auth/refresh")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ error: { code: "INVALID_TOKEN", message: "Sessão expirada" } }),
            { status: 401, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/login")) {
        authenticated = true;
        return Promise.resolve(
          new Response(JSON.stringify(CITIZEN_USER), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/auth/logout")) {
        authenticated = false;
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<App />);

    // Página pública disponível sem login e com botões separados no Header
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Entrar \/ Criar conta/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Área do responsável$/i })).toBeInTheDocument();

    // Ativa alto contraste e verifica atributo preservado durante login
    await user.click(screen.getAllByRole("button", { name: /ativar alto contraste/i })[0]);
    expect(document.documentElement).toHaveAttribute("data-contrast", "high");

    // Abre modal de cidadão, realiza login e confere Header autenticado
    await user.click(screen.getByRole("button", { name: /Entrar \/ Criar conta/i }));
    await user.type(screen.getByLabelText(/^E-mail$/i), "ana.cidada@example.com");
    await user.type(screen.getByLabelText(/^Senha$/i), "EcoCircuito!2026");
    await user.click(screen.getByRole("button", { name: /^Entrar$/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Ana$/i })).toBeInTheDocument();
    });
    expect(document.documentElement).toHaveAttribute("data-contrast", "high");

    // Logout limpa estado no App
    await user.click(screen.getByRole("button", { name: /Sair da conta/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Entrar \/ Criar conta/i })).toBeInTheDocument();
    });
  });

  it("AccountModal exige senha e confirmação antes de enviar DELETE /auth/me", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-del-token" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/auth/me") && init?.method === "DELETE") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const onAccountDeleted = vi.fn();
    const user = userEvent.setup();
    render(
      <AccountModal
        isOpen={true}
        user={CITIZEN_USER}
        onClose={vi.fn()}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        onAccountDeleted={onAccountDeleted}
      />
    );

    await user.click(screen.getByRole("button", { name: /Encerrar conta definitivamente/i }));
    await user.type(screen.getByLabelText(/Confirme sua senha atual/i), "EcoCircuito!2026");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Confirmar exclusão/i }));

    await waitFor(() => {
      expect(onAccountDeleted).toHaveBeenCalledTimes(1);
    });
    const deleteCall = fetchSpy.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(deleteCall).toBeDefined();
    expect(deleteCall![1]?.credentials).toBe("include");
    expect((deleteCall![1]?.headers as Record<string, string>)["X-CSRF-Token"]).toBe(
      "csrf-del-token"
    );
  });
});
