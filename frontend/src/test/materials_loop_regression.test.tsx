import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../app/App";
import { ManagerDashboard } from "../features/capacity/components/ManagerDashboard";
import { ManagerDisposalPanel } from "../features/registry/components/ManagerDisposalPanel";
import { type MaterialCatalogItem } from "../shared/types/domain";

const MOCK_MATERIALS: MaterialCatalogItem[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    slug: "pilhas-e-baterias",
    name: "Pilhas e baterias",
    default_unit: "KG",
  },
  {
    id: "00000000-0000-4000-8000-000000000104",
    slug: "cabos-e-carregadores",
    name: "Cabos e carregadores",
    default_unit: "KG",
  },
];

const POINT_ID = "8c6aded9-1298-48b3-a69f-e5308a3f5999";
const DISPOSAL_A_ID = "1028def7-dd0a-4733-86bc-a14123f6abab";
const DISPOSAL_B_ID = "2028def7-dd0a-4733-86bc-a14123f6abac";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function getMaterialsCallCount(fetchSpy: { mock: { calls: unknown[][] } }): number {
  return fetchSpy.mock.calls.filter(([input]) => {
    const url = typeof input === "string" ? input : String(input);
    return url.endsWith("/materials");
  }).length;
}

describe("Regressao critica: carregamento estavel de /api/v1/materials sem loop infinito", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_DATA_MODE", "api");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  function createUnifiedFetchMock(options?: {
    role?: "POINT_MANAGER" | "CITIZEN";
    materialsFailuresBeforeSuccess?: number;
  }) {
    let materialsAttempt = 0;
    let statusA = "REPORTED_UNVERIFIED";
    let statusB = "REPORTED_UNVERIFIED";

    return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();

      if (url.endsWith("/materials")) {
        materialsAttempt += 1;
        if (
          options?.materialsFailuresBeforeSuccess &&
          materialsAttempt <= options.materialsFailuresBeforeSuccess
        ) {
          return jsonResponse(
            { error: { code: "HTTP_503", message: "Catalogo temporariamente indisponivel" } },
            503
          );
        }
        return jsonResponse(MOCK_MATERIALS);
      }

      if (url.endsWith("/auth/csrf")) {
        return jsonResponse({ csrf_token: "csrf-reg" });
      }

      if (url.endsWith("/auth/me")) {
        if (options?.role === "POINT_MANAGER") {
          return jsonResponse({
            id: "mgr-1",
            email: "gestor@ecocircuito.org",
            display_name: "Gestor Teste",
            role: "POINT_MANAGER",
          });
        }
        return jsonResponse({
          id: "cit-1",
          email: "cidadao@ecocircuito.org",
          display_name: "Cidadao Teste",
          role: "CITIZEN",
        });
      }

      if (url.endsWith("/health/ready")) {
        return jsonResponse({
          status: "ready",
          database: "ok",
          postgis_version: "3.4",
          schemas: ["auth", "education", "geo", "location", "registry", "shared"],
        });
      }

      if (url.includes("/points/search")) {
        return jsonResponse({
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
              id: POINT_ID,
              name: "Ponto UFPB Rio Tinto",
              address: "Campus IV, s/n",
              neighborhood: "Centro",
              city: "Rio Tinto",
              state: "PB",
              latitude: -6.81136,
              longitude: -35.07543,
              distance_km: 0.4,
              opening_hours: "Seg-Sex 08:00-17:00",
              weekly_hours: null,
              open_now: true,
              receiving_cost: "FREE",
              receiving_cost_details: null,
              verified: true,
              capacity_status: "AVAILABLE",
              accepted_materials: [
                {
                  material_id: MOCK_MATERIALS[1].id,
                  material_name: MOCK_MATERIALS[1].name,
                  availability: "AVAILABLE",
                },
              ],
              updated_at: "2026-12-03T12:00:00Z",
            },
          ],
        });
      }

      if (url.endsWith("/public/impact")) {
        return jsonResponse({
          verified_points_count: 1,
          disposals_recorded_count: 2,
          active_materials_count: 2,
          demonstration_mode: false,
        });
      }

      if (url.endsWith("/manager/points")) {
        return jsonResponse([
          {
            id: POINT_ID,
            name: "Ponto UFPB Rio Tinto",
            address: "Campus IV, s/n",
            neighborhood: "Centro",
            city: "Rio Tinto",
            state: "PB",
            opening_hours: "Seg-Sex 08:00-17:00",
            receiving_cost: "FREE",
            publication_status: "VERIFIED",
            capacity_status: "AVAILABLE",
            configured_materials_count: 1,
            updated_at: "2026-12-03T12:00:00Z",
          },
        ]);
      }

      if (url.endsWith(`/manager/points/${POINT_ID}/capacity`)) {
        return jsonResponse({
          point: {
            id: POINT_ID,
            name: "Ponto UFPB Rio Tinto",
            address: "Campus IV, s/n",
            neighborhood: "Centro",
            city: "Rio Tinto",
            state: "PB",
            opening_hours: "Seg-Sex 08:00-17:00",
            receiving_cost: "FREE",
            publication_status: "VERIFIED",
            capacity_status: "AVAILABLE",
            configured_materials_count: 1,
            updated_at: "2026-12-03T12:00:00Z",
          },
          capacities: [],
          available_materials: MOCK_MATERIALS,
          recent_audits: [],
        });
      }

      if (url.endsWith("/manager/requests")) {
        return jsonResponse([]);
      }

      if (
        url.includes(`/manager/points/${POINT_ID}/disposals`) &&
        (!init?.method || init.method === "GET")
      ) {
        return jsonResponse([
          {
            disposal_id: DISPOSAL_A_ID,
            point_id: POINT_ID,
            point_name: "Ponto UFPB Rio Tinto",
            material_id: MOCK_MATERIALS[1].id,
            material_name: MOCK_MATERIALS[1].name,
            material_slug: MOCK_MATERIALS[1].slug,
            quantity: 10,
            unit: "KG",
            status: statusA,
            source_origin: "WEB_ANONYMOUS",
            considered_reuse: false,
            notes: null,
            receipt_prefix: "ECO-DV8T",
            is_linked_to_citizen: false,
            citizen_display_name: "Pessoa anonima",
            created_at: "2026-12-03T22:49:47Z",
            expires_at: null,
            validated_at: statusA === "REPORTED_UNVERIFIED" ? null : "2026-12-03T22:55:00Z",
            validations: [],
          },
          {
            disposal_id: DISPOSAL_B_ID,
            point_id: POINT_ID,
            point_name: "Ponto UFPB Rio Tinto",
            material_id: MOCK_MATERIALS[0].id,
            material_name: MOCK_MATERIALS[0].name,
            material_slug: MOCK_MATERIALS[0].slug,
            quantity: 3,
            unit: "KG",
            status: statusB,
            source_origin: "WEB_AUTHENTICATED",
            considered_reuse: true,
            notes: "Baterias usadas",
            receipt_prefix: "ECO-REJ1",
            is_linked_to_citizen: true,
            citizen_display_name: "Maria Cidada",
            created_at: "2026-12-03T22:50:00Z",
            expires_at: null,
            validated_at: statusB === "REPORTED_UNVERIFIED" ? null : "2026-12-03T22:56:00Z",
            validations: [],
          },
        ]);
      }

      if (url.endsWith(`/disposals/${DISPOSAL_A_ID}/validate`) && init?.method === "POST") {
        statusA = "VERIFIED_RECEIPT";
        return jsonResponse({
          disposal: {
            disposal_id: DISPOSAL_A_ID,
            point_id: POINT_ID,
            point_name: "Ponto UFPB Rio Tinto",
            material_id: MOCK_MATERIALS[1].id,
            material_name: MOCK_MATERIALS[1].name,
            material_slug: MOCK_MATERIALS[1].slug,
            quantity: 10,
            unit: "KG",
            status: "VERIFIED_RECEIPT",
            source_origin: "WEB_ANONYMOUS",
            considered_reuse: false,
            notes: null,
            receipt_prefix: "ECO-DV8T",
            is_linked_to_citizen: false,
            citizen_display_name: "Pessoa anonima",
            created_at: "2026-12-03T22:49:47Z",
            expires_at: null,
            validated_at: "2026-12-03T22:55:00Z",
            validations: [],
          },
          validation: {
            id: "val-1",
            disposal_record_id: DISPOSAL_A_ID,
            point_id: POINT_ID,
            validator_user_id: "mgr-1",
            decision: "CONFIRMED",
            conference_mode: "IN_PERSON_MANAGER",
            declared_quantity: 10,
            received_quantity: 10,
            unit: "KG",
            administrative_note: null,
            reason: null,
            source_origin_snapshot: "WEB_ANONYMOUS",
            validated_at: "2026-12-03T22:55:00Z",
          },
          points_credited: 0,
        });
      }

      if (url.endsWith(`/disposals/${DISPOSAL_B_ID}/validate`) && init?.method === "POST") {
        statusB = "REJECTED";
        return jsonResponse({
          disposal: {
            disposal_id: DISPOSAL_B_ID,
            point_id: POINT_ID,
            point_name: "Ponto UFPB Rio Tinto",
            material_id: MOCK_MATERIALS[0].id,
            material_name: MOCK_MATERIALS[0].name,
            material_slug: MOCK_MATERIALS[0].slug,
            quantity: 3,
            unit: "KG",
            status: "REJECTED",
            source_origin: "WEB_AUTHENTICATED",
            considered_reuse: true,
            notes: "Baterias usadas",
            receipt_prefix: "ECO-REJ1",
            is_linked_to_citizen: true,
            citizen_display_name: "Maria Cidada",
            created_at: "2026-12-03T22:50:00Z",
            expires_at: null,
            validated_at: "2026-12-03T22:56:00Z",
            validations: [],
          },
          validation: {
            id: "val-2",
            disposal_record_id: DISPOSAL_B_ID,
            point_id: POINT_ID,
            validator_user_id: "mgr-1",
            decision: "REJECTED",
            conference_mode: "IN_PERSON_MANAGER",
            declared_quantity: 3,
            received_quantity: null,
            unit: "KG",
            administrative_note: null,
            reason: "Material nao entregue no balcao",
            source_origin_snapshot: "WEB_AUTHENTICATED",
            validated_at: "2026-12-03T22:56:00Z",
          },
          points_credited: 0,
        });
      }

      if (url.endsWith("/disposals/my")) {
        return jsonResponse([]);
      }

      if (url.endsWith("/disposals/points-summary")) {
        return jsonResponse({
          total_points: 0,
          confirmed_disposals_count: 0,
          pending_disposals_count: 0,
          points_by_material: [],
          recent_ledger: [],
        });
      }

      return jsonResponse([]);
    });
  }

  it("homepage (/) carrega catalogo deduplicado em apenas 1 requisicao GET /materials", async () => {
    const fetchSpy = createUnifiedFetchMock();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Cabos e carregadores/i).length).toBeGreaterThan(0);
    });

    expect(getMaterialsCallCount(fetchSpy)).toBe(1);
  });

  it("/gestor, troca de abas, confirmacao e recusa de descarte nao repetem GET /materials", async () => {
    const fetchSpy = createUnifiedFetchMock({ role: "POINT_MANAGER" });
    const user = userEvent.setup();

    render(<ManagerDashboard />);

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Validar descartes & Presencial/i })).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(0);

    // Abre aba de validacao (ManagerDisposalPanel sem prop materials) -> exatamente 1 GET /materials
    await user.click(screen.getByRole("tab", { name: /Validar descartes & Presencial/i }));

    await waitFor(() => {
      expect(screen.getByText(/ECO-DV8T/i)).toBeInTheDocument();
      expect(screen.getByRole("option", { name: /Cabos e carregadores/i })).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);

    // Troca entre abas multiplas vezes -> continua em 1
    await user.click(screen.getByRole("tab", { name: /Capacidade operacional/i }));
    await user.click(screen.getByRole("tab", { name: /Validar descartes & Presencial/i }));
    await waitFor(() => {
      expect(screen.getByText(/ECO-DV8T/i)).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);

    // Confirma recebimento do protocolo ECO-DV8T -> deve permanecer exatamente 1 chamada a /materials
    const conferButtons = screen.getAllByRole("button", { name: /Conferir \/ Validar/i });
    await user.click(conferButtons[0]);
    await user.click(screen.getByRole("button", { name: /^Confirmar recebimento$/i }));

    await waitFor(() => {
      expect(screen.getByText(/confirmado como VERIFIED_RECEIPT/i)).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);

    // Recusa o segundo protocolo com justificativa -> ainda exatamente 1 chamada a /materials
    await user.click(screen.getByRole("button", { name: /Conferir \/ Validar/i }));
    await user.type(
      screen.getByPlaceholderText(/Motivo de recusa ou ajuste de quantidade/i),
      "Cidadao desistiu na recepcao"
    );
    await user.click(screen.getByRole("button", { name: /^Recusar recebimento$/i }));

    await waitFor(() => {
      expect(screen.getByText(/recusado \(REJECTED\)/i)).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);
  });

  it("multiplos re-renders do painel pai sem passar prop materials nao causam novas chamadas a /materials", async () => {
    const fetchSpy = createUnifiedFetchMock({ role: "POINT_MANAGER" });

    const { rerender } = render(
      <ManagerDisposalPanel pointId={POINT_ID} pointName="Ponto UFPB Rio Tinto" />
    );

    await waitFor(() => {
      expect(screen.getByText(/ECO-DV8T/i)).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);

    for (let i = 0; i < 6; i += 1) {
      rerender(
        <ManagerDisposalPanel
          pointId={POINT_ID}
          pointName={`Ponto UFPB Rio Tinto v${i}`}
        />
      );
    }

    await waitFor(() => {
      expect(screen.getByText(/Validar descartes — Ponto UFPB Rio Tinto v5/i)).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);
  });

  it("recuperacao apos falha transitoria de /materials nao entra em loop e permite nova tentativa", async () => {
    const fetchSpy = createUnifiedFetchMock({
      role: "POINT_MANAGER",
      materialsFailuresBeforeSuccess: 1,
    });
    const user = userEvent.setup();

    render(<ManagerDisposalPanel pointId={POINT_ID} pointName="Ponto UFPB Rio Tinto" />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Recarregar materiais/i })).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);

    await user.click(screen.getByRole("button", { name: /Recarregar materiais/i }));

    await waitFor(() => {
      expect(screen.getByRole("option", { name: /Pilhas e baterias/i })).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(2);
  });

  it("renderizacao sob React.StrictMode + confirmacao mantem apenas 1 chamada a /materials", async () => {
    const fetchSpy = createUnifiedFetchMock({ role: "POINT_MANAGER" });
    const user = userEvent.setup();

    render(
      <React.StrictMode>
        <ManagerDisposalPanel pointId={POINT_ID} pointName="Ponto UFPB Rio Tinto" />
      </React.StrictMode>
    );

    await waitFor(() => {
      expect(screen.getByText(/ECO-DV8T/i)).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);

    const conferButtons = screen.getAllByRole("button", { name: /Conferir \/ Validar/i });
    await user.click(conferButtons[0]);
    await user.click(screen.getByRole("button", { name: /^Confirmar recebimento$/i }));

    await waitFor(() => {
      expect(screen.getByText(/confirmado como VERIFIED_RECEIPT/i)).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);
  });

  it("navegacao entre /, /gestor e retorno para / sob React.StrictMode reutiliza o catalogo sem chamadas extras", async () => {
    const fetchSpy = createUnifiedFetchMock({ role: "POINT_MANAGER" });
    const user = userEvent.setup();

    render(
      <React.StrictMode>
        <MemoryRouter initialEntries={["/"]}>
          <AppRoutes />
        </MemoryRouter>
      </React.StrictMode>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Cabos e carregadores/i).length).toBeGreaterThan(0);
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);

    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: /Ver local de gestão/i }).length).toBeGreaterThan(0);
    });
    await user.click(screen.getAllByRole("link", { name: /Ver local de gestão/i })[0]);
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Validar descartes & Presencial/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("tab", { name: /Validar descartes & Presencial/i }));

    await waitFor(() => {
      expect(screen.getByText(/ECO-DV8T/i)).toBeInTheDocument();
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);

    await user.click(screen.getByRole("link", { name: /Voltar ao site público/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Cabos e carregadores/i).length).toBeGreaterThan(0);
    });
    expect(getMaterialsCallCount(fetchSpy)).toBe(1);
  });
});
