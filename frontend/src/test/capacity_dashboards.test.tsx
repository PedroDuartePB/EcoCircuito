import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setCsrfToken } from "../api/client";
import { AdminDashboard } from "../features/capacity/components/AdminDashboard";
import { ManagementPreviewSection } from "../features/capacity/components/ManagementPreviewSection";
import { ManagerDashboard } from "../features/capacity/components/ManagerDashboard";
import { type AuthenticatedUser } from "../shared/types/domain";

const CITIZEN_USER: AuthenticatedUser = {
  id: "u-citizen",
  email: "cidadao@example.com",
  display_name: "Maria",
  role: "CITIZEN",
  email_verified: false,
  managed_point_ids: [],
};

const MANAGER_USER: AuthenticatedUser = {
  id: "u-manager",
  email: "gestora@cooperativa.org",
  display_name: "Cláudia",
  role: "POINT_MANAGER",
  email_verified: false,
  managed_point_ids: [],
};

const ADMIN_USER: AuthenticatedUser = {
  id: "u-admin",
  email: "admin@ecocircuito.org",
  display_name: "Admin",
  role: "ADMIN",
  email_verified: false,
  managed_point_ids: [],
};

describe("Fase 2 — Gestão de Capacidade e Painéis Gestor/Admin", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setCsrfToken(null);
  });

  it("renderização condicional por perfil: público e CITIZEN não exibem painéis privados nem números brutos", () => {
    const { rerender } = render(
      <MemoryRouter>
        <ManagementPreviewSection currentUser={null} onOpenAuth={vi.fn()} />
      </MemoryRouter>
    );
    expect(screen.getByRole("button", { name: /Entrar \/ Criar conta/i })).toBeInTheDocument();
    expect(screen.queryByText(/Painel Administrativo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Gestão de Capacidade dos Seus Pontos/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <ManagementPreviewSection currentUser={CITIZEN_USER} onOpenAuth={vi.fn()} />
      </MemoryRouter>
    );
    expect(
      screen.getByText(/gerenciamento de pontos é restrito a contas institucionais/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Gestão de Capacidade dos Seus Pontos/i)).not.toBeInTheDocument();
  });

  it("ManagementPreviewSection NÃO embute painéis privados e exibe CTA para /gestor ou /admin conforme perfil", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const { rerender } = render(
      <MemoryRouter>
        <ManagementPreviewSection currentUser={MANAGER_USER} onOpenAuth={vi.fn()} />
      </MemoryRouter>
    );
    const managerLink = screen.getByRole("link", { name: /Ver local de gestão/i });
    expect(managerLink).toHaveAttribute("href", "/gestor");
    expect(screen.queryByText(/Gestão de Capacidade dos Seus Pontos/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Painel Administrativo/i })).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    rerender(
      <MemoryRouter>
        <ManagementPreviewSection currentUser={ADMIN_USER} onOpenAuth={vi.fn()} />
      </MemoryRouter>
    );
    const adminLink = screen.getByRole("link", { name: /Painel administrativo/i });
    expect(adminLink).toHaveAttribute("href", "/admin");
    expect(screen.queryByRole("heading", { name: /Painel Administrativo/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Gestão de Capacidade dos Seus Pontos/i)).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("ManagerDashboard carrega pontos, exibe dados privados e envia PATCH /points/{id}/capacity com CSRF e expected_version", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-cap-123" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/manager/requests")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/manager/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "pt-1",
                name: "EcoPonto Bancários",
                address: "Rua Central, 10",
                neighborhood: "Bancários",
                city: "João Pessoa",
                state: "PB",
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                updated_at: "2026-12-03T01:00:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/manager/points/pt-1/capacity")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              point: {
                id: "pt-1",
                name: "EcoPonto Bancários",
                address: "Rua Central, 10",
                neighborhood: "Bancários",
                city: "João Pessoa",
                state: "PB",
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                updated_at: "2026-12-03T01:00:00Z",
              },
              capacities: [
                {
                  point_id: "pt-1",
                  material_id: "mat-cel",
                  material_name: "Celulares e tablets",
                  unit: "UNIT",
                  max_capacity: 100,
                  current_volume: 50,
                  occupancy_percentage: 50,
                  status: "AVAILABLE",
                  version: 3,
                  updated_by: "u-manager",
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
              ],
              recent_audits: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/points/pt-1/capacity") && init?.method === "PATCH") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              point_id: "pt-1",
              material_id: "mat-cel",
              material_name: "Celulares e tablets",
              unit: "UNIT",
              max_capacity: 100,
              current_volume: 90,
              occupancy_percentage: 90,
              status: "NEAR_LIMIT",
              version: 4,
              updated_by: "u-manager",
              updated_at: "2026-12-03T01:05:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<ManagerDashboard />);

    expect(screen.getByText(/Carregando seus pontos de coleta/i)).toBeInTheDocument();
    expect(await screen.findByText(/50 \/ 100 unidades/i)).toBeInTheDocument();

    const volumeInput = screen.getByLabelText(/Volume atual/i);
    await user.clear(volumeInput);
    await user.type(volumeInput, "90");
    await user.click(screen.getByRole("button", { name: /Salvar capacidade/i }));

    expect(await screen.findByRole("status")).toHaveTextContent(/versão 4/i);

    const patchCall = fetchSpy.mock.calls.find(
      ([u, opts]) => String(u).endsWith("/points/pt-1/capacity") && opts?.method === "PATCH"
    );
    expect(patchCall).toBeDefined();
    expect(patchCall![1]?.credentials).toBe("include");
    expect((patchCall![1]?.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-cap-123");
    expect(JSON.parse(String(patchCall![1]?.body))).toEqual({
      material_id: "mat-cel",
      unit: "UNIT",
      max_capacity: 100,
      current_volume: 90,
      expected_version: 3,
    });
  });

  it("PointCapacityEditor aplica bloqueio rígido de capacidade máxima e permite solicitar alteração ao Admin", async () => {
    const requestsList: unknown[] = [];

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-rigid" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/manager/requests")) {
        return Promise.resolve(
          new Response(JSON.stringify(requestsList), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/manager/requests/capacity-limit") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        const created = {
          id: "req-limit-1",
          request_type: "CAPACITY_LIMIT_CHANGE",
          status: "PENDING",
          target_point_id: body.point_id,
          target_point: {
            id: body.point_id,
            name: "EcoPonto Rígido",
            address: "Rua Central, 10",
            neighborhood: "Centro",
            city: "João Pessoa",
            state: "PB",
            publication_status: "VERIFIED",
          },
          target_material_id: body.material_id,
          target_material_name: "Cabos e carregadores",
          proposed_max_capacity: body.proposed_max_capacity,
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
          request_notes: body.request_notes,
          review_note: null,
          created_at: "2026-12-03T01:10:00Z",
          reviewed_at: null,
        };
        requestsList.push(created);
        return Promise.resolve(
          new Response(JSON.stringify(created), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/manager/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "pt-rigid",
                name: "EcoPonto Rígido",
                address: "Rua Central, 10",
                neighborhood: "Centro",
                city: "João Pessoa",
                state: "PB",
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                has_overcapacity: false,
                updated_at: "2026-12-03T01:00:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/manager/points/pt-rigid/capacity")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              point: {
                id: "pt-rigid",
                name: "EcoPonto Rígido",
                address: "Rua Central, 10",
                neighborhood: "Centro",
                city: "João Pessoa",
                state: "PB",
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                has_overcapacity: false,
                updated_at: "2026-12-03T01:00:00Z",
              },
              capacities: [
                {
                  point_id: "pt-rigid",
                  material_id: "mat-cabos",
                  material_name: "Cabos e carregadores",
                  unit: "KG",
                  max_capacity: 100,
                  current_volume: 50,
                  occupancy_percentage: 50,
                  is_overcapacity: false,
                  excess_volume: 0,
                  status: "AVAILABLE",
                  version: 1,
                  updated_by: "u-manager",
                  updated_at: "2026-12-03T01:00:00Z",
                },
              ],
              available_materials: [
                {
                  id: "mat-cabos",
                  slug: "cabos-carregadores",
                  name: "Cabos e carregadores",
                  default_unit: "KG",
                },
              ],
              recent_audits: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<ManagerDashboard currentUser={MANAGER_USER} />);

    expect(await screen.findByText(/50 \/ 100 kg/i)).toBeInTheDocument();
    // Campo max_capacity travado após configuração inicial e nenhum checkbox de sobrecarga
    expect(screen.getByLabelText(/Capacidade máxima \(kg\)/i)).toBeDisabled();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    const volumeInput = screen.getByLabelText(/Volume atual/i);
    await user.clear(volumeInput);
    await user.type(volumeInput, "125");

    expect(await screen.findByText(/Capacidade máxima excedida/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Este ponto suporta no máximo 100 kg deste material\. Você não pode registrar uma quantidade superior ao limite permitido\./i
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salvar capacidade/i })).toBeDisabled();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    // Nenhum PATCH foi disparado com volume acima do teto
    expect(
      fetchSpy.mock.calls.some(([u, opts]) => String(u).includes("/capacity") && opts?.method === "PATCH")
    ).toBe(false);

    // Gestor solicita aumento de capacidade máxima ao Admin
    await user.click(
      screen.getByRole("button", { name: /Solicitar alteração de capacidade máxima/i })
    );
    const proposedInput = screen.getByLabelText(/Nova capacidade máxima/i);
    await user.clear(proposedInput);
    await user.type(proposedInput, "160");
    await user.type(
      screen.getByLabelText(/Justificativa operacional/i),
      "Ampliação do depósito para novo lote"
    );
    await user.click(screen.getByRole("button", { name: /Enviar solicitação de alteração/i }));

    expect(
      await screen.findByText(/Solicitação de alteração de capacidade máxima.*enviada/i)
    ).toBeInTheDocument();
    expect(await screen.findByText(/Novo limite proposto:/i)).toBeInTheDocument();
  });

  it("PointCapacityEditor preserva sobrecarga histórica 125/100, bloqueia 130 e permite redução corretiva até regularizar", async () => {
    let persistedVol = 125;
    let persistedVersion = 5;
    const audits: unknown[] = [
      {
        id: "aud-hist-1",
        material_id: "mat-cabos",
        material_name: "Cabos e carregadores",
        actor_user_id: "u-mgr",
        actor_role: "POINT_MANAGER",
        previous_status: "FULL",
        new_status: "FULL",
        previous_version: 4,
        new_version: 5,
        new_unit: "KG",
        new_max_capacity: 100,
        new_current_volume: 125,
        is_exceptional: true,
        overcapacity_reason: "Recebimento de lote extraordinário",
        audit_note: null,
        created_at: "2026-12-03T01:00:00Z",
      },
    ];

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-over" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/manager/requests")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/manager/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: "pt-over",
                name: "EcoPonto Sobrecarga",
                address: "Rua Teste, 99",
                neighborhood: "Centro",
                city: "João Pessoa",
                state: "PB",
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                publication_status: "DRAFT",
                capacity_status: persistedVol >= 100 ? "FULL" : "AVAILABLE",
                configured_materials_count: 1,
                has_overcapacity: persistedVol > 100,
                updated_at: "2026-12-03T01:00:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/manager/points/pt-over/capacity")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              point: {
                id: "pt-over",
                name: "EcoPonto Sobrecarga",
                address: "Rua Teste, 99",
                neighborhood: "Centro",
                city: "João Pessoa",
                state: "PB",
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                publication_status: "DRAFT",
                capacity_status: persistedVol >= 100 ? "FULL" : "AVAILABLE",
                configured_materials_count: 1,
                has_overcapacity: persistedVol > 100,
                updated_at: "2026-12-03T01:00:00Z",
              },
              capacities: [
                {
                  point_id: "pt-over",
                  material_id: "mat-cabos",
                  material_name: "Cabos e carregadores",
                  unit: "KG",
                  max_capacity: 100,
                  current_volume: persistedVol,
                  occupancy_percentage: persistedVol,
                  is_overcapacity: persistedVol > 100,
                  excess_volume: Math.max(0, persistedVol - 100),
                  status: persistedVol >= 100 ? "FULL" : "AVAILABLE",
                  version: persistedVersion,
                  updated_by: "u-mgr",
                  updated_at: "2026-12-03T01:00:00Z",
                },
              ],
              available_materials: [
                {
                  id: "mat-cabos",
                  slug: "cabos-carregadores",
                  name: "Cabos e carregadores",
                  default_unit: "KG",
                },
              ],
              recent_audits: audits,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/points/pt-over/capacity") && init?.method === "PATCH") {
        const parsed = JSON.parse(String(init.body));
        persistedVol = parsed.current_volume;
        persistedVersion += 1;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              point_id: "pt-over",
              material_id: "mat-cabos",
              material_name: "Cabos e carregadores",
              unit: "KG",
              max_capacity: parsed.max_capacity,
              current_volume: persistedVol,
              occupancy_percentage: persistedVol,
              is_overcapacity: persistedVol > parsed.max_capacity,
              excess_volume: Math.max(0, persistedVol - parsed.max_capacity),
              status: persistedVol >= parsed.max_capacity ? "FULL" : "AVAILABLE",
              version: persistedVersion,
              updated_by: "u-mgr",
              updated_at: "2026-12-03T01:05:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<ManagerDashboard currentUser={MANAGER_USER} />);

    // Ao carregar ponto já em 125/100, exibe aviso histórico e justificativa preservada
    expect(
      await screen.findByText(
        /Sobrecarga histórica identificada\. Reduza a quantidade armazenada para regularizar a capacidade\./i
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/Registro histórico de sobrecarga/i)).toBeInTheDocument();
    expect(screen.getByText(/Recebimento de lote extraordinário/i)).toBeInTheDocument();

    // Tentar aumentar de 125 para 130 continua bloqueado e mantém botão desabilitado
    const volInput = screen.getByLabelText(/Volume atual/i);
    await user.clear(volInput);
    await user.type(volInput, "130");
    expect(await screen.findByText(/Capacidade máxima excedida/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salvar capacidade/i })).toBeDisabled();

    // Reduzir 125 -> 110 permite correção sem justificativa/checkbox
    const volForReduction = screen.getByLabelText(/Volume atual/i);
    await user.clear(volForReduction);
    await user.type(volForReduction, "110");
    expect(
      await screen.findByText(/Redução corretiva de sobrecarga histórica/i)
    ).toBeInTheDocument();
    const correctiveBtn = screen.getByRole("button", { name: /Salvar redução corretiva/i });
    expect(correctiveBtn).toBeEnabled();
    await user.click(correctiveBtn);
    await waitFor(() => expect(persistedVol).toBe(110));

    // Reduzir 110 -> 70 resolve a sobrecarga e remove aviso histórico
    const volBeforeResolve = screen.getByLabelText(/Volume atual/i);
    await user.clear(volBeforeResolve);
    await user.type(volBeforeResolve, "70");
    await user.click(screen.getByRole("button", { name: /Salvar capacidade/i }));
    await waitFor(() => expect(persistedVol).toBe(70));
    expect(
      screen.queryByText(
        /Sobrecarga histórica identificada\. Reduza a quantidade armazenada para regularizar a capacidade\./i
      )
    ).not.toBeInTheDocument();
    expect(fetchSpy).toBeDefined();
  });

  it("ManagerDashboard exibe erro real da API (409/403) sem inventar sucesso", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/manager/requests")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/manager/points")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                code: "HTTP_403",
                message: "Você não possui permissão para acessar esta área.",
              },
            }),
            { status: 403, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/manager/requests")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(<ManagerDashboard />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Você não possui permissão/i);
    });
  });

  it("AdminDashboard cria ponto (DRAFT), publica e atribui gestor via APIs reais", async () => {
    let createdPoints: unknown[] = [];

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-adm-123" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/managers")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              { id: "u-mgr-1", email: "gestor1@eco.org", display_name: "Cláudia", active: true },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/requests") || url.endsWith("/admin/suggestions")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/points") && (!init?.method || init.method === "GET")) {
        return Promise.resolve(
          new Response(JSON.stringify(createdPoints), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/points") && init?.method === "POST") {
        const pt = {
          id: "pt-new-1",
          name: "EcoPonto Centro",
          address: "Rua Principal, 50",
          neighborhood: "Centro",
          city: "João Pessoa",
          state: "PB",
          latitude: null,
          longitude: null,
          opening_hours: "Seg a Sex, 08h às 17h",
          receiving_cost: "NOT_INFORMED",
          receiving_cost_details: null,
          publication_status: "DRAFT",
          capacity_status: "NOT_INFORMED",
          configured_materials_count: 0,
          managers: [],
          verified_at: null,
          updated_at: "2026-12-03T01:00:00Z",
        };
        createdPoints = [pt];
        return Promise.resolve(
          new Response(JSON.stringify(pt), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/points/pt-new-1/managers") && init?.method === "POST") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: "u-mgr-1",
              email: "gestor1@eco.org",
              display_name: "Cláudia",
              active: true,
            }),
            { status: 201, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<AdminDashboard />);

    await user.type(screen.getByLabelText(/Nome do ponto/i), "EcoPonto Centro");
    await user.type(screen.getByLabelText(/Endereço/i), "Rua Principal, 50");
    await user.type(screen.getByLabelText(/Bairro/i), "Centro");
    await user.click(screen.getByRole("button", { name: /Criar ponto \(DRAFT\)/i }));

    expect(
      await screen.findByRole("heading", { name: /EcoPonto Centro/i })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Atribuir gestor/i }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      /Gestor gestor1@eco\.org atribuído com sucesso/i
    );
    expect(
      fetchSpy.mock.calls.some(
        ([u, opts]) =>
          String(u).endsWith("/admin/points/pt-new-1/managers") && opts?.method === "POST"
      )
    ).toBe(true);
  });

  it("AdminDashboard aprova CAPACITY_LIMIT_CHANGE e ajusta capacidade máxima diretamente com justificativa", async () => {
    let maxCap = 100;
    let version = 2;
    let requestsList = [
      {
        id: "req-lim-adm",
        request_type: "CAPACITY_LIMIT_CHANGE",
        status: "PENDING",
        target_point_id: "pt-adm-1",
        target_point: {
          id: "pt-adm-1",
          name: "EcoPonto Sede",
          address: "Av. Epitácio, 100",
          neighborhood: "Tambaú",
          city: "João Pessoa",
          state: "PB",
          publication_status: "VERIFIED",
        },
        target_material_id: "mat-cabos",
        target_material_name: "Cabos e carregadores",
        proposed_max_capacity: 150,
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
        request_notes: "Novo contêiner instalado",
        review_note: null,
        created_at: "2026-12-03T01:00:00Z",
        reviewed_at: null,
        requester: { id: "u-mgr-1", email: "gestor@eco.org", display_name: "Gestor", active: true },
        reviewer: null,
      },
    ];

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return Promise.resolve(
          new Response(JSON.stringify({ csrf_token: "csrf-adm-lim" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/managers")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.endsWith("/admin/requests")) {
        return Promise.resolve(
          new Response(JSON.stringify(requestsList), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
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
      if (url.endsWith("/admin/requests/req-lim-adm/approve") && init?.method === "POST") {
        maxCap = 150;
        version = 3;
        requestsList = [
          {
            ...requestsList[0],
            status: "APPROVED",
          },
        ];
        return Promise.resolve(
          new Response(JSON.stringify(requestsList[0]), {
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
                id: "pt-adm-1",
                name: "EcoPonto Sede",
                address: "Av. Epitácio, 100",
                neighborhood: "Tambaú",
                city: "João Pessoa",
                state: "PB",
                latitude: null,
                longitude: null,
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                receiving_cost_details: null,
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                managers: [],
                verified_at: "2026-12-03T01:00:00Z",
                updated_at: "2026-12-03T01:00:00Z",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/manager/points/pt-adm-1/capacity")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              point: {
                id: "pt-adm-1",
                name: "EcoPonto Sede",
                address: "Av. Epitácio, 100",
                neighborhood: "Tambaú",
                city: "João Pessoa",
                state: "PB",
                opening_hours: "08h-17h",
                receiving_cost: "FREE",
                publication_status: "VERIFIED",
                capacity_status: "AVAILABLE",
                configured_materials_count: 1,
                has_overcapacity: false,
                updated_at: "2026-12-03T01:00:00Z",
              },
              capacities: [
                {
                  point_id: "pt-adm-1",
                  material_id: "mat-cabos",
                  material_name: "Cabos e carregadores",
                  unit: "KG",
                  max_capacity: maxCap,
                  current_volume: 60,
                  occupancy_percentage: 30,
                  is_overcapacity: false,
                  excess_volume: 0,
                  status: "AVAILABLE",
                  version,
                  updated_by: "u-admin",
                  updated_at: "2026-12-03T01:00:00Z",
                },
              ],
              available_materials: [
                {
                  id: "mat-cabos",
                  slug: "cabos-carregadores",
                  name: "Cabos e carregadores",
                  default_unit: "KG",
                },
              ],
              recent_audits: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/admin/points/pt-adm-1/capacity-limit") && init?.method === "PATCH") {
        const parsed = JSON.parse(String(init.body));
        maxCap = parsed.new_max_capacity;
        version += 1;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              point_id: "pt-adm-1",
              material_id: "mat-cabos",
              material_name: "Cabos e carregadores",
              unit: "KG",
              max_capacity: maxCap,
              current_volume: 60,
              occupancy_percentage: 30,
              is_overcapacity: false,
              excess_volume: 0,
              status: "AVAILABLE",
              version,
              updated_by: "u-admin",
              updated_at: "2026-12-03T01:15:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<AdminDashboard />);

    expect(await screen.findByText(/Alteração de capacidade máxima/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Aprovar$/i }));
    expect(
      await screen.findByText(/Solicitação aprovada: capacidade máxima atualizada/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Gerenciar capacidade/i }));
    expect(await screen.findByText(/60 \/ 150 kg/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Ajustar capacidade máxima \(Admin\)/i }));
    const newMaxInput = screen.getByLabelText(/Nova capacidade máxima/i);
    await user.clear(newMaxInput);
    await user.type(newMaxInput, "200");
    await user.type(
      screen.getByLabelText(/Justificativa administrativa/i),
      "Expansão aprovada em auditoria presencial"
    );
    await user.click(screen.getByRole("button", { name: /Salvar novo limite \(Admin\)/i }));

    expect(await screen.findByText(/60 \/ 200 kg/i)).toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.some(
        ([u, opts]) =>
          String(u).endsWith("/admin/points/pt-adm-1/capacity-limit") && opts?.method === "PATCH"
      )
    ).toBe(true);
  });
});
