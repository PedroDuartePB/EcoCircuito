import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthModal } from "../features/auth/components/AuthModal";
import { ManagementPreviewSection } from "../features/capacity/components/ManagementPreviewSection";
import { DisposalSection } from "../features/registry/components/DisposalSection";
import { CollectionMap } from "../features/search/components/CollectionMap";
import { CollectionPointCard } from "../features/search/components/CollectionPointCard";
import { CollectionPointDetailsModal } from "../features/search/components/CollectionPointDetailsModal";
import { SearchBar } from "../features/search/components/SearchBar";
import { DEMO_COLLECTION_POINTS } from "../features/search/data/demoPoints";
import { searchCollectionPoints } from "../features/search/services/searchService";
import { type PublicCollectionPoint } from "../shared/types/domain";

describe("Etapa 0.5 — Segurança, Privacidade e Acessibilidade", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    window.localStorage.clear();
  });

  it("não exibe percentual numérico de capacidade no card nem no modal de detalhes", () => {
    const nearLimitPoint: PublicCollectionPoint = {
      ...DEMO_COLLECTION_POINTS[1],
      capacityStatus: "NEAR_LIMIT",
    };

    const { rerender } = render(
      <CollectionPointCard
        point={nearLimitPoint}
        isSelected={false}
        onSelect={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    );

    expect(screen.getByText("Próximo do limite")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();

    rerender(<CollectionPointDetailsModal point={nearLimitPoint} onClose={vi.fn()} />);
    expect(screen.getByText(/Próximo do limite de armazenamento/i)).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it("gestão pública não permite alterar capacidade operacional", () => {
    render(<ManagementPreviewSection onOpenAuth={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Livre \(50%\)/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quase cheio/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Lotado/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Entrar \/ Criar conta/i })).toBeInTheDocument();
  });

  it("geolocalização não injeta texto 'Sua localização atual' no filtro manual", async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: -7.15,
          longitude: -34.84,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });

    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition },
      configurable: true,
    });

    const onLocateUser = vi.fn();
    const user = userEvent.setup();

    render(
      <SearchBar
        locationQuery="Rio Tinto"
        materialId="all"
        radiusKm={30}
        materials={[]}
        userCoords={null}
        activeRegion={null}
        onSearch={vi.fn()}
        onSelectRegionPreset={vi.fn()}
        onLocateUser={onLocateUser}
        onClearLocation={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: /Usar sua localização atual/i }));
    await user.click(screen.getByRole("button", { name: /Permitir localização/i }));

    expect(onLocateUser).toHaveBeenCalledWith({ latitude: -7.15, longitude: -34.84 });
    const input = screen.getByLabelText(/Cidade ou bairro/i) as HTMLInputElement;
    expect(input.value).toBe("");
  });

  it("busca pública sempre consulta API real sem fallback silencioso para mocks mesmo com VITE_DATA_MODE=demo", async () => {
    vi.stubEnv("VITE_DATA_MODE", "demo");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          center: {
            latitude: -6.81136,
            longitude: -35.07543,
            label: "Rio Tinto, PB",
            is_default_region: true,
          },
          radius_km: 30,
          total: 1,
          page: 1,
          page_size: 20,
          items: [
            {
              id: "pt-rt-1",
              name: "EcoPonto Centro Rio Tinto",
              address: "Rua da Matriz, 100",
              neighborhood: "Centro",
              city: "Rio Tinto",
              state: "PB",
              latitude: -6.81136,
              longitude: -35.07543,
              has_coordinates: true,
              distance_meters: 120.0,
              distance_km: 0.12,
              opening_hours: "08h-17h",
              receiving_cost: "FREE",
              receiving_cost_details: null,
              capacity_status: "AVAILABLE",
              accepted_materials: [],
              verified: true,
              verified_at: "2026-12-03T01:00:00Z",
              updated_at: "2026-12-03T01:00:00Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const results = await searchCollectionPoints(
      {
        locationQuery: "Rio Tinto",
        materialType: "all",
        radiusKm: 30,
        onlyAvailable: true,
        onlyFree: true,
      },
      null
    );

    expect(results).toHaveLength(1);
    expect(results[0].city).toBe("Rio Tinto");
    expect(results[0].demonstrationOnly).toBe(false);
  });

  it("modal fecha com Escape e preserva atributos de diálogo acessível", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(<CollectionPointDetailsModal point={DEMO_COLLECTION_POINTS[0]} onClose={onClose} />);
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("mapa Leaflet exibe atribuição OpenStreetMap e não interpreta nome/endereço como HTML (anti-XSS)", async () => {
    const xssPoint: PublicCollectionPoint = {
      ...DEMO_COLLECTION_POINTS[0],
      id: "xss-point-1",
      name: '<img src="x" onerror="window.__xss=1" /> Ponto Seguro',
      address: "<script>alert(1)</script> Rua Teste, 10",
    };

    const { container, unmount } = render(
      <CollectionMap points={[xssPoint]} selectedPoint={xssPoint} onSelectPoint={vi.fn()} />
    );

    await waitFor(() => {
      const popup = container.querySelector(".leaflet-popup-content");
      expect(popup).not.toBeNull();
    });

    const popup = container.querySelector(".leaflet-popup-content")!;
    expect(popup.querySelector("img")).toBeNull();
    expect(popup.querySelector("script")).toBeNull();
    expect(popup.textContent).toContain('<img src="x" onerror="window.__xss=1" /> Ponto Seguro');
    expect(popup.textContent).toContain("<script>alert(1)</script> Rua Teste, 10");

    const attribution = container.querySelector(".leaflet-control-attribution");
    expect(attribution).not.toBeNull();
    expect(attribution?.textContent).toContain("OpenStreetMap");

    unmount();
  });

  it("registro de descarte inicia sem consentimentos pré-marcados e não gera protocolo fictício em modo demo", async () => {
    vi.stubEnv("VITE_DATA_MODE", "demo");
    const user = userEvent.setup();

    render(<DisposalSection points={DEMO_COLLECTION_POINTS} />);

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(3);
    for (const box of checkboxes) {
      expect(box).not.toBeChecked();
    }

    await user.click(checkboxes[1]);
    await user.click(checkboxes[2]);
    await user.click(screen.getByRole("button", { name: /Registrar descarte/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Modo demonstração ativo/i);
    });
    expect(screen.queryByText(/ECO-202/i)).not.toBeInTheDocument();
  });

  it("AuthModal unificado não simula login nem permite autocadastro de gestor ou admin", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "HTTP_401",
            message: "E-mail ou senha inválidos.",
          },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    );
    const user = userEvent.setup();
    render(
      <AuthModal
        isOpen={true}
        onClose={vi.fn()}
        onAuthSuccess={vi.fn()}
      />
    );

    expect(screen.queryByText(/Criar conta opcional/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/^E-mail$/i), "gestora@example.org");
    await user.type(screen.getByLabelText(/^Senha$/i), "SenhaSegura123");
    await user.click(screen.getByRole("button", { name: /^Entrar$/i }));

    expect(screen.queryByText(/Login realizado com sucesso/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Criar conta$/i }));
    expect(screen.getByText(/sempre criadas com perfil de cidadão \(CITIZEN\)/i)).toBeInTheDocument();
  });
});
