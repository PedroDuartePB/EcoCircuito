import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setCsrfToken } from "../api/client";
import { AppRoutes } from "../app/App";
import { type AuthenticatedUser } from "../shared/types/domain";

const CITIZEN_USER: AuthenticatedUser = {
  id: "u-cit-1",
  email: "cidadao@example.com",
  display_name: "Ana Cidadã",
  role: "CITIZEN",
  email_verified: false,
  managed_point_ids: [],
};

const MANAGER_USER: AuthenticatedUser = {
  id: "u-mgr-1",
  email: "gestor@cooperativa.org",
  display_name: "Carlos Gestor",
  role: "POINT_MANAGER",
  email_verified: true,
  managed_point_ids: ["pt-1"],
};

const ADMIN_USER: AuthenticatedUser = {
  id: "u-adm-1",
  email: "admin@ecocircuito.org",
  display_name: "Admin Geral",
  role: "ADMIN",
  email_verified: true,
  managed_point_ids: [],
};

const POINT_ONE = {
  id: "pt-1",
  name: "EcoPonto Bancários",
  address: "Rua Central, 10",
  neighborhood: "Bancários",
  city: "João Pessoa",
  state: "PB",
  opening_hours: "Seg a Sex, 08h às 17h",
  receiving_cost: "FREE",
  publication_status: "VERIFIED",
  capacity_status: "AVAILABLE",
  configured_materials_count: 1,
  updated_at: "2026-12-03T01:00:00Z",
};

const POINT_TWO = {
  id: "pt-2",
  name: "EcoPonto Manaíra",
  address: "Av. Litorânea, 200",
  neighborhood: "Manaíra",
  city: "João Pessoa",
  state: "PB",
  opening_hours: "Ter a Sáb, 09h às 18h",
  receiving_cost: "FREE",
  publication_status: "VERIFIED",
  capacity_status: "NEAR_LIMIT",
  configured_materials_count: 1,
  updated_at: "2026-12-03T01:00:00Z",
};

const POINT_ONE_DETAILS = {
  point: POINT_ONE,
  capacities: [
    {
      point_id: "pt-1",
      material_id: "mat-cel",
      material_name: "Celulares e tablets",
      unit: "UNIT",
      max_capacity: 100,
      current_volume: 40,
      occupancy_percentage: 40,
      status: "AVAILABLE",
      version: 2,
      updated_by: "u-mgr-1",
      updated_at: "2026-12-03T01:00:00Z",
    },
  ],
  available_materials: [
    {
      id: "mat-cel",
      slug: "celulares-tablets",
      name: "Celulares e tablets",
      default_unit: "UNIT",
    },
    {
      id: "mat-pilhas",
      slug: "pilhas-baterias",
      name: "Pilhas e baterias",
      default_unit: "KG",
    },
  ],
  recent_audits: [],
};

interface MockServerOptions {
  sessionUser?: AuthenticatedUser | null;
  loginUserOverride?: AuthenticatedUser;
  meErrorStatus?: number | null;
  managerPoints?: unknown[];
  managerRequests?: unknown[];
  directoryPoints?: unknown[];
  adminPoints?: unknown[];
  adminManagers?: unknown[];
  adminRequests?: unknown[];
  onPatchCapacity?: (body: unknown) => void;
  onNewPointRequest?: (body: unknown) => void;
  onLinkRequest?: (body: unknown) => void;
  onApproveRequest?: (requestId: string, body: unknown) => void;
  onRejectRequest?: (requestId: string, body: unknown) => void;
}

function installApiMock(options: MockServerOptions = {}) {
  let currentSession = options.sessionUser ?? null;
  let meErrorStatus = options.meErrorStatus ?? null;
  const managerPoints = options.managerPoints ?? [POINT_ONE];
  const managerRequests = [...(options.managerRequests ?? [])];
  const adminRequests = [...(options.adminRequests ?? [])];

  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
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

    if (url.includes("/public/points")) {
      return Promise.resolve(
        new Response(JSON.stringify([]), {
          status: 200,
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

    if (url.endsWith("/admin/suggestions")) {
      return Promise.resolve(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.endsWith("/auth/me")) {
      if (meErrorStatus) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: `HTTP_${meErrorStatus}`, message: "Serviço indisponível" },
            }),
            { status: meErrorStatus, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (!currentSession) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ error: { code: "HTTP_401", message: "Não autenticado" } }),
            { status: 401, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(currentSession), {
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

    if (url.endsWith("/auth/csrf")) {
      return Promise.resolve(
        new Response(JSON.stringify({ csrf_token: "csrf-route-token" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.endsWith("/auth/login")) {
      currentSession = options.loginUserOverride ?? MANAGER_USER;
      meErrorStatus = null;
      return Promise.resolve(
        new Response(JSON.stringify(currentSession), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.endsWith("/auth/logout")) {
      currentSession = null;
      return Promise.resolve(new Response(null, { status: 204 }));
    }

    if (url.endsWith("/manager/points")) {
      return Promise.resolve(
        new Response(JSON.stringify(managerPoints), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.includes("/manager/points/directory")) {
      return Promise.resolve(
        new Response(
          JSON.stringify(
            options.directoryPoints ?? [
              {
                id: POINT_TWO.id,
                name: POINT_TWO.name,
                address: POINT_TWO.address,
                neighborhood: POINT_TWO.neighborhood,
                city: POINT_TWO.city,
                state: POINT_TWO.state,
                opening_hours: POINT_TWO.opening_hours,
                publication_status: POINT_TWO.publication_status,
                already_assigned: false,
                has_pending_request: false,
              },
            ]
          ),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }

    if (url.endsWith("/manager/requests") && (!init?.method || init.method === "GET")) {
      return Promise.resolve(
        new Response(JSON.stringify(managerRequests), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.endsWith("/manager/requests/new-point") && init?.method === "POST") {
      const parsed = JSON.parse(String(init.body));
      options.onNewPointRequest?.(parsed);
      const created = {
        id: "req-new-1",
        request_type: "NEW_POINT",
        status: "PENDING",
        target_point_id: null,
        target_point: null,
        proposed_name: parsed.name,
        proposed_address: parsed.address,
        proposed_neighborhood: parsed.neighborhood,
        proposed_city: parsed.city,
        proposed_state: parsed.state,
        proposed_latitude: parsed.latitude,
        proposed_longitude: parsed.longitude,
        proposed_opening_hours: parsed.opening_hours,
        proposed_receiving_cost: parsed.receiving_cost,
        proposed_receiving_cost_details: parsed.receiving_cost_details,
        request_notes: parsed.request_notes,
        review_note: null,
        created_at: "2026-12-03T02:00:00Z",
        reviewed_at: null,
      };
      managerRequests.unshift(created);
      return Promise.resolve(
        new Response(JSON.stringify(created), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.endsWith("/manager/requests/link-existing") && init?.method === "POST") {
      const parsed = JSON.parse(String(init.body));
      options.onLinkRequest?.(parsed);
      const created = {
        id: "req-link-1",
        request_type: "LINK_EXISTING",
        status: "PENDING",
        target_point_id: parsed.point_id,
        target_point: {
          id: POINT_TWO.id,
          name: POINT_TWO.name,
          address: POINT_TWO.address,
          neighborhood: POINT_TWO.neighborhood,
          city: POINT_TWO.city,
          state: POINT_TWO.state,
          publication_status: POINT_TWO.publication_status,
        },
        proposed_name: null,
        proposed_address: null,
        proposed_neighborhood: null,
        proposed_city: null,
        proposed_state: null,
        proposed_latitude: null,
        proposed_longitude: null,
        proposed_opening_hours: null,
        proposed_receiving_cost: null,
        proposed_receiving_cost_details: null,
        request_notes: parsed.request_notes,
        review_note: null,
        created_at: "2026-12-03T02:01:00Z",
        reviewed_at: null,
      };
      managerRequests.unshift(created);
      return Promise.resolve(
        new Response(JSON.stringify(created), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.endsWith("/manager/points/pt-1/capacity")) {
      return Promise.resolve(
        new Response(JSON.stringify(POINT_ONE_DETAILS), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.endsWith("/manager/points/pt-2/capacity")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            point: POINT_TWO,
            capacities: [],
            available_materials: POINT_ONE_DETAILS.available_materials,
            recent_audits: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }

    if (url.endsWith("/points/pt-1/capacity") && init?.method === "PATCH") {
      const parsed = JSON.parse(String(init.body));
      options.onPatchCapacity?.(parsed);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            ...POINT_ONE_DETAILS.capacities[0],
            current_volume: parsed.current_volume,
            occupancy_percentage: 85,
            status: "NEAR_LIMIT",
            version: 3,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }

    if (url.endsWith("/admin/points")) {
      return Promise.resolve(
        new Response(JSON.stringify(options.adminPoints ?? []), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.endsWith("/admin/managers")) {
      return Promise.resolve(
        new Response(JSON.stringify(options.adminManagers ?? []), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.includes("/admin/requests") && (!init?.method || init.method === "GET")) {
      return Promise.resolve(
        new Response(JSON.stringify(adminRequests), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.includes("/admin/requests/") && url.endsWith("/approve") && init?.method === "POST") {
      const reqId = url.split("/admin/requests/")[1].replace("/approve", "");
      const parsed = JSON.parse(String(init.body));
      options.onApproveRequest?.(reqId, parsed);
      const target = adminRequests.find((r) => (r as { id: string }).id === reqId) as
        | Record<string, unknown>
        | undefined;
      if (target) {
        target.status = "APPROVED";
        target.review_note = parsed.review_note;
      }
      return Promise.resolve(
        new Response(
          JSON.stringify(
            target ?? {
              id: reqId,
              request_type: "NEW_POINT",
              status: "APPROVED",
              target_point_id: "pt-created",
              target_point: {
                id: "pt-created",
                name: "EcoPonto Proposto",
                address: "Rua Nova, 10",
                neighborhood: "Centro",
                city: "João Pessoa",
                state: "PB",
                publication_status: "DRAFT",
              },
              review_note: parsed.review_note,
              created_at: "2026-12-03T02:00:00Z",
              reviewed_at: "2026-12-03T02:05:00Z",
            }
          ),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }

    if (url.includes("/admin/requests/") && url.endsWith("/reject") && init?.method === "POST") {
      const reqId = url.split("/admin/requests/")[1].replace("/reject", "");
      const parsed = JSON.parse(String(init.body));
      options.onRejectRequest?.(reqId, parsed);
      const target = adminRequests.find((r) => (r as { id: string }).id === reqId) as
        | Record<string, unknown>
        | undefined;
      if (target) {
        target.status = "REJECTED";
        target.review_note = parsed.review_note;
      }
      return Promise.resolve(
        new Response(
          JSON.stringify(
            target ?? {
              id: reqId,
              request_type: "LINK_EXISTING",
              status: "REJECTED",
              review_note: parsed.review_note,
              created_at: "2026-12-03T02:00:00Z",
              reviewed_at: "2026-12-03T02:05:00Z",
            }
          ),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }

    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  });

  return {
    fetchSpy,
    setMeErrorStatus: (status: number | null) => {
      meErrorStatus = status;
    },
  };
}

describe("Fase 2 — Login Unificado, Rotas Separadas e Solicitações Gestor/Admin", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    setCsrfToken(null);
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.documentElement.removeAttribute("data-contrast");
  });

  it("Header tem acesso único 'Entrar / Criar conta' e login redireciona POINT_MANAGER para /gestor via /auth/me", async () => {
    installApiMock({ sessionUser: null, loginUserOverride: MANAGER_USER });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const loginBtns = await screen.findAllByRole("button", { name: /Entrar \/ Criar conta/i });
    expect(loginBtns.length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole("button", { name: /^Área do responsável$/i })).not.toBeInTheDocument();

    await user.click(loginBtns[0]);
    await user.type(screen.getByLabelText(/^E-mail$/i), "gestor@cooperativa.org");
    await user.type(screen.getByLabelText(/^Senha$/i), "SenhaSegura!2026");
    await user.click(screen.getByRole("button", { name: /^Entrar$/i }));

    expect(
      await screen.findByRole("heading", { name: /Gestão de Capacidade dos Seus Pontos/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/Objetivos de Desenvolvimento Sustentável/i)).not.toBeInTheDocument();
  });

  it("login unificado redireciona ADMIN para /admin", async () => {
    installApiMock({ sessionUser: null, loginUserOverride: ADMIN_USER });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const loginBtns = await screen.findAllByRole("button", { name: /Entrar \/ Criar conta/i });
    await user.click(loginBtns[0]);
    await user.type(screen.getByLabelText(/^E-mail$/i), "admin@ecocircuito.org");
    await user.type(screen.getByLabelText(/^Senha$/i), "AdminSegura!2026");
    await user.click(screen.getByRole("button", { name: /^Entrar$/i }));

    expect(
      await screen.findByRole("heading", { name: /^Painel Administrativo$/i })
    ).toBeInTheDocument();
  });

  it("homepage pública permanece pura para POINT_MANAGER e ADMIN autenticados e navega pelos botões do Header", async () => {
    installApiMock({ sessionUser: MANAGER_USER });
    const user = userEvent.setup();

    const mgrRender = render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const headerLink = await screen.findAllByRole("link", { name: /Ver local de gestão/i });
    expect(headerLink[0]).toHaveAttribute("href", "/gestor");
    expect(screen.queryByText(/Gestão de Capacidade dos Seus Pontos/i)).not.toBeInTheDocument();
    await user.click(headerLink[0]);
    expect(
      await screen.findByRole("heading", { name: /Gestão de Capacidade dos Seus Pontos/i })
    ).toBeInTheDocument();
    mgrRender.unmount();

    installApiMock({ sessionUser: ADMIN_USER });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    const adminLinks = await screen.findAllByRole("link", { name: /Painel administrativo/i });
    expect(adminLinks[0]).toHaveAttribute("href", "/admin");
    await user.click(adminLinks[0]);
    expect(
      await screen.findByRole("heading", { name: /^Painel Administrativo$/i })
    ).toBeInTheDocument();
  });

  it("Header não exibe atalhos de gestão para CITIZEN", async () => {
    installApiMock({ sessionUser: CITIZEN_USER });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Ana Cidadã/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole("link", { name: /Ver local de gestão/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Painel administrativo/i })).not.toBeInTheDocument();
  });

  it("acesso direto a /gestor sem pontos mostra botões de cadastro/vínculo e permite submeter solicitações reais", async () => {
    const newPointSpy = vi.fn();
    const linkSpy = vi.fn();
    installApiMock({
      sessionUser: MANAGER_USER,
      managerPoints: [],
      managerRequests: [
        {
          id: "req-rej-1",
          request_type: "LINK_EXISTING",
          status: "REJECTED",
          target_point_id: "pt-x",
          target_point: {
            id: "pt-x",
            name: "EcoPonto Antigo",
            address: "Rua X, 1",
            neighborhood: "Centro",
            city: "João Pessoa",
            state: "PB",
            publication_status: "VERIFIED",
          },
          proposed_name: null,
          proposed_address: null,
          proposed_neighborhood: null,
          proposed_city: null,
          proposed_state: null,
          proposed_latitude: null,
          proposed_longitude: null,
          proposed_opening_hours: null,
          proposed_receiving_cost: null,
          proposed_receiving_cost_details: null,
          request_notes: "Sou voluntário",
          review_note: "Necessário vínculo formal da cooperativa",
          created_at: "2026-12-03T01:00:00Z",
          reviewed_at: "2026-12-03T01:30:00Z",
        },
      ],
      onNewPointRequest: newPointSpy,
      onLinkRequest: linkSpy,
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/gestor"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("button", { name: /Cadastrar meu ponto de coleta/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Solicitar gestão de ponto existente/i })
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Necessário vínculo formal da cooperativa/i)
    ).toBeInTheDocument();

    // Cadastra proposta de novo ponto
    await user.click(screen.getByRole("button", { name: /Cadastrar meu ponto de coleta/i }));
    await user.type(screen.getByLabelText(/Nome do ponto/i), "EcoPonto Novo Bairro");
    await user.type(screen.getByLabelText(/Endereço completo/i), "Rua Nova, 123");
    await user.type(screen.getByLabelText(/^Bairro$/i), "Bancários");
    await user.click(screen.getByRole("button", { name: /Enviar solicitação de cadastro/i }));

    await waitFor(() => expect(newPointSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/EcoPonto Novo Bairro/i)).toBeInTheDocument();

    // Solicita vínculo a ponto existente
    await user.click(screen.getByRole("button", { name: /Solicitar gestão de ponto existente/i }));
    expect(await screen.findByText(/EcoPonto Manaíra/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Solicitar vínculo/i }));
    await waitFor(() => expect(linkSpy).toHaveBeenCalledTimes(1));
  });

  it("Admin analisa solicitações no /admin (aprova novo ponto DRAFT e rejeita solicitação com motivo)", async () => {
    const approveSpy = vi.fn();
    const rejectSpy = vi.fn();
    installApiMock({
      sessionUser: ADMIN_USER,
      adminRequests: [
        {
          id: "req-pending-new",
          request_type: "NEW_POINT",
          status: "PENDING",
          target_point_id: null,
          target_point: null,
          proposed_name: "EcoPonto Proposto",
          proposed_address: "Rua Nova, 10",
          proposed_neighborhood: "Centro",
          proposed_city: "João Pessoa",
          proposed_state: "PB",
          proposed_latitude: null,
          proposed_longitude: null,
          proposed_opening_hours: "08h-17h",
          proposed_receiving_cost: "FREE",
          proposed_receiving_cost_details: null,
          request_notes: "Ponto escolar",
          review_note: null,
          created_at: "2026-12-03T02:00:00Z",
          reviewed_at: null,
          requester: {
            id: MANAGER_USER.id,
            email: MANAGER_USER.email,
            display_name: MANAGER_USER.display_name,
            active: true,
          },
          reviewer: null,
        },
        {
          id: "req-pending-link",
          request_type: "LINK_EXISTING",
          status: "PENDING",
          target_point_id: POINT_TWO.id,
          target_point: {
            id: POINT_TWO.id,
            name: POINT_TWO.name,
            address: POINT_TWO.address,
            neighborhood: POINT_TWO.neighborhood,
            city: POINT_TWO.city,
            state: POINT_TWO.state,
            publication_status: POINT_TWO.publication_status,
          },
          proposed_name: null,
          proposed_address: null,
          proposed_neighborhood: null,
          proposed_city: null,
          proposed_state: null,
          proposed_latitude: null,
          proposed_longitude: null,
          proposed_opening_hours: null,
          proposed_receiving_cost: null,
          proposed_receiving_cost_details: null,
          request_notes: null,
          review_note: null,
          created_at: "2026-12-03T02:01:00Z",
          reviewed_at: null,
          requester: {
            id: MANAGER_USER.id,
            email: MANAGER_USER.email,
            display_name: MANAGER_USER.display_name,
            active: true,
          },
          reviewer: null,
        },
      ],
      onApproveRequest: approveSpy,
      onRejectRequest: rejectSpy,
    });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText(/EcoPonto Proposto/i)).toBeInTheDocument();
    const approveButtons = screen.getAllByRole("button", { name: /^Aprovar$/i });
    await user.click(approveButtons[0]);
    await waitFor(() => expect(approveSpy).toHaveBeenCalledWith("req-pending-new", { review_note: null }));

    const noteInputs = screen.getAllByLabelText(/Motivo \/ observação da análise/i);
    await user.type(noteInputs[0], "Cadastro duplicado sem comprovação");
    await user.click(screen.getByRole("button", { name: /^Rejeitar$/i }));
    await waitFor(() =>
      expect(rejectSpy).toHaveBeenCalledWith("req-pending-link", {
        review_note: "Cadastro duplicado sem comprovação",
      })
    );
  });

  it("bloqueia acesso anônimo e cruzado em rotas privadas, trata erro /auth/me, mantém alto contraste e 404", async () => {
    const mock = installApiMock({ sessionUser: null, loginUserOverride: MANAGER_USER });
    const user = userEvent.setup();

    const anonGestor = render(
      <MemoryRouter initialEntries={["/gestor"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(
      await screen.findByRole("heading", { name: /Autenticação necessária/i })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Entrar \/ Criar conta/i }));
    await user.type(screen.getByLabelText(/^E-mail$/i), "gestor@cooperativa.org");
    await user.type(screen.getByLabelText(/^Senha$/i), "SenhaSegura!2026");
    await user.click(screen.getByRole("button", { name: /^Entrar$/i }));
    expect(
      await screen.findByRole("heading", { name: /Gestão de Capacidade dos Seus Pontos/i })
    ).toBeInTheDocument();
    anonGestor.unmount();

    installApiMock({ sessionUser: CITIZEN_USER });
    const citizenOnAdmin = render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(await screen.findByRole("heading", { name: /Acesso não autorizado/i })).toBeInTheDocument();
    citizenOnAdmin.unmount();

    const errMock = installApiMock({ sessionUser: MANAGER_USER, meErrorStatus: 500 });
    const errView = render(
      <MemoryRouter initialEntries={["/gestor"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(
      await screen.findByRole("heading", { name: /Não foi possível validar sua sessão/i })
    ).toBeInTheDocument();
    errMock.setMeErrorStatus(null);
    await user.click(screen.getByRole("button", { name: /Tentar novamente/i }));
    expect(
      await screen.findByRole("heading", { name: /Gestão de Capacidade dos Seus Pontos/i })
    ).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: /ativar alto contraste/i })[0]);
    expect(document.documentElement).toHaveAttribute("data-contrast", "high");
    await user.click(screen.getByRole("button", { name: /Sair da conta/i }));
    expect(
      (await screen.findAllByRole("button", { name: /Entrar \/ Criar conta/i })).length
    ).toBeGreaterThanOrEqual(1);
    errView.unmount();

    expect(mock.fetchSpy).toBeDefined();
    installApiMock({ sessionUser: null });
    render(
      <MemoryRouter initialEntries={["/rota-inexistente"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(await screen.findByRole("heading", { name: /Rota inexistente/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voltar à página inicial/i })).toHaveAttribute(
      "href",
      "/"
    );
  });
});
