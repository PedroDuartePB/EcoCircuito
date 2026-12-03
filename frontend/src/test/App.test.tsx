import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(c1: [number, number, number], c2: [number, number, number]): number {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function parseRgbToken(cssBlock: string, tokenName: string): [number, number, number] {
  const match = cssBlock.match(new RegExp(`${tokenName}:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)\\s*;`));
  if (!match) {
    throw new Error(`Token ${tokenName} não encontrado.`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

describe("App — Etapa 0.5 Integração Frontend + Alto Contraste WCAG", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-contrast");
  });

  it("renderiza página principal, preserva health check da Fase 0 e identifica modo demonstração parcial", async () => {
    vi.stubEnv("VITE_DATA_MODE", "demo");
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ready",
              database: "ok",
              postgis_version: "3.4 USE_GEOS=1",
              schemas: ["auth", "education", "geo", "location", "registry", "shared"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/materials")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/points/search")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              center: {
                latitude: -6.81136,
                longitude: -35.07543,
                label: "Rio Tinto, PB",
                is_default_region: true,
              },
              radius_km: 30,
              total: 0,
              page: 1,
              page_size: 20,
              items: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ error: { code: "HTTP_401", message: "Não autenticado" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })
      );
    });

    render(<App />);

    expect(screen.getByRole("link", { name: /ir para o conteúdo principal/i })).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(
      screen.getByText(/Modo demonstração parcial \(Fases 4–5 simuladas\) — Busca pública e mapa conectados à API real\./i)
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/API pronta \(3\.4 USE_GEOS=1\)/i)).toBeInTheDocument();
    });
  });

  it("alterna alto contraste com data-contrast='high', aria-pressed e classes semânticas no Hero e SearchBar", async () => {
    vi.stubEnv("VITE_DATA_MODE", "demo");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: "SERVICE_UNAVAILABLE", message: "Indisponível" } }),
        { status: 503, headers: { "Content-Type": "application/json" } }
      )
    );

    const user = userEvent.setup();
    render(<App />);

    const toggles = screen.getAllByRole("button", { name: /ativar alto contraste/i });
    expect(toggles[0]).toHaveAttribute("aria-pressed", "false");

    await user.click(toggles[0]);

    expect(document.documentElement).toHaveAttribute("data-contrast", "high");
    expect(window.localStorage.getItem("ecocircuito_high_contrast")).toBe("true");
    expect(
      screen.getByRole("button", { name: /desativar alto contraste/i })
    ).toHaveAttribute("aria-pressed", "true");

    const heroHeading = screen.getByRole("heading", {
      name: /Descarte seu lixo eletrônico do jeito certo\./i,
    });
    expect(heroHeading.className).toContain("text-ink-heading");

    const heroCard = heroHeading.closest("div[class*='from-surface-heroFrom']");
    expect(heroCard).not.toBeNull();

    const searchInput = screen.getByLabelText(/Cidade ou bairro/i);
    expect(searchInput.className).toContain("text-ink-base");
    expect(screen.getByLabelText(/Tipo de item/i).className).toContain("text-ink-base");
  });

  it("tokens de alto contraste em tokens.css atendem WCAG 2.1 AA (>= 4.5:1)", () => {
    const css = readFileSync(resolve(__dirname, "../shared/styles/tokens.css"), "utf-8");
    const highBlockMatch = css.match(/\[data-contrast="high"\]\s*\{([\s\S]*?)\}/);
    expect(highBlockMatch).not.toBeNull();
    const highBlock = highBlockMatch![1];

    const pairs: Array<[string, string, number]> = [
      ["--ink-base", "--surface-page", 4.5],
      ["--ink-heading", "--surface-hero-from", 4.5],
      ["--ink-muted", "--surface-hero-from", 4.5],
      ["--ink-base", "--surface-subtle", 4.5],
      ["--ink-subtle", "--surface-subtle", 4.5],
      ["--ink-accent", "--surface-card", 4.5],
      ["--action-primary-fg", "--action-primary", 4.5],
      ["--action-cta-fg", "--action-cta", 4.5],
      ["--status-ok-fg", "--status-ok-bg", 4.5],
      ["--status-warn-fg", "--status-warn-bg", 4.5],
      ["--status-err-fg", "--status-err-bg", 4.5],
      ["--status-info-fg", "--status-info-bg", 4.5],
    ];

    for (const [fgToken, bgToken, minRatio] of pairs) {
      const ratio = contrastRatio(
        parseRgbToken(highBlock, fgToken),
        parseRgbToken(highBlock, bgToken)
      );
      expect(ratio, `${fgToken} sobre ${bgToken}`).toBeGreaterThanOrEqual(minRatio);
    }
  });
});
