import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setCsrfToken } from "../api/client";
import { App } from "../app/App";
import { AdminDashboard } from "../features/capacity/components/AdminDashboard";
import { CollectionMap } from "../features/search/components/CollectionMap";
import { CollectionPointDetailsModal } from "../features/search/components/CollectionPointDetailsModal";
import { type PublicCollectionPoint } from "../shared/types/domain";

const MAT_PILHAS = {
  id: "00000000-0000-4000-8000-000000000103",
  slug: "pilhas-baterias",
  name: "Pilhas e baterias",
  default_unit: "KG",
};

const MAT_CEL = {
  id: "00000000-0000-4000-8000-000000000101",
  slug: "celulares-tablets",
  name: "Celulares e tablets",
  default_unit: "UNIT",
};

describe("Fase 3 — Busca Geoespacial em Rio Tinto-PB, Mapa Real e Sugestões de Cidadãos", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    setCsrfToken(null);
    window.localStorage.clear();
  });

  it("homepage inicia centrada em Rio Tinto-PB, consulta /points/search real, ordena por distância e aplica filtros", async () => {
    const searchUrls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ready",
              database: "ok",
              postgis_version: "3.4",
              schemas: ["auth", "location", "shared"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: "HTTP_401", message: "Anônimo" } }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/materials")) {
        return Promise.resolve(
          new Response(JSON.stringify([MAT_CEL, MAT_PILHAS]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/points/search")) {
        searchUrls.push(url);
        const parsed = new URL(url, "http://localhost");
        const matParam = parsed.searchParams.get("material_id");
        const latParam = Number(parsed.searchParams.get("lat"));

        // Se usuário trocou para Mamanguape (-6.8337), retorna ordem por distância a partir de Mamanguape
        const isMamanguape = Math.abs(latParam - -6.8337) < 0.01;
        const items = [
          {
            id: "pt-rt",
            name: "EcoPonto Praça de Rio Tinto",
            address: "Av. Santa Rita, 50",
            neighborhood: "Centro",
            city: "Rio Tinto",
            state: "PB",
            latitude: -6.81136,
            longitude: -35.07543,
            has_coordinates: true,
            distance_meters: isMamanguape ? 5640.0 : 120.0,
            distance_km: isMamanguape ? 5.64 : 0.12,
            opening_hours: "08h às 17h",
            receiving_cost: "FREE",
            receiving_cost_details: null,
            capacity_status: "AVAILABLE",
            accepted_materials: [
              {
                material_id: MAT_PILHAS.id,
                material_name: MAT_PILHAS.name,
                slug: MAT_PILHAS.slug,
                availability: "AVAILABLE",
              },
            ],
            verified: true,
            verified_at: "2026-12-03T01:00:00Z",
            updated_at: "2026-12-03T01:00:00Z",
          },
          {
            id: "pt-mam",
            name: "EcoPonto Mamanguape",
            address: "Rua do Comércio, 20",
            neighborhood: "Centro",
            city: "Mamanguape",
            state: "PB",
            latitude: -6.8337,
            longitude: -35.1213,
            has_coordinates: true,
            distance_meters: isMamanguape ? 200.0 : 5640.0,
            distance_km: isMamanguape ? 0.2 : 5.64,
            opening_hours: "08h às 16h",
            receiving_cost: "FREE",
            receiving_cost_details: null,
            capacity_status: "NEAR_LIMIT",
            accepted_materials: [
              {
                material_id: MAT_CEL.id,
                material_name: MAT_CEL.name,
                slug: MAT_CEL.slug,
                availability: "NEAR_LIMIT",
              },
            ],
            verified: true,
            verified_at: "2026-12-03T01:00:00Z",
            updated_at: "2026-12-03T01:00:00Z",
          },
        ]
          .filter((item) => !matParam || item.accepted_materials.some((m) => m.material_id === matParam))
          .sort((a, b) => a.distance_meters - b.distance_meters);

        return Promise.resolve(
          new Response(
            JSON.stringify({
              center: {
                latitude: latParam,
                longitude: Number(parsed.searchParams.get("lon")),
                label: isMamanguape ? "Mamanguape, PB" : "Rio Tinto, PB",
                is_default_region: !isMamanguape,
              },
              radius_km: Number(parsed.searchParams.get("radius_km") || "30"),
              total: items.length,
              page: 1,
              page_size: 20,
              items,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<App />);

    // Primeira chamada obrigatoriamente usa centro de Rio Tinto (-6.81136, -35.07543) e raio 30
    await waitFor(() => {
      expect(searchUrls.length).toBeGreaterThan(0);
    });
    expect(searchUrls[0]).toContain("lat=-6.81136");
    expect(searchUrls[0]).toContain("lon=-35.07543");
    expect(searchUrls[0]).toContain("radius_km=30");
    expect(
      await screen.findByRole("heading", { name: /EcoPonto Praça de Rio Tinto/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /EcoPonto Mamanguape/i })).toBeInTheDocument();
    expect(screen.queryByText(/EcoPonto Manaíra/i)).not.toBeInTheDocument();

    // Troca região base para Mamanguape e verifica nova consulta com coordenadas de Mamanguape
    await user.click(screen.getByRole("button", { name: /^Mamanguape$/i }));
    await waitFor(() => {
      expect(searchUrls.some((u) => u.includes("lat=-6.8337"))).toBe(true);
    });

    // Filtra por material do catálogo real ("Pilhas e baterias")
    const chipButtons = screen.getAllByRole("button", { name: /Pilhas e baterias/i });
    await user.click(chipButtons[0]);
    await waitFor(() => {
      expect(searchUrls.some((u) => u.includes(`material_id=${MAT_PILHAS.id}`))).toBe(true);
    });
    expect(screen.queryByRole("heading", { name: /EcoPonto Mamanguape/i })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /EcoPonto Praça de Rio Tinto/i })).toBeInTheDocument();
  });

  it("exibe estado vazio honesto e erro de API sem inventar pontos fictícios (nem João Pessoa)", async () => {
    vi.stubEnv("VITE_DATA_MODE", "demo");

    let failSearch = false;
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ status: "ready", database: "ok", postgis_version: "3.4", schemas: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: "HTTP_401", message: "Anônimo" } }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          })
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
        if (failSearch) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ error: { code: "SERVICE_UNAVAILABLE", message: "Falha no PostGIS" } }),
              { status: 503, headers: { "Content-Type": "application/json" } }
            )
          );
        }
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
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<App />);

    expect(
      await screen.findByText(/Nenhum ponto de coleta verificado encontrado nesta região\./i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/EcoPonto Cabo Branco/i)).not.toBeInTheDocument();

    // Testa negação de geolocalização mantendo Rio Tinto
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (_ok: PositionCallback, err?: PositionErrorCallback) => {
          err?.({
            code: 1,
            message: "Permission denied",
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          });
        },
      },
      configurable: true,
    });

    await user.click(screen.getByRole("button", { name: /Usar sua localização atual/i }));
    await user.click(screen.getByRole("button", { name: /Permitir localização/i }));
    expect(
      await screen.findByText(/Mantendo Rio Tinto–PB como referência inicial/i)
    ).toBeInTheDocument();

    // Se API falhar depois, exibe alerta de erro real sem substituir por dados falsos
    failSearch = true;
    await user.click(screen.getByRole("button", { name: /Ampliar o raio/i }));
    expect(await screen.findByText(/Busca indisponível no momento/i)).toBeInTheDocument();
    expect(screen.getByText(/Falha no PostGIS/i)).toBeInTheDocument();
  });

  it("permite ao cidadão enviar sugestão pública de ponto sem login e sem promoção de papel", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ status: "ready", database: "ok", postgis_version: "3.4", schemas: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: "HTTP_401", message: "Anônimo" } }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          })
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
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-sug-123" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/points/suggestions") && init?.method === "POST") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "sug-new-1",
              status: "PENDING",
              proposed_name: "Escola Municipal Rio Tinto",
              proposed_city: "Rio Tinto",
              proposed_state: "PB",
              created_at: "2026-12-03T02:00:00Z",
              message:
                "Sugestão enviada para análise administrativa. O local só aparecerá no mapa após verificação pela equipe.",
            }),
            { status: 201, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<App />);

    const openBtns = await screen.findAllByRole("button", { name: /Sugerir um ponto de coleta/i });
    await user.click(openBtns[0]);

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Nome do local \*/i), "Escola Municipal Rio Tinto");
    await user.type(screen.getByLabelText(/Endereço \*/i), "Rua da Matriz, 200");
    await user.type(screen.getByLabelText(/Bairro \*/i), "Centro");
    await user.click(screen.getByRole("button", { name: /Enviar sugestão para análise/i }));

    expect(await screen.findByText(/Sugestão recebida com sucesso!/i)).toBeInTheDocument();
    expect(screen.getByText(/aguardando moderação/i)).toBeInTheDocument();
    const sugCall = fetchSpy.mock.calls.find(([u]) => String(u).endsWith("/points/suggestions"));
    expect(sugCall).toBeDefined();
    expect((sugCall![1]?.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-sug-123");
  });

  it("AdminDashboard sinaliza ponto sem coordenadas, permite salvar geolocalização e modera sugestões evitando duplicatas", async () => {
    let suggestions = [
      {
        id: "sug-adm-1",
        submitted_by_user_id: null,
        proposed_name: "Praça João Pessoa",
        proposed_address: "Rua Central, 10",
        proposed_neighborhood: "Centro",
        proposed_city: "Rio Tinto",
        proposed_state: "PB",
        location_reference: "Em frente à prefeitura",
        latitude: -6.81136,
        longitude: -35.07543,
        notes: "Aceita pilhas",
        status: "PENDING",
        linked_point_id: null,
        linked_point_name: null,
        admin_review_note: null,
        reviewed_by: null,
        reviewed_at: null,
        created_at: "2026-12-03T02:00:00Z",
        potential_duplicates: [
          {
            point_id: "pt-sem-coord",
            name: "EcoPonto Prefeitura RT",
            address: "Rua Central, 10",
            neighborhood: "Centro",
            city: "Rio Tinto",
            state: "PB",
            publication_status: "VERIFIED",
            distance_meters: null,
          },
        ],
      },
    ];
    let ptLat: number | null = null;
    let ptLon: number | null = null;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-adm-p3" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/managers") || url.endsWith("/admin/requests")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } })
        );
      }
      if (url.endsWith("/admin/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "pt-sem-coord",
                name: "EcoPonto Prefeitura RT",
                address: "Rua Central, 10",
                neighborhood: "Centro",
                city: "Rio Tinto",
                state: "PB",
                latitude: ptLat,
                longitude: ptLon,
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                receiving_cost_details: null,
                publication_status: "VERIFIED",
                capacity_status: "NOT_INFORMED",
                configured_materials_count: 0,
                managers: [],
                verified_at: "2026-12-03T01:00:00Z",
                updated_at: "2026-12-03T01:00:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/suggestions")) {
        return Promise.resolve(
          new Response(JSON.stringify(suggestions), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/points/pt-sem-coord/location") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        ptLat = body.latitude;
        ptLon = body.longitude;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "pt-sem-coord",
              name: "EcoPonto Prefeitura RT",
              address: "Rua Central, 10",
              neighborhood: "Centro",
              city: "Rio Tinto",
              state: "PB",
              latitude: ptLat,
              longitude: ptLon,
              opening_hours: "08h-17h",
              receiving_cost: "FREE",
              receiving_cost_details: null,
              publication_status: "VERIFIED",
              capacity_status: "NOT_INFORMED",
              configured_materials_count: 0,
              managers: [],
              verified_at: "2026-12-03T01:00:00Z",
              updated_at: "2026-12-03T02:10:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/suggestions/sug-adm-1/approve") && init?.method === "POST") {
        suggestions = [{ ...suggestions[0], status: "APPROVED" }];
        return Promise.resolve(
          new Response(JSON.stringify(suggestions[0]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<AdminDashboard />);

    expect(await screen.findByText(/Sem coordenadas \(fora do mapa\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Alerta de possível duplicidade na base/i)).toBeInTheDocument();

    // Admin vincula sugestão duplicada a ponto existente
    await user.click(screen.getByRole("button", { name: /Vincular a este ponto/i }));
    expect(
      await screen.findByText(/Sugestão vinculada a ponto existente sem criar duplicata/i)
    ).toBeInTheDocument();

    // Admin define coordenadas do ponto com confirmação explícita
    await user.click(screen.getByRole("button", { name: /Definir localização/i }));
    await user.type(screen.getByLabelText(/Latitude \(WGS84\)/i), "-6.81136");
    await user.type(screen.getByLabelText(/Longitude \(WGS84\)/i), "-35.07543");
    await user.click(
      screen.getByLabelText(/Confirmo que as coordenadas correspondem ao endereço real/i)
    );
    await user.click(screen.getByRole("button", { name: /Confirmar e salvar localização/i }));

    await waitFor(() => expect(ptLat).toBe(-6.81136));
    expect(screen.queryByText(/Sem coordenadas \(fora do mapa\)/i)).not.toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.some(([u]) => String(u).endsWith("/admin/points/pt-sem-coord/location"))
    ).toBe(true);
  });

  it("CollectionMap e CollectionPointDetailsModal não fabricam marcador nem rota GPS quando ponto não possui coordenadas", () => {
    const noCoordsPoint: PublicCollectionPoint = {
      id: "pt-nocoord",
      name: "EcoPonto Sem GPS",
      address: "Rua Sem Número, 1",
      neighborhood: "Centro",
      city: "Rio Tinto",
      state: "PB",
      latitude: null,
      longitude: null,
      hasCoordinates: false,
      operatingHours: { weekdays: "08h-17h" },
      acceptedMaterials: [],
      rejectedMaterials: [],
      servicesOffered: [],
      capacityStatus: "NOT_INFORMED",
      verified: true,
      receivingCost: "NOT_INFORMED",
      receivingConditions: "Não informado",
      updatedAt: "2026-12-03",
    };

    const { container } = render(
      <>
        <CollectionMap points={[noCoordsPoint]} selectedPoint={null} onSelectPoint={vi.fn()} />
        <CollectionPointDetailsModal point={noCoordsPoint} onClose={vi.fn()} />
      </>
    );

    expect(container.querySelectorAll(".custom-leaflet-marker")).toHaveLength(0);
    expect(
      screen.getByText(/Coordenadas geográficas ainda não confirmadas para rota externa/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Ver rota no mapa/i })).not.toBeInTheDocument();
  });

  it("busca vazia em Rio Tinto exibe 'Buscar pontos em João Pessoa' e 'Ampliar o raio', preservando filtros e privacidade", async () => {
    const searchUrls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ status: "ready", database: "ok", postgis_version: "3.4", schemas: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: "HTTP_401", message: "Anônimo" } }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/materials")) {
        return Promise.resolve(
          new Response(JSON.stringify([MAT_PILHAS]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/points/search")) {
        searchUrls.push(url);
        const parsed = new URL(url, "http://localhost");
        const lat = Number(parsed.searchParams.get("lat"));
        const lon = Number(parsed.searchParams.get("lon"));
        const isJp = Math.abs(lat - -7.1151) < 0.001 && Math.abs(lon - -34.8611) < 0.001;

        return Promise.resolve(
          new Response(
            JSON.stringify({
              center: {
                latitude: lat,
                longitude: lon,
                label: isJp ? "João Pessoa, PB" : "Rio Tinto, PB",
                is_default_region: !isJp,
              },
              radius_km: Number(parsed.searchParams.get("radius_km") || "30"),
              total: isJp ? 1 : 0,
              page: 1,
              page_size: 20,
              items: isJp
                ? [
                    {
                      id: "pt-jp-real",
                      name: "EcoPonto Epitácio Real",
                      address: "Av. Epitácio Pessoa, 1200",
                      neighborhood: "Tambauzinho",
                      city: "João Pessoa",
                      state: "PB",
                      latitude: -7.118,
                      longitude: -34.859,
                      has_coordinates: true,
                      distance_meters: 410.0,
                      distance_km: 0.41,
                      opening_hours: "08h às 17h",
                      receiving_cost: "FREE",
                      receiving_cost_details: null,
                      capacity_status: "AVAILABLE",
                      accepted_materials: [
                        {
                          material_id: MAT_PILHAS.id,
                          material_name: MAT_PILHAS.name,
                          slug: MAT_PILHAS.slug,
                          availability: "AVAILABLE",
                        },
                      ],
                      verified: true,
                      verified_at: "2026-12-03T01:00:00Z",
                      updated_at: "2026-12-03T01:00:00Z",
                    },
                  ]
                : [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<App />);

    expect(
      await screen.findByText(
        /Nenhum ponto de coleta verificado encontrado nesta região\. Você pode ampliar a busca ou procurar em João Pessoa\./i
      )
    ).toBeInTheDocument();

    // Aplica filtro de material e espaço disponível ainda com resultado vazio
    const chipButtons = screen.getAllByRole("button", { name: /Pilhas e baterias/i });
    await user.click(chipButtons[0]);
    await user.click(screen.getByRole("button", { name: /Apenas com espaço disponível/i }));

    const jpButton = await screen.findByRole("button", { name: /Buscar pontos em João Pessoa/i });
    const expandButton = screen.getByRole("button", { name: /Ampliar o raio/i });
    expect(jpButton).toBeInTheDocument();
    expect(expandButton).toBeInTheDocument();

    // Clica em "Buscar pontos em João Pessoa" e valida troca explícita preservando filtros
    await user.click(jpButton);

    await waitFor(() => {
      expect(
        searchUrls.some(
          (u) =>
            u.includes("lat=-7.1151") &&
            u.includes("lon=-34.8611") &&
            u.includes(`material_id=${MAT_PILHAS.id}`) &&
            u.includes("only_available=true")
        )
      ).toBe(true);
    });
    expect(
      await screen.findByRole("heading", { name: /EcoPonto Epitácio Real/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it("botão 'Ampliar o raio' mantém a cidade selecionada, avança 5→15→30→50→100 km e bloqueia acima de 100 km", async () => {
    const requestedRadiiAndCoords: Array<{ lat: string | null; lon: string | null; radius: string | null }> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ status: "ready", database: "ok", postgis_version: "3.4", schemas: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: "HTTP_401", message: "Anônimo" } }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          })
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
        const parsed = new URL(url, "http://localhost");
        requestedRadiiAndCoords.push({
          lat: parsed.searchParams.get("lat"),
          lon: parsed.searchParams.get("lon"),
          radius: parsed.searchParams.get("radius_km"),
        });
        return Promise.resolve(
          new Response(
            JSON.stringify({
              center: {
                latitude: Number(parsed.searchParams.get("lat")),
                longitude: Number(parsed.searchParams.get("lon")),
                label: "Rio Tinto, PB",
                is_default_region: true,
              },
              radius_km: Number(parsed.searchParams.get("radius_km") || "30"),
              total: 0,
              page: 1,
              page_size: 20,
              items: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(requestedRadiiAndCoords.length).toBeGreaterThan(0);
    });

    // Reduz inicialmente para 5 km para validar progressão completa 5 -> 15 -> 30 -> 50 -> 100
    const radiusSelect = screen.getByLabelText(/Filtrar por raio de distância/i);
    await user.selectOptions(radiusSelect, "5");
    await waitFor(() => {
      expect(requestedRadiiAndCoords.at(-1)?.radius).toBe("5");
    });

    for (const expectedNext of ["15", "30", "50", "100"]) {
      const expandBtn = await screen.findByRole("button", {
        name: new RegExp(`Ampliar o raio \\(para ${expectedNext} km\\)`, "i"),
      });
      await user.click(expandBtn);
      await waitFor(() => {
        expect(requestedRadiiAndCoords.at(-1)?.radius).toBe(expectedNext);
      });
      // Cidade selecionada (Rio Tinto) permanece inalterada em todas as ampliações
      expect(requestedRadiiAndCoords.at(-1)?.lat).toBe("-6.81136");
      expect(requestedRadiiAndCoords.at(-1)?.lon).toBe("-35.07543");
    }

    // Em 100 km, botão fica desabilitado, nunca ultrapassa 100 e mensagem clara informa ausência de resultados
    const maxedBtn = await screen.findByRole("button", {
      name: /Ampliar o raio \(máximo 100 km atingido\)/i,
    });
    expect(maxedBtn).toBeDisabled();
    expect(
      screen.getByText(/O raio máximo de 100 km já foi atingido para esta localização sem pontos verificados/i)
    ).toBeInTheDocument();
    expect(requestedRadiiAndCoords.every((r) => Number(r.radius) <= 100)).toBe(true);
  });

  it("AdminDashboard exibe carregamento, feedback acessível de sucesso, coordenadas atualizadas e erro preservando inputs", async () => {
    vi.stubEnv("VITE_DEMO_MODE", "false");
    setCsrfToken("csrf-adm-loc");

    let currentLat = -8.084074;
    let currentLon = -34.987792;
    let patchRequests = 0;
    let failNextSave = false;
    const pendingPatch: { resolve: ((value: Response) => void) | null } = { resolve: null };

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-adm-loc" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/managers") || url.endsWith("/admin/requests") || url.endsWith("/admin/suggestions")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } })
        );
      }
      if (url.endsWith("/admin/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "pt-recife-jp",
                name: "EcoPonto Guararapes Teste",
                address: "Rua Teste, 200",
                neighborhood: "Bancários",
                city: "João Pessoa",
                state: "PB",
                latitude: currentLat,
                longitude: currentLon,
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                receiving_cost_details: null,
                publication_status: "VERIFIED",
                capacity_status: "NOT_INFORMED",
                configured_materials_count: 0,
                managers: [],
                verified_at: "2026-12-03T10:00:00Z",
                updated_at: "2026-12-03T10:00:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/points/pt-recife-jp/location") && init?.method === "PATCH") {
        patchRequests += 1;
        if (failNextSave) {
          return Promise.resolve(
            new Response(JSON.stringify({ detail: "Erro simulado de persistência." }), {
              status: 500,
              headers: { "Content-Type": "application/json" },
            })
          );
        }
        const body = JSON.parse(String(init.body));
        currentLat = body.latitude;
        currentLon = body.longitude;
        return new Promise<Response>((resolve) => {
          pendingPatch.resolve = resolve;
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<AdminDashboard />);

    // Exibe coordenadas atuais persistidas no cartão do ponto
    expect(await screen.findByText(/Coordenadas: -8\.08407, -34\.98779/i)).toBeInTheDocument();

    // Abre formulário "Corrigir localização"
    await user.click(screen.getByRole("button", { name: /Corrigir localização/i }));
    const latInput = screen.getByLabelText(/Latitude \(WGS84\)/i) as HTMLInputElement;
    const lonInput = screen.getByLabelText(/Longitude \(WGS84\)/i) as HTMLInputElement;
    const confirmBox = screen.getByLabelText(
      /Confirmo que as coordenadas correspondem ao endereço real/i
    ) as HTMLInputElement;

    // Aceita vírgula decimal PT-BR e valida erro antes de confirmar checkbox preservando entradas
    await user.clear(latInput);
    await user.type(latInput, "-7,1430");
    await user.clear(lonInput);
    await user.type(lonInput, "-34,8430");
    await user.click(screen.getByRole("button", { name: /Confirmar e salvar localização/i }));

    const alertBox = await screen.findByRole("alert");
    expect(alertBox).toHaveTextContent(
      /Não foi possível atualizar a localização\. Verifique os dados e tente novamente\./i
    );
    expect(alertBox).toHaveAttribute("aria-live", "assertive");
    expect(latInput.value).toBe("-7,1430");
    expect(lonInput.value).toBe("-34,8430");
    expect(screen.queryByText(/Localização atualizada com sucesso\./i)).not.toBeInTheDocument();

    // Marca confirmação e dispara salvamento assíncrono controlado
    await user.click(confirmBox);
    const submitBtn = screen.getByRole("button", { name: /Confirmar e salvar localização/i });
    await user.click(submitBtn);

    // Durante salvamento: texto acessível "Salvando localização..." e botão desabilitado evitam duplicidade
    expect(submitBtn).toBeDisabled();
    expect(screen.getAllByText(/Salvando localização\.\.\./i).length).toBeGreaterThanOrEqual(1);
    await user.click(submitBtn);
    expect(patchRequests).toBe(1);

    // Conclui resposta do backend
    pendingPatch.resolve?.(
      new Response(
        JSON.stringify({
          id: "pt-recife-jp",
          name: "EcoPonto Guararapes Teste",
          address: "Rua Teste, 200",
          neighborhood: "Bancários",
          city: "João Pessoa",
          state: "PB",
          latitude: currentLat,
          longitude: currentLon,
          opening_hours: "08h-17h",
          receiving_cost: "FREE",
          receiving_cost_details: null,
          publication_status: "VERIFIED",
          capacity_status: "NOT_INFORMED",
          configured_materials_count: 0,
          managers: [],
          verified_at: "2026-12-03T10:00:00Z",
          updated_at: "2026-12-03T14:40:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const okSpan = await screen.findByText(/Localização atualizada com sucesso\./i);
    const okBanner = okSpan.closest('[role="status"]');
    expect(okBanner).not.toBeNull();
    expect(okBanner).toHaveAttribute("aria-live", "polite");
    expect(await screen.findByText(/Coordenadas: -7\.14300, -34\.84300/i)).toBeInTheDocument();

    // Em erro do servidor, inputs são preservados e nenhuma mensagem de sucesso é exibida
    failNextSave = true;
    await user.click(screen.getByRole("button", { name: /Corrigir localização/i }));
    const latRetry = screen.getByLabelText(/Latitude \(WGS84\)/i) as HTMLInputElement;
    const lonRetry = screen.getByLabelText(/Longitude \(WGS84\)/i) as HTMLInputElement;
    await user.clear(latRetry);
    await user.type(latRetry, "-7.1450");
    await user.clear(lonRetry);
    await user.type(lonRetry, "-34.8450");
    await user.click(
      screen.getByLabelText(/Confirmo que as coordenadas correspondem ao endereço real/i)
    );
    await user.click(screen.getByRole("button", { name: /Confirmar e salvar localização/i }));

    const failAlert = await screen.findByRole("alert");
    expect(failAlert).toHaveTextContent(
      /Não foi possível atualizar a localização\. Verifique os dados e tente novamente\./i
    );
    expect(latRetry.value).toBe("-7.1450");
    expect(lonRetry.value).toBe("-34.8450");
  });

  it("retornar de /admin para / revalida /points/search em SPA exibindo ponto VERIFIED realocado e ocultando DRAFT", async () => {
    vi.stubEnv("VITE_DEMO_MODE", "false");
    window.history.pushState({}, "", "/");

    let pointInJoaoPessoa = false;
    const searchCalls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: "ok", mode: "production", database: "ok" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "adm-spa-1",
              email: "admin.teste@example.com",
              display_name: "Admin Teste",
              role: "ADMIN",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-spa" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/materials")) {
        return Promise.resolve(
          new Response(JSON.stringify([MAT_PILHAS]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/points/search")) {
        searchCalls.push(url);
        expect(init?.cache).toBe("no-store");
        const parsed = new URL(url, "http://localhost");
        const queryLat = Number(parsed.searchParams.get("lat"));
        const isJoaoPessoaSearch = Math.abs(queryLat - -7.1151) < 0.05;
        const items =
          pointInJoaoPessoa && isJoaoPessoaSearch
            ? [
                {
                  id: "pt-verified-relocated",
                  name: "EcoPonto Bancários Realocado",
                  address: "Av. Sérgio Guerra, 100",
                  neighborhood: "Bancários",
                  city: "João Pessoa",
                  state: "PB",
                  latitude: -7.143,
                  longitude: -34.843,
                  has_coordinates: true,
                  distance_meters: 3700.0,
                  distance_km: 3.7,
                  operating_hours: "08h-17h",
                  receiving_cost: "FREE",
                  receiving_cost_details: null,
                  capacity_status: "AVAILABLE",
                  accepted_materials: [
                    {
                      material_id: MAT_PILHAS.id,
                      material_name: MAT_PILHAS.name,
                      slug: MAT_PILHAS.slug,
                      availability: "AVAILABLE",
                    },
                  ],
                  verified: true,
                  verified_at: "2026-12-03T10:00:00Z",
                  updated_at: "2026-12-03T14:45:00Z",
                },
              ]
            : [];
        return Promise.resolve(
          new Response(
            JSON.stringify({
              center: {
                latitude: queryLat,
                longitude: Number(parsed.searchParams.get("lon")),
                label: isJoaoPessoaSearch ? "João Pessoa, PB" : "Rio Tinto, PB",
                is_default_region: !isJoaoPessoaSearch,
              },
              radius_km: Number(parsed.searchParams.get("radius_km") || "30"),
              total: items.length,
              page: 1,
              page_size: 20,
              items,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/managers") || url.endsWith("/admin/requests") || url.endsWith("/admin/suggestions")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } })
        );
      }
      if (url.endsWith("/admin/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "pt-verified-relocated",
                name: "EcoPonto Bancários Realocado",
                address: "Av. Sérgio Guerra, 100",
                neighborhood: "Bancários",
                city: "João Pessoa",
                state: "PB",
                latitude: pointInJoaoPessoa ? -7.143 : -8.084074,
                longitude: pointInJoaoPessoa ? -34.843 : -34.987792,
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                receiving_cost_details: null,
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                managers: [],
                verified_at: "2026-12-03T10:00:00Z",
                updated_at: "2026-12-03T14:45:00Z",
              },
              {
                id: "pt-draft-oculto",
                name: "Ponto Draft Oculto Teste",
                address: "Rua Secreta, 10",
                neighborhood: "Bancários",
                city: "João Pessoa",
                state: "PB",
                latitude: -7.143,
                longitude: -34.843,
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                receiving_cost_details: null,
                publication_status: "DRAFT",
                capacity_status: "NOT_INFORMED",
                configured_materials_count: 0,
                managers: [],
                verified_at: null,
                updated_at: "2026-12-03T14:45:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/points/pt-verified-relocated/location") && init?.method === "PATCH") {
        pointInJoaoPessoa = true;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "pt-verified-relocated",
              name: "EcoPonto Bancários Realocado",
              address: "Av. Sérgio Guerra, 100",
              neighborhood: "Bancários",
              city: "João Pessoa",
              state: "PB",
              latitude: -7.143,
              longitude: -34.843,
              opening_hours: "08h-17h",
              receiving_cost: "FREE",
              receiving_cost_details: null,
              publication_status: "VERIFIED",
              capacity_status: "AVAILABLE",
              configured_materials_count: 1,
              managers: [],
              verified_at: "2026-12-03T10:00:00Z",
              updated_at: "2026-12-03T14:45:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<App />);

    // Usuário seleciona João Pessoa na tela inicial antes de corrigir coordenadas no admin
    const jpEmptyBtn = await screen.findByRole("button", { name: /Buscar pontos em João Pessoa/i });
    await user.click(jpEmptyBtn);
    await waitFor(() => {
      expect(searchCalls.some((u) => u.includes("lat=-7.1151"))).toBe(true);
    });
    expect(screen.queryByText(/EcoPonto Bancários Realocado/i)).not.toBeInTheDocument();

    // Navega em SPA para /admin e atualiza localização do ponto VERIFIED para Bancários
    const adminLinks = await screen.findAllByRole("link", { name: /Painel Admin/i });
    await user.click(adminLinks[0]);

    const editBtns = await screen.findAllByRole("button", { name: /Corrigir localização/i });
    await user.click(editBtns[0]);
    const latInput = screen.getByLabelText(/Latitude \(WGS84\)/i);
    const lonInput = screen.getByLabelText(/Longitude \(WGS84\)/i);
    await user.clear(latInput);
    await user.type(latInput, "-7.1430");
    await user.clear(lonInput);
    await user.type(lonInput, "-34.8430");
    await user.click(
      screen.getByLabelText(/Confirmo que as coordenadas correspondem ao endereço real/i)
    );
    await user.click(screen.getByRole("button", { name: /Confirmar e salvar localização/i }));
    expect(await screen.findByText(/Localização atualizada com sucesso\./i)).toBeInTheDocument();

    const callsBeforeReturn = searchCalls.length;
    const backLinks = screen.getAllByRole("link", { name: /Voltar ao site público/i });
    await user.click(backLinks[0]);

    // Sem recarregar a página, AppRoutes reexecuta /points/search e exibe o ponto VERIFIED realocado
    await waitFor(() => {
      expect(searchCalls.length).toBeGreaterThan(callsBeforeReturn);
    });
    expect((await screen.findAllByText(/EcoPonto Bancários Realocado/i)).length).toBeGreaterThanOrEqual(
      1
    );
    expect(screen.queryByText(/Ponto Draft Oculto Teste/i)).not.toBeInTheDocument();
  });

  it("AdminDashboard edita horários de 7 dias, valida intervalos inválidos/sobrepostos e mostra feedback acessível + resumo salvo", async () => {
    vi.stubEnv("VITE_DEMO_MODE", "false");
    setCsrfToken("csrf-adm-hrs");

    let savedWeeklyHours: Record<string, { mode: string; intervals: Array<{ start: string; end: string }> }> | null =
      null;
    let savedOpeningHours = "Não informado";
    let failNextHoursSave = false;
    let patchHoursCalls = 0;
    const pendingHoursPatch: { resolve: ((value: Response) => void) | null } = { resolve: null };

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-adm-hrs" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (
        url.endsWith("/admin/managers") ||
        url.endsWith("/admin/requests") ||
        url.endsWith("/admin/suggestions")
      ) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "pt-hours-adm",
                name: "EcoPonto Horários Teste",
                address: "Rua da Paz, 50",
                neighborhood: "Centro",
                city: "Rio Tinto",
                state: "PB",
                latitude: -6.81136,
                longitude: -35.07543,
                opening_hours: savedOpeningHours,
                weekly_hours: savedWeeklyHours,
                receiving_cost: "FREE",
                receiving_cost_details: null,
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                managers: [],
                verified_at: "2026-12-03T10:00:00Z",
                updated_at: "2026-12-03T15:00:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/points/pt-hours-adm/opening-hours") && init?.method === "PATCH") {
        patchHoursCalls += 1;
        if (failNextHoursSave) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ error: { code: "SERVER_ERROR", message: "Falha ao persistir." } }),
              { status: 500, headers: { "Content-Type": "application/json" } }
            )
          );
        }
        const body = JSON.parse(String(init.body));
        savedWeeklyHours = body.weekly_hours;
        savedOpeningHours = "Seg: 08:00–12:00, 13:00–17:00; Sáb: 24h; Dom: Fechado";
        return new Promise<Response>((resolve) => {
          pendingHoursPatch.resolve = resolve;
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<AdminDashboard />);

    // Ponto inicialmente sem horários mostra "Horário não informado"
    expect(await screen.findByText(/Horário não informado/i)).toBeInTheDocument();

    // Abre formulário "Editar horários"
    await user.click(screen.getByRole("button", { name: /Editar horários/i }));

    // Seleciona 2 intervalos na Segunda-feira via controles visuais (sem digitação obrigatória)
    // e testa sobreposição inválida (08:00-13:00 e 12:00-17:00)
    const segModeSelect = screen.getByLabelText(/Modo de funcionamento — Segunda-feira/i);
    await user.selectOptions(segModeSelect, "CUSTOM_2");

    const segStartHour1 = screen.getByLabelText(/Segunda-feira — Hora início 1/i) as HTMLSelectElement;
    const segEndHour1 = screen.getByLabelText(/Segunda-feira — Hora término 1/i) as HTMLSelectElement;
    const segStartHour2 = screen.getByLabelText(/Segunda-feira — Hora início 2/i) as HTMLSelectElement;
    const segEndHour2 = screen.getByLabelText(/Segunda-feira — Hora término 2/i) as HTMLSelectElement;

    await user.selectOptions(segStartHour1, "08");
    await user.selectOptions(segEndHour1, "13");
    await user.selectOptions(segStartHour2, "12");
    await user.selectOptions(segEndHour2, "17");

    await user.click(screen.getByRole("button", { name: /Salvar horários/i }));
    const errBanner = await screen.findByRole("alert");
    expect(errBanner).toHaveTextContent(
      /Não foi possível atualizar os horários\. Verifique os dados e tente novamente\./i
    );
    expect(errBanner).toHaveTextContent(/não podem se sobrepor/i);
    expect(segEndHour1.value).toBe("13");
    expect(patchHoursCalls).toBe(0);

    // Corrige intervalo 1 para 08:00-12:00 e intervalo 2 para 13:00-17:00, testa modo avançado 1-min
    await user.selectOptions(segEndHour1, "12");
    await user.selectOptions(segStartHour2, "13");

    // Prévia semanal ao vivo é exibida antes mesmo de salvar
    expect(screen.getByLabelText(/Prévia do resumo semanal/i)).toHaveTextContent(
      /08:00–12:00, 13:00–17:00/i
    );

    // Ação "Aplicar de segunda a sexta" preenche dias úteis vazios sem perder intervalos
    await user.click(screen.getByRole("button", { name: /Aplicar de segunda a sexta/i }));
    expect(screen.getByLabelText(/Prévia do resumo semanal/i)).toHaveTextContent(
      /Seg a Sex: 08:00–12:00, 13:00–17:00/i
    );

    // Define Sábado 24h e Domingo Fechado
    await user.selectOptions(
      screen.getByLabelText(/Modo de funcionamento — Sábado/i),
      "OPEN_24H"
    );
    await user.selectOptions(
      screen.getByLabelText(/Modo de funcionamento — Domingo/i),
      "CLOSED"
    );

    // Tentar "Copiar horário para outros dias" para dia já preenchido (Terça) exige confirmação explícita
    await user.selectOptions(screen.getByLabelText(/Dia de origem para cópia/i), "saturday");
    await user.click(screen.getByRole("button", { name: /Copiar horário para outros dias/i }));
    expect(screen.getByText(/já possuem horários preenchidos/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Cancelar substituição/i }));

    // Testa opção avançada de 1 minuto (ex.: 17:15 -> 17:20 no término 2 de segunda) e volta para 17:00
    await user.click(screen.getByLabelText(/Modo avançado \(precisão de 1 minuto\)/i));
    const segEndMin2 = screen.getByLabelText(/Segunda-feira — Minuto término 2/i) as HTMLSelectElement;
    await user.selectOptions(segEndMin2, "20");
    expect(segEndMin2.value).toBe("20");
    await user.selectOptions(segEndMin2, "00");

    const saveBtn = screen.getByRole("button", { name: /Salvar horários/i });
    await user.click(saveBtn);

    // Loading state impede clique duplo
    expect(saveBtn).toBeDisabled();
    expect(screen.getAllByText(/Salvando horários\.\.\./i).length).toBeGreaterThanOrEqual(1);
    await user.click(saveBtn);
    expect(patchHoursCalls).toBe(1);

    // Resolve resposta do backend
    pendingHoursPatch.resolve?.(
      new Response(
        JSON.stringify({
          id: "pt-hours-adm",
          name: "EcoPonto Horários Teste",
          address: "Rua da Paz, 50",
          neighborhood: "Centro",
          city: "Rio Tinto",
          state: "PB",
          latitude: -6.81136,
          longitude: -35.07543,
          opening_hours: savedOpeningHours,
          weekly_hours: savedWeeklyHours,
          receiving_cost: "FREE",
          receiving_cost_details: null,
          publication_status: "VERIFIED",
          capacity_status: "AVAILABLE",
          configured_materials_count: 1,
          managers: [],
          verified_at: "2026-12-03T10:00:00Z",
          updated_at: "2026-12-03T15:10:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const okMsg = await screen.findByText(/Horários de funcionamento atualizados com sucesso\./i);
    expect(okMsg.closest('[role="status"]')).toHaveAttribute("aria-live", "polite");
    expect((await screen.findAllByText(/08:00–12:00 e 13:00–17:00/i)).length).toBe(5);
    expect(screen.getAllByText(/Aberto 24 horas/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Fechado/i).length).toBeGreaterThanOrEqual(1);

    // Em falha HTTP do servidor, mostra erro acessível sem falso sucesso e mantém entradas
    failNextHoursSave = true;
    await user.click(screen.getByRole("button", { name: /Editar horários/i }));
    await user.selectOptions(
      screen.getByLabelText(/Modo de funcionamento — Sexta-feira/i),
      "CLOSED"
    );
    await user.click(screen.getByRole("button", { name: /Salvar horários/i }));
    const serverAlert = await screen.findByRole("alert");
    expect(serverAlert).toHaveTextContent(
      /Não foi possível atualizar os horários\. Verifique os dados e tente novamente\./i
    );
  });

  it("homepage, modal de detalhes (inclusive aberto do mapa) e SPA /admin→/ refletem horários sem expor capacidade privada", async () => {
    vi.stubEnv("VITE_DEMO_MODE", "false");
    window.history.pushState({}, "", "/");

    let weeklySchedule: Record<
      string,
      { mode: "NOT_INFORMED" | "CLOSED" | "OPEN_24H" | "CUSTOM"; intervals: Array<{ start: string; end: string }> }
    > | null = null;
    let summaryText = "Não informado";

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: "ok", mode: "production", database: "ok" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "adm-spa-hrs",
              email: "admin.teste@example.com",
              display_name: "Admin Teste",
              role: "ADMIN",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-hrs-pub" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/materials")) {
        return Promise.resolve(
          new Response(JSON.stringify([MAT_PILHAS]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/points/search")) {
        expect(init?.cache).toBe("no-store");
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
              total: 1,
              page: 1,
              page_size: 20,
              items: [
                {
                  id: "pt-rt-hrs",
                  name: "EcoPonto Centro RT",
                  address: "Praça Central, 10",
                  neighborhood: "Centro",
                  city: "Rio Tinto",
                  state: "PB",
                  latitude: -6.81136,
                  longitude: -35.07543,
                  has_coordinates: true,
                  distance_meters: 100.0,
                  distance_km: 0.1,
                  opening_hours: summaryText,
                  weekly_hours: weeklySchedule,
                  receiving_cost: "FREE",
                  receiving_cost_details: null,
                  capacity_status: "AVAILABLE",
                  accepted_materials: [
                    {
                      material_id: MAT_PILHAS.id,
                      material_name: MAT_PILHAS.name,
                      slug: MAT_PILHAS.slug,
                      availability: "AVAILABLE",
                    },
                  ],
                  verified: true,
                  verified_at: "2026-12-03T10:00:00Z",
                  updated_at: "2026-12-03T15:15:00Z",
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (
        url.endsWith("/admin/managers") ||
        url.endsWith("/admin/requests") ||
        url.endsWith("/admin/suggestions")
      ) {
        return Promise.resolve(
          new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } })
        );
      }
      if (url.endsWith("/admin/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "pt-rt-hrs",
                name: "EcoPonto Centro RT",
                address: "Praça Central, 10",
                neighborhood: "Centro",
                city: "Rio Tinto",
                state: "PB",
                latitude: -6.81136,
                longitude: -35.07543,
                opening_hours: summaryText,
                weekly_hours: weeklySchedule,
                receiving_cost: "FREE",
                receiving_cost_details: null,
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                managers: [],
                verified_at: "2026-12-03T10:00:00Z",
                updated_at: "2026-12-03T15:15:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/points/pt-rt-hrs/opening-hours") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        weeklySchedule = body.weekly_hours;
        summaryText = "Seg: 08:00–12:00; Sáb: 24h; Dom: Fechado";
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "pt-rt-hrs",
              name: "EcoPonto Centro RT",
              address: "Praça Central, 10",
              neighborhood: "Centro",
              city: "Rio Tinto",
              state: "PB",
              latitude: -6.81136,
              longitude: -35.07543,
              opening_hours: summaryText,
              weekly_hours: weeklySchedule,
              receiving_cost: "FREE",
              receiving_cost_details: null,
              publication_status: "VERIFIED",
              capacity_status: "AVAILABLE",
              configured_materials_count: 1,
              managers: [],
              verified_at: "2026-12-03T10:00:00Z",
              updated_at: "2026-12-03T15:20:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<App />);

    // Sem horários cadastrados, exibe explicitamente "Horário não informado"
    expect(await screen.findByText(/Horário não informado/i)).toBeInTheDocument();

    // Admin edita os horários do ponto em /admin
    const adminLinks = await screen.findAllByRole("link", { name: /Painel Admin/i });
    await user.click(adminLinks[0]);

    await user.click(await screen.findByRole("button", { name: /Editar horários/i }));
    await user.selectOptions(
      screen.getByLabelText(/Modo de funcionamento — Segunda-feira/i),
      "CUSTOM_1"
    );
    await user.selectOptions(screen.getByLabelText(/Segunda-feira — Hora início 1/i), "08");
    await user.selectOptions(screen.getByLabelText(/Segunda-feira — Hora término 1/i), "12");
    await user.selectOptions(
      screen.getByLabelText(/Modo de funcionamento — Sábado/i),
      "OPEN_24H"
    );
    await user.selectOptions(
      screen.getByLabelText(/Modo de funcionamento — Domingo/i),
      "CLOSED"
    );
    await user.click(screen.getByRole("button", { name: /Salvar horários/i }));
    expect(
      await screen.findByText(/Horários de funcionamento atualizados com sucesso\./i)
    ).toBeInTheDocument();

    // Retorna para / em SPA: cartão exibe resumo atualizado e modal exibe os 7 dias
    await user.click(screen.getAllByRole("link", { name: /Voltar ao site público/i })[0]);
    expect(await screen.findByText(/Seg: 08:00–12:00/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Ver detalhes e rota/i }));
    expect(await screen.findByRole("list", { name: /Horários por dia da semana/i })).toBeInTheDocument();
    expect(screen.getByText("08:00–12:00")).toBeInTheDocument();
    expect(screen.getByText("Aberto 24 horas")).toBeInTheDocument();
    expect(screen.getByText("Fechado")).toBeInTheDocument();
    expect(screen.getByText(/O funcionamento em feriados pode variar/i)).toBeInTheDocument();
    expect(screen.queryByText(/max_capacity|current_volume/i)).not.toBeInTheDocument();
  });

  it("AdminDashboard edita informações cadastrais, alerta inconsistência entre endereço e coordenadas e exibe feedback", async () => {
    vi.stubEnv("VITE_DEMO_MODE", "false");
    setCsrfToken("csrf-adm-info");

    let pointRecord = {
      id: "pt-info-1",
      name: "Residencial dos Guararapes",
      address: "Av. Bernando Vieira de Melo, 100",
      neighborhood: "Piedade",
      city: "Recife",
      state: "PE",
      latitude: -7.143,
      longitude: -34.843,
      opening_hours: "Não informado",
      weekly_hours: null,
      receiving_cost: "NOT_INFORMED",
      receiving_cost_details: null as string | null,
      publication_status: "VERIFIED",
      capacity_status: "AVAILABLE",
      configured_materials_count: 1,
      managers: [],
      verified_at: "2026-12-03T10:00:00Z",
      updated_at: "2026-12-03T15:00:00Z",
    };

    const pendingInfoPatch: { resolve: ((value: Response) => void) | null } = { resolve: null };

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-adm-info" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (
        url.endsWith("/admin/managers") ||
        url.endsWith("/admin/requests") ||
        url.endsWith("/admin/suggestions")
      ) {
        return Promise.resolve(
          new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } })
        );
      }
      if (url.endsWith("/admin/points")) {
        return Promise.resolve(
          new Response(JSON.stringify([pointRecord]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/points/pt-info-1/info") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        pointRecord = {
          ...pointRecord,
          name: body.name,
          address: body.address,
          neighborhood: body.neighborhood,
          city: body.city,
          state: body.state,
          receiving_cost: body.receiving_cost,
          receiving_cost_details: body.receiving_cost_details,
          updated_at: "2026-12-03T15:40:00Z",
        };
        return new Promise<Response>((resolve) => {
          pendingInfoPatch.resolve = resolve;
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<AdminDashboard />);

    // Cartão sinaliza automaticamente incompatibilidade Recife/PE x coordenadas de João Pessoa
    expect(
      await screen.findByText(/referência urbana de Recife\/PE/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Editar informações/i }));
    expect(
      screen.getByText(/Coordenadas atualmente persistidas: -7\.14300, -34\.84300/i)
    ).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Nome do estabelecimento/i) as HTMLInputElement;
    const infoForm = nameInput.closest("form");
    expect(infoForm).not.toBeNull();
    const formScope = within(infoForm as HTMLFormElement);
    const addressInput = formScope.getByLabelText(/Endereço \/ logradouro e número/i) as HTMLInputElement;
    const neighborhoodInput = formScope.getByLabelText(/Bairro/i) as HTMLInputElement;
    const cityInput = formScope.getByLabelText(/Cidade/i) as HTMLInputElement;
    const stateInput = formScope.getByLabelText(/^UF$/i) as HTMLInputElement;

    // Altera para Bancários, João Pessoa-PB e tenta salvar sem confirmar checkbox de consistência -> erro preservando inputs
    await user.clear(nameInput);
    await user.type(nameInput, "EcoPonto Bancários");
    await user.clear(addressInput);
    await user.type(addressInput, "Av. Sérgio Guerra, 500");
    await user.clear(neighborhoodInput);
    await user.type(neighborhoodInput, "Bancários");
    await user.clear(cityInput);
    await user.type(cityInput, "João Pessoa");
    await user.clear(stateInput);
    await user.type(stateInput, "PB");

    await user.click(screen.getByRole("button", { name: /Salvar informações/i }));
    const warnAlert = await screen.findByRole("alert");
    expect(warnAlert).toHaveTextContent(/Não foi possível atualizar as informações\./i);
    expect(nameInput.value).toBe("EcoPonto Bancários");

    // Marca confirmação explícita e envia
    await user.click(screen.getByLabelText(/Confirmo que revisei o endereço alterado/i));
    const saveInfoBtn = screen.getByRole("button", { name: /Salvar informações/i });
    await user.click(saveInfoBtn);

    expect(saveInfoBtn).toBeDisabled();
    expect(screen.getAllByText(/Salvando informações\.\.\./i).length).toBeGreaterThanOrEqual(1);

    pendingInfoPatch.resolve?.(
      new Response(JSON.stringify(pointRecord), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const okBanner = await screen.findByText(/Informações do ponto atualizadas com sucesso\./i);
    expect(okBanner.closest('[role="status"]')).toHaveAttribute("aria-live", "polite");
    expect(await screen.findByText(/EcoPonto Bancários/i)).toBeInTheDocument();
  });

  it("alteração de nome e endereço no /admin atualiza lista pública e modal ao voltar para / em alto contraste", async () => {
    vi.stubEnv("VITE_DEMO_MODE", "false");
    window.history.pushState({}, "", "/");
    document.documentElement.setAttribute("data-contrast", "high");

    let pointName = "Ponto Nome Antigo";
    let pointAddress = "Rua Antiga, 10";
    let pointNeighborhood = "Centro";

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health/ready")) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: "ok", mode: "production", database: "ok" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/auth/me")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "adm-spa-info",
              email: "admin.teste@example.com",
              display_name: "Admin Teste",
              role: "ADMIN",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-spa-info" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/materials")) {
        return Promise.resolve(
          new Response(JSON.stringify([MAT_PILHAS]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/points/search")) {
        expect(init?.cache).toBe("no-store");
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
              total: 1,
              page: 1,
              page_size: 20,
              items: [
                {
                  id: "pt-spa-info",
                  name: pointName,
                  address: pointAddress,
                  neighborhood: pointNeighborhood,
                  city: "Rio Tinto",
                  state: "PB",
                  latitude: -6.81136,
                  longitude: -35.07543,
                  has_coordinates: true,
                  distance_meters: 100.0,
                  distance_km: 0.1,
                  opening_hours: "Seg: 08:00-17:00",
                  weekly_hours: null,
                  receiving_cost: "FREE",
                  receiving_cost_details: null,
                  capacity_status: "AVAILABLE",
                  accepted_materials: [
                    {
                      material_id: MAT_PILHAS.id,
                      material_name: MAT_PILHAS.name,
                      slug: MAT_PILHAS.slug,
                      availability: "AVAILABLE",
                    },
                  ],
                  verified: true,
                  verified_at: "2026-12-03T10:00:00Z",
                  updated_at: "2026-12-03T15:45:00Z",
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (
        url.endsWith("/admin/managers") ||
        url.endsWith("/admin/requests") ||
        url.endsWith("/admin/suggestions")
      ) {
        return Promise.resolve(
          new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } })
        );
      }
      if (url.endsWith("/admin/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "pt-spa-info",
                name: pointName,
                address: pointAddress,
                neighborhood: pointNeighborhood,
                city: "Rio Tinto",
                state: "PB",
                latitude: -6.81136,
                longitude: -35.07543,
                opening_hours: "Seg: 08:00-17:00",
                weekly_hours: null,
                receiving_cost: "FREE",
                receiving_cost_details: null,
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                managers: [],
                verified_at: "2026-12-03T10:00:00Z",
                updated_at: "2026-12-03T15:45:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/points/pt-spa-info/info") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        pointName = body.name;
        pointAddress = body.address;
        pointNeighborhood = body.neighborhood;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "pt-spa-info",
              name: pointName,
              address: pointAddress,
              neighborhood: pointNeighborhood,
              city: "Rio Tinto",
              state: "PB",
              latitude: -6.81136,
              longitude: -35.07543,
              opening_hours: "Seg: 08:00-17:00",
              weekly_hours: null,
              receiving_cost: "FREE",
              receiving_cost_details: null,
              publication_status: "VERIFIED",
              capacity_status: "AVAILABLE",
              configured_materials_count: 1,
              managers: [],
              verified_at: "2026-12-03T10:00:00Z",
              updated_at: "2026-12-03T15:50:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<App />);

    expect((await screen.findAllByText(/Ponto Nome Antigo/i)).length).toBeGreaterThanOrEqual(1);
    await user.click(screen.getAllByRole("button", { name: /Alto contraste/i })[0]);
    expect(document.documentElement.getAttribute("data-contrast")).toBe("high");

    const adminLinks = await screen.findAllByRole("link", { name: /Painel Admin/i });
    await user.click(adminLinks[0]);

    await user.click(await screen.findByRole("button", { name: /Editar informações/i }));
    const nameInput = screen.getByLabelText(/Nome do estabelecimento/i);
    const infoForm = nameInput.closest("form");
    expect(infoForm).not.toBeNull();
    const addrInput = within(infoForm as HTMLFormElement).getByLabelText(
      /Endereço \/ logradouro e número/i
    );
    await user.clear(nameInput);
    await user.type(nameInput, "EcoPonto Praça Nova");
    await user.clear(addrInput);
    await user.type(addrInput, "Praça Getúlio Vargas, 99");
    await user.click(screen.getByLabelText(/Confirmo que revisei o endereço alterado/i));
    await user.click(screen.getByRole("button", { name: /Salvar informações/i }));
    expect(
      await screen.findByText(/Informações do ponto atualizadas com sucesso\./i)
    ).toBeInTheDocument();

    await user.click(screen.getAllByRole("link", { name: /Voltar ao site público/i })[0]);
    expect((await screen.findAllByText(/EcoPonto Praça Nova/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Praça Getúlio Vargas, 99/i)).toBeInTheDocument();
    expect(document.documentElement.getAttribute("data-contrast")).toBe("high");

    await user.click(screen.getByRole("button", { name: /Ver detalhes e rota/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: /EcoPonto Praça Nova/i })).toBeInTheDocument();
  });
});
