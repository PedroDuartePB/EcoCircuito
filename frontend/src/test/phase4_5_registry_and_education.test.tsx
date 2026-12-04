import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DisposalSection } from "../features/registry/components/DisposalSection";
import { ImpactSection } from "../features/registry/components/ImpactSection";
import { CitizenHistoryPage } from "../features/registry/pages/CitizenHistoryPage";
import { ManagerDashboard } from "../features/capacity/components/ManagerDashboard";
import { AdminScoringPanel } from "../features/registry/components/AdminScoringPanel";
import { EducationSection } from "../features/education/components/EducationSection";
import { MaterialsSection } from "../features/education/components/MaterialsSection";
import { AdminEducationPanel } from "../features/education/components/AdminEducationPanel";
import {
  type AuthenticatedUser,
  type MaterialCatalogItem,
  type PublicCollectionPoint,
} from "../shared/types/domain";

const MOCK_MATERIALS: MaterialCatalogItem[] = [
  {
    id: "00000000-0000-4000-8000-000000000103",
    slug: "pilhas-baterias",
    name: "Pilhas e baterias",
    default_unit: "KG",
  },
  {
    id: "00000000-0000-4000-8000-000000000106",
    slug: "lampadas",
    name: "Lâmpadas",
    default_unit: "UNIT",
  },
];

const MOCK_POINT: PublicCollectionPoint = {
  id: "a283ca2d-054a-4fd3-bea4-e1a9de0df2c5",
  name: "Ecoponto Rio Tinto",
  address: "Av. Exemplo, 10",
  neighborhood: "Centro",
  city: "Rio Tinto",
  state: "PB",
  latitude: -6.8034,
  longitude: -35.0764,
  operatingHours: { weekdays: "Seg-Sex 08:00-17:00" },
  acceptedMaterials: ["Pilhas e baterias"],
  rejectedMaterials: [],
  servicesOffered: [],
  capacityStatus: "AVAILABLE",
  verified: true,
  receivingCost: "FREE",
  receivingConditions: "Gratuito",
  updatedAt: "2026-12-03T12:00:00Z",
};

const MOCK_CITIZEN: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000901",
  email: "cidadao.teste@example.com",
  display_name: "Cidadão Teste",
  role: "CITIZEN",
  email_verified: false,
  managed_point_ids: [],
};

const MOCK_MANAGER: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000902",
  email: "gestor.teste@example.com",
  display_name: "Gestor Teste",
  role: "POINT_MANAGER",
  email_verified: false,
  managed_point_ids: [MOCK_POINT.id],
};

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Fases 4 e 5 — Protocolos, validação pelo gestor, reivindicação, pontuação e educação", () => {
  it("envia registro anônimo real com protocolo e credencial privada exibida uma única vez (sem QR Code)", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrf_token: "csrf-ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/disposals")) {
        return new Response(
          JSON.stringify({
            id: "11111111-1111-4111-8111-111111111111",
            receipt_protocol: "ECO-ABCD-EFGH-2345",
            receipt_prefix: "ECO-ABCD",
            claim_token: "CLM-WXYZ-1234-5678-9ABC",
            claim_token_expires_at: "2027-01-02T15:00:00Z",
            claim_eligible: true,
            status: "REPORTED_UNVERIFIED",
            source_origin: "WEB_ANONYMOUS",
            point_id: MOCK_POINT.id,
            point_name: MOCK_POINT.name,
            material_id: MOCK_MATERIALS[0].id,
            material_name: MOCK_MATERIALS[0].name,
            quantity: 2.5,
            unit: "KG",
            considered_reuse: true,
            linked_to_account: false,
            idempotent_replay: false,
            message: "Protocolo gerado com credencial única.",
            created_at: "2026-12-03T15:00:00Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DisposalSection points={[MOCK_POINT]} materials={MOCK_MATERIALS} />
      </MemoryRouter>
    );

    const lampOption = screen.getByRole("option", { name: /Lâmpadas/i }) as HTMLOptionElement;
    expect(lampOption.disabled).toBe(true);

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(3);
    await user.click(checkboxes[0]);
    await user.click(checkboxes[1]);
    await user.click(checkboxes[2]);
    await user.click(screen.getByRole("button", { name: /Registrar descarte/i }));

    await waitFor(() => {
      expect(screen.getByText("ECO-ABCD-EFGH-2345")).toBeInTheDocument();
    });
    expect(screen.getByText("CLM-WXYZ-1234-5678-9ABC")).toBeInTheDocument();
    expect(screen.getByText(/EXIBIDA UMA ÚNICA VEZ/i)).toBeInTheDocument();
    expect(screen.queryByText(/QR Code/i)).toBeNull();

    const postCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith("/disposals")
    );
    expect(postCall).toBeDefined();
    const sentBody = JSON.parse(String((postCall?.[1] as RequestInit).body));
    expect(sentBody.link_to_account).toBe(false);
    expect(sentBody.point_id).toBe(MOCK_POINT.id);
    expect(sentBody.material_id).toBe(MOCK_MATERIALS[0].id);
  });

  it("ImpactSection exibe contagens reais separando declarados, confirmados e recusados sem inventar CO2", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          total_active_records: 5,
          reported_unverified_count: 2,
          pending_validation_count: 1,
          verified_receipt_count: 2,
          rejected_count: 1,
          cancelled_count: 1,
          expired_count: 0,
          reuse_considered_count: 2,
          active_verified_points_count: 3,
          points_with_reports_count: 2,
          period_start: "2026-12-01T10:00:00Z",
          period_end: "2026-12-03T14:00:00Z",
          generated_at: "2026-12-03T15:00:00Z",
          by_material: [
            {
              material_id: MOCK_MATERIALS[0].id,
              slug: MOCK_MATERIALS[0].slug,
              name: MOCK_MATERIALS[0].name,
              unit: "KG",
              reported_count: 3,
              verified_count: 2,
              declared_quantity: 9.5,
              verified_quantity: 5.0,
            },
          ],
          methodology_note: "Contadores reais separando declarações e confirmações.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<ImpactSection refreshKey={0} />);

    await waitFor(() => {
      expect(screen.getByText(/Quantidades por material oficial/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Pilhas e baterias")).toBeInTheDocument();
    expect(screen.getByText("9.5 KG")).toBeInTheDocument();
    expect(screen.getByText("5 KG")).toBeInTheDocument();
    expect(screen.queryByText(/árvores/i)).toBeNull();
  });

  it("CitizenHistoryPage reivindica descarte anônimo com segredo, exibe extrato de pontos e cancela relato", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");
    let statusState: "REPORTED_UNVERIFIED" | "CANCELLED" = "REPORTED_UNVERIFIED";
    let claimed = false;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrf_token: "csrf-ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/disposals/points")) {
        return new Response(
          JSON.stringify({
            program_name: "Programa de Pontos EcoCircuito",
            program_active: false,
            policy_notes: "Aguardando publicação oficial das regras.",
            current_balance: 0,
            total_credited: 0,
            total_reversed: 0,
            entries: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/disposals/claim") && init?.method === "POST") {
        claimed = true;
        return new Response(
          JSON.stringify({
            disposal: {
              disposal_id: "33333333-3333-4333-8333-333333333333",
              point_id: MOCK_POINT.id,
              point_name: MOCK_POINT.name,
              point_city: "Rio Tinto",
              point_state: "PB",
              material_id: MOCK_MATERIALS[0].id,
              material_name: MOCK_MATERIALS[0].name,
              material_slug: MOCK_MATERIALS[0].slug,
              quantity: 2.0,
              unit: "KG",
              considered_reuse: true,
              acknowledged_data_safety_guidance: true,
              notes: null,
              receipt_prefix: "ECO-CLM1",
              status: "VERIFIED_RECEIPT",
              source_origin: "WEB_ANONYMOUS",
              link_origin: "PROTOCOL_CLAIM",
              linked_at: "2026-12-03T15:05:00Z",
              validated_at: "2026-12-03T15:01:00Z",
              cancelled_at: null,
              created_at: "2026-12-03T15:00:00Z",
              points_awarded: 0,
            },
            points_awarded: 0,
            credit_status: "PROGRAM_INACTIVE",
            message: "Descarte vinculado com sucesso. O programa de pontos permanece inativo.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/disposals/history") && (!init?.method || init.method === "GET")) {
        const items = [
          {
            disposal_id: "22222222-2222-4222-8222-222222222222",
            point_id: MOCK_POINT.id,
            point_name: MOCK_POINT.name,
            point_city: "Rio Tinto",
            point_state: "PB",
            material_id: MOCK_MATERIALS[0].id,
            material_name: MOCK_MATERIALS[0].name,
            material_slug: MOCK_MATERIALS[0].slug,
            quantity: 1.5,
            unit: "KG",
            considered_reuse: true,
            acknowledged_data_safety_guidance: true,
            notes: "Embalado",
            receipt_prefix: "ECO-9999",
            status: statusState,
            source_origin: "WEB_AUTHENTICATED",
            link_origin: "AUTHENTICATED_SUBMIT",
            linked_at: "2026-12-03T14:00:00Z",
            validated_at: null,
            cancelled_at: statusState === "CANCELLED" ? "2026-12-03T15:00:00Z" : null,
            created_at: "2026-12-03T14:00:00Z",
            points_awarded: 0,
          },
        ];
        if (claimed) {
          items.push({
            disposal_id: "33333333-3333-4333-8333-333333333333",
            point_id: MOCK_POINT.id,
            point_name: MOCK_POINT.name,
            point_city: "Rio Tinto",
            point_state: "PB",
            material_id: MOCK_MATERIALS[0].id,
            material_name: MOCK_MATERIALS[0].name,
            material_slug: MOCK_MATERIALS[0].slug,
            quantity: 2.0,
            unit: "KG",
            considered_reuse: true,
            acknowledged_data_safety_guidance: true,
            notes: "",
            receipt_prefix: "ECO-CLM1",
            status: "REPORTED_UNVERIFIED",
            source_origin: "WEB_ANONYMOUS",
            link_origin: "PROTOCOL_CLAIM",
            linked_at: "2026-12-03T15:05:00Z",
            validated_at: null,
            cancelled_at: null,
            created_at: "2026-12-03T15:00:00Z",
            points_awarded: 0,
          });
        }
        return new Response(
          JSON.stringify({
            items,
            total: items.length,
            indicators: {
              total_records: items.length,
              reported_unverified_count: statusState === "REPORTED_UNVERIFIED" ? 1 : 0,
              pending_validation_count: 0,
              verified_receipt_count: 0,
              rejected_count: 0,
              cancelled_count: statusState === "CANCELLED" ? 1 : 0,
              distinct_points_count: 1,
              points_balance: 0,
              by_material: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/cancel") && init?.method === "POST") {
        statusState = "CANCELLED";
        return new Response(
          JSON.stringify({
            disposal_id: "22222222-2222-4222-8222-222222222222",
            point_id: MOCK_POINT.id,
            point_name: MOCK_POINT.name,
            point_city: "Rio Tinto",
            point_state: "PB",
            material_id: MOCK_MATERIALS[0].id,
            material_name: MOCK_MATERIALS[0].name,
            material_slug: MOCK_MATERIALS[0].slug,
            quantity: 1.5,
            unit: "KG",
            considered_reuse: true,
            acknowledged_data_safety_guidance: true,
            notes: "Embalado",
            receipt_prefix: "ECO-9999",
            status: "CANCELLED",
            source_origin: "WEB_AUTHENTICATED",
            link_origin: "AUTHENTICATED_SUBMIT",
            linked_at: "2026-12-03T14:00:00Z",
            cancelled_at: "2026-12-03T15:00:00Z",
            created_at: "2026-12-03T14:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CitizenHistoryPage
          currentUser={MOCK_CITIZEN}
          onOpenAccount={vi.fn()}
          onLogout={vi.fn(async () => undefined)}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Ecoponto Rio Tinto/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Programa Inativo/i)).toBeInTheDocument();

    // Testa reivindicação retroativa com protocolo + credencial
    await user.type(screen.getByLabelText(/Protocolo de descarte/i), "ECO-ABCD-EFGH-2345");
    await user.type(screen.getByLabelText(/Credencial privada de vinculação/i), "CLM-WXYZ-1234-5678-9ABC");
    await user.click(screen.getByRole("button", { name: /^Vincular descarte$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Descarte vinculado com sucesso/i)).toBeInTheDocument();
    });

    const cancelButtons = screen.getAllByRole("button", { name: /^Cancelar$/i });
    await user.click(cancelButtons[0]);

    await waitFor(() => {
      expect(screen.getByText(/marcado como CANCELLED/i)).toBeInTheDocument();
    });
  });

  it("ManagerDashboard valida descartes do ponto e cria descarte presencial sem inventar dados", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");
    let confirmed = false;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrf_token: "csrf-mgr" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/manager/points")) {
        return new Response(
          JSON.stringify([
            {
              id: MOCK_POINT.id,
              name: MOCK_POINT.name,
              address: MOCK_POINT.address,
              neighborhood: MOCK_POINT.neighborhood,
              city: MOCK_POINT.city,
              state: MOCK_POINT.state,
              opening_hours: "Seg-Sex 08:00-17:00",
              receiving_cost: "FREE",
              publication_status: "VERIFIED",
              capacity_status: "AVAILABLE",
              configured_materials_count: 1,
              updated_at: "2026-12-03T12:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith(`/manager/points/${MOCK_POINT.id}/capacity`)) {
        return new Response(
          JSON.stringify({
            point: { id: MOCK_POINT.id, name: MOCK_POINT.name },
            capacities: [],
            audit_history: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/manager/requests")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/materials")) {
        return new Response(JSON.stringify(MOCK_MATERIALS), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes(`/manager/points/${MOCK_POINT.id}/disposals`) && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify([
            {
              disposal_id: "44444444-4444-4444-8444-444444444444",
              point_id: MOCK_POINT.id,
              point_name: MOCK_POINT.name,
              material_id: MOCK_MATERIALS[0].id,
              material_name: MOCK_MATERIALS[0].name,
              material_slug: MOCK_MATERIALS[0].slug,
              quantity: 2.5,
              unit: "KG",
              status: confirmed ? "VERIFIED_RECEIPT" : "REPORTED_UNVERIFIED",
              source_origin: "WEB_AUTHENTICATED",
              considered_reuse: true,
              notes: "Entrega aguardando balcão",
              receipt_prefix: "ECO-MGR1",
              is_linked_to_citizen: true,
              citizen_display_name: "Maria Cidadã",
              created_at: "2026-12-03T14:30:00Z",
              expires_at: null,
              validated_at: confirmed ? "2026-12-03T15:00:00Z" : null,
              validations: [],
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/validate") && init?.method === "POST") {
        confirmed = true;
        return new Response(
          JSON.stringify({
            disposal: {
              disposal_id: "44444444-4444-4444-8444-444444444444",
              point_id: MOCK_POINT.id,
              point_name: MOCK_POINT.name,
              material_id: MOCK_MATERIALS[0].id,
              material_name: MOCK_MATERIALS[0].name,
              material_slug: MOCK_MATERIALS[0].slug,
              quantity: 2.5,
              unit: "KG",
              status: "VERIFIED_RECEIPT",
              source_origin: "WEB_AUTHENTICATED",
              considered_reuse: true,
              notes: "Entrega aguardando balcão",
              receipt_prefix: "ECO-MGR1",
              is_linked_to_citizen: true,
              citizen_display_name: "Maria Cidadã",
              created_at: "2026-12-03T14:30:00Z",
              expires_at: null,
              validated_at: "2026-12-03T15:00:00Z",
              validations: [],
            },
            validation: {
              id: "55555555-5555-4555-8555-555555555555",
              disposal_record_id: "44444444-4444-4444-8444-444444444444",
              point_id: MOCK_POINT.id,
              validator_user_id: MOCK_MANAGER.id,
              decision: "CONFIRMED",
              conference_mode: "IN_PERSON_MANAGER",
              declared_quantity: 2.5,
              received_quantity: 2.5,
              unit: "KG",
              administrative_note: null,
              reason: null,
              source_origin_snapshot: "WEB_AUTHENTICATED",
              validated_at: "2026-12-03T15:00:00Z",
            },
            points_credited: 0,
            credit_status: "PROGRAM_INACTIVE",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith(`/manager/points/${MOCK_POINT.id}/disposals`) && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            id: "66666666-6666-4666-8666-666666666666",
            receipt_protocol: "ECO-PRES-9988-7766",
            receipt_prefix: "ECO-PRES",
            claim_token: null,
            claim_eligible: false,
            status: "VERIFIED_RECEIPT",
            source_origin: "MANAGER_IN_PERSON",
            point_id: MOCK_POINT.id,
            point_name: MOCK_POINT.name,
            material_id: MOCK_MATERIALS[0].id,
            material_name: MOCK_MATERIALS[0].name,
            quantity: 1,
            unit: "KG",
            considered_reuse: false,
            linked_to_account: false,
            idempotent_replay: false,
            message: "Descarte presencial registrado e confirmado como VERIFIED_RECEIPT.",
            created_at: "2026-12-03T15:10:00Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ManagerDashboard currentUser={MOCK_MANAGER} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Validar descartes/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: /Validar descartes/i }));

    await waitFor(() => {
      expect(screen.getByText(/Maria Cidadã/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Conferir \/ Validar/i }));
    await user.click(screen.getByRole("button", { name: /^Confirmar recebimento$/i }));

    await waitFor(() => {
      expect(screen.getByText(/confirmado como VERIFIED_RECEIPT/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Gerar protocolo presencial/i }));
    await waitFor(() => {
      expect(screen.getByText(/ECO-PRES-9988-7766/i)).toBeInTheDocument();
    });
  });

  it("EducationSection, MaterialsSection, AdminEducationPanel e AdminScoringPanel integram conteúdos e pontuação reais", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/education/articles")) {
        return new Response(
          JSON.stringify([
            {
              id: "00000000-0000-4000-8000-000000000202",
              slug: "cuidados-manuseio-pilhas-baterias-lampadas",
              title: "Manuseio seguro de baterias, pilhas e lâmpadas",
              subtitle: "Prevenção de vazamento e curto-circuito",
              category: "SAUDE_SEGURANCA",
              tag: "Saúde & Segurança",
              badge_tone: "alert",
              icon_type: "safety",
              summary: "Isole contatos metálicos antes do transporte.",
              body_paragraphs: ["Mantenha baterias inchadas intactas."],
              key_recommendations: ["Isole polos com fita isolante."],
              safety_alert: "Nunca incinere baterias.",
              source_reference: "ABNT NBR 10004 e Fundacentro",
              technical_validation_note: "Revisão técnica EcoCircuito",
              publication_status: "PUBLISHED",
              published_at: "2026-12-03T10:00:00Z",
              created_at: "2026-12-03T10:00:00Z",
              updated_at: "2026-12-03T10:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/disposals/points-policy")) {
        return new Response(
          JSON.stringify({
            program_name: "Programa de Pontos EcoCircuito",
            is_active: false,
            policy_notes: "Programa inativo até definição administrativa.",
            updated_at: "2026-12-03T12:00:00Z",
            rules: [
              {
                material_id: MOCK_MATERIALS[0].id,
                material_slug: MOCK_MATERIALS[0].slug,
                material_name: MOCK_MATERIALS[0].name,
                unit: "KG",
                points_per_unit: 0,
                is_enabled: false,
                rule_description: "Aguardando definição",
                updated_at: "2026-12-03T12:00:00Z",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const user = userEvent.setup();
    render(
      <>
        <MaterialsSection materials={MOCK_MATERIALS} />
        <EducationSection />
        <AdminEducationPanel initialExpanded={true} onFeedback={vi.fn()} onError={vi.fn()} />
        <AdminScoringPanel initialExpanded={true} onFeedback={vi.fn()} onError={vi.fn()} />
      </>
    );

    expect(screen.getByText("Pilhas e baterias")).toBeInTheDocument();
    expect(screen.getByText("Lâmpadas")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText(/Manuseio seguro de baterias, pilhas e lâmpadas/i).length).toBeGreaterThan(0);
    });
    expect(screen.getByText(/Regras por material/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Ler artigo/i }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/Nunca incinere baterias/i);
  });
});
