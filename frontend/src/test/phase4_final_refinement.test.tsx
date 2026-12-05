import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DisposalSection } from "../features/registry/components/DisposalSection";
import { ImpactSection } from "../features/registry/components/ImpactSection";
import { CitizenHistoryPage } from "../features/registry/pages/CitizenHistoryPage";
import { ManagerDisposalPanel } from "../features/registry/components/ManagerDisposalPanel";
import { AdminDisposalLimitsPanel } from "../features/registry/components/AdminDisposalLimitsPanel";
import {
  type AuthenticatedUser,
  type MaterialCatalogItem,
  type PublicCollectionPoint,
} from "../shared/types/domain";

const MOCK_MATERIALS: MaterialCatalogItem[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    slug: "celulares-tablets",
    name: "Celulares e Tablets",
    default_unit: "UNIT",
  },
  {
    id: "00000000-0000-4000-8000-000000000104",
    slug: "cabos-carregadores",
    name: "Cabos e Carregadores",
    default_unit: "KG",
  },
  {
    id: "00000000-0000-4000-8000-000000000103",
    slug: "pilhas-baterias",
    name: "Pilhas e Baterias",
    default_unit: "KG",
  },
];

const MOCK_POINT: PublicCollectionPoint = {
  id: "a283ca2d-054a-4fd3-bea4-e1a9de0df2c5",
  name: "Ecoponto Rio Tinto",
  address: "Av. Central, 10",
  neighborhood: "Centro",
  city: "Rio Tinto",
  state: "PB",
  latitude: -6.8034,
  longitude: -35.0764,
  operatingHours: { weekdays: "Seg-Sex 08:00-17:00" },
  acceptedMaterials: ["Celulares e Tablets", "Cabos e Carregadores", "Pilhas e Baterias"],
  rejectedMaterials: [],
  servicesOffered: [],
  capacityStatus: "AVAILABLE",
  verified: true,
  receivingCost: "FREE",
  receivingConditions: "Gratuito",
  updatedAt: "2026-12-04T12:00:00Z",
};

const MOCK_CITIZEN: AuthenticatedUser = {
  id: "00000000-0000-4000-8000-000000000901",
  email: "cidadao@example.com",
  display_name: "Cidadão Teste",
  role: "CITIZEN",
  email_verified: false,
  managed_point_ids: [],
};

const MOCK_POLICY = {
  max_protocols_per_citizen_per_day: 1,
  max_material_lines_per_protocol: 5,
  max_unit_count_per_material: 10,
  max_kg_per_material: "10.00",
  max_liter_per_material: "10.00",
  reference_timezone: "America/Recife",
  anonymous_session_max_per_day: 3,
  policy_notes: "Limites operacionais padrão do MVP EcoCircuito.",
  updated_at: "2026-12-04T12:00:00Z",
};

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Refinamento Final Fase 4 — Unidades, Multimaterial, Limites Diários e Painéis", () => {
  it("DisposalSection permite declarar por unidades sem saber peso (null) e enviar múltiplos materiais em 1 protocolo", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");
    const capturedBodyRef: { current: { items: Array<Record<string, unknown>> } | null } = {
      current: null,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/disposals/limits-policy")) {
        return new Response(
          JSON.stringify({ policy: MOCK_POLICY, citizen_quota: null }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrf_token: "csrf-ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/disposals") && init?.method === "POST") {
        capturedBodyRef.current = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            id: "00000000-0000-4000-8000-000000000777",
            receipt_protocol: "ECO-9999-8888-7777",
            receipt_prefix: "ECO-9999",
            claim_token: "CLM-1111-2222-3333-4444",
            claim_token_expires_at: "2027-01-03T12:00:00Z",
            claim_eligible: true,
            status: "REPORTED_UNVERIFIED",
            source_origin: "WEB_ANONYMOUS",
            point_id: MOCK_POINT.id,
            point_name: MOCK_POINT.name,
            material_id: MOCK_MATERIALS[0].id,
            material_name: MOCK_MATERIALS[0].name,
            quantity: "2.00",
            unit: "UNIT",
            items: [
              {
                id: "item-1",
                disposal_record_id: "00000000-0000-4000-8000-000000000777",
                line_order: 1,
                material_id: MOCK_MATERIALS[0].id,
                material_name: MOCK_MATERIALS[0].name,
                material_slug: MOCK_MATERIALS[0].slug,
                material_default_unit: "UNIT",
                declared_item_count: 2,
                declared_measurement_value: null,
                declared_measurement_unit: null,
                received_item_count: null,
                received_measurement_value: null,
                received_measurement_unit: null,
                item_status: "PENDING",
                validation_note: null,
              },
              {
                id: "item-2",
                disposal_record_id: "00000000-0000-4000-8000-000000000777",
                line_order: 2,
                material_id: MOCK_MATERIALS[1].id,
                material_name: MOCK_MATERIALS[1].name,
                material_slug: MOCK_MATERIALS[1].slug,
                material_default_unit: "KG",
                declared_item_count: 3,
                declared_measurement_value: null,
                declared_measurement_unit: null,
                received_item_count: null,
                received_measurement_value: null,
                received_measurement_unit: null,
                item_status: "PENDING",
                validation_note: null,
              },
            ],
            considered_reuse: false,
            linked_to_account: false,
            idempotent_replay: false,
            message: "Protocolo multimaterial emitido.",
            created_at: "2026-12-04T12:00:00Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const user = userEvent.setup();
    render(
      <DisposalSection
        points={[MOCK_POINT]}
        materials={MOCK_MATERIALS}
        currentUser={null}
      />
    );

    // Adiciona Celulares = 2 unidades via botão '+'
    await user.click(screen.getByRole("button", { name: "Aumentar unidades" }));
    await user.click(screen.getByRole("button", { name: /Adicionar material ao protocolo/i }));
    expect(screen.getByText(/Resumo dos materiais neste protocolo \(1\):/i)).toBeInTheDocument();

    // Troca para Cabos e Carregadores (KG), mantém modo 'Por unidades' e 'Não sei o peso'
    await user.selectOptions(
      screen.getByLabelText(/Material \(catálogo oficial\)/i),
      MOCK_MATERIALS[1].id
    );
    await user.click(screen.getByRole("button", { name: "Aumentar unidades" }));
    await user.click(screen.getByRole("button", { name: "Aumentar unidades" }));
    await user.click(screen.getByRole("button", { name: /Adicionar material ao protocolo/i }));
    expect(screen.getByText(/Resumo dos materiais neste protocolo \(2\):/i)).toBeInTheDocument();

    // Marca confirmações obrigatórias e envia
    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[1]);
    await user.click(checkboxes[2]);
    await user.click(screen.getByRole("button", { name: /Registrar descarte/i }));

    await waitFor(() => {
      expect(screen.getByText("ECO-9999-8888-7777")).toBeInTheDocument();
    });

    expect(capturedBodyRef.current).not.toBeNull();
    const sentItems = capturedBodyRef.current!.items;
    expect(sentItems).toHaveLength(2);
    expect(sentItems[0].declared_item_count).toBe(2);
    expect(sentItems[1].declared_item_count).toBe(3);
    // "Não sei o peso" enviado como null (nunca 0)
    expect(sentItems[1].declared_measurement_value).toBeNull();
    expect(sentItems[1].declared_measurement_unit).toBeNull();
  });

  it("DisposalSection bloqueia peso 50 kg localmente e exibe erro 429 quando cota diária é excedida", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");
    let postAttempted = false;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/disposals/limits-policy")) {
        return new Response(
          JSON.stringify({
            policy: MOCK_POLICY,
            citizen_quota: {
              reference_local_date: "2026-12-04",
              reference_timezone: "America/Recife",
              max_protocols_per_day: 1,
              protocols_created_today: 1,
              remaining_protocols_today: 0,
              scoring_slot_available_today: false,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrf_token: "csrf-ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/disposals") && init?.method === "POST") {
        postAttempted = true;
        return new Response(
          JSON.stringify({
            error: {
              code: "DAILY_PROTOCOL_QUOTA_EXCEEDED",
              message: "Limite diário de 1 protocolo atingido hoje (America/Recife).",
            },
          }),
          { status: 429, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const user = userEvent.setup();
    render(
      <DisposalSection
        points={[MOCK_POINT]}
        materials={MOCK_MATERIALS}
        currentUser={MOCK_CITIZEN}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/limite diário atingido/i)).toBeInTheDocument();
    });

    // Tenta enviar 50 kg de cabos
    await user.selectOptions(
      screen.getByLabelText(/Material \(catálogo oficial\)/i),
      MOCK_MATERIALS[1].id
    );
    await user.click(screen.getByRole("radio", { name: /Sei o peso em kg/i }));
    await user.type(screen.getByLabelText(/Peso estimado \(kg\)/i), "50");

    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[1]);
    await user.click(checkboxes[2]);
    await user.click(screen.getByRole("button", { name: /Registrar descarte/i }));

    await waitFor(() => {
      expect(screen.getByText(/excede o limite configurado de 10 kg/i)).toBeInTheDocument();
    });
    expect(postAttempted).toBe(false);

    // Agora ajusta para 2 kg válido e verifica resposta real HTTP 429
    const qtyInput = screen.getByLabelText(/Peso estimado \(kg\)/i);
    await user.clear(qtyInput);
    await user.type(qtyInput, "2");
    await user.click(screen.getByRole("button", { name: /Registrar descarte/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Limite diário de 1 protocolo atingido hoje/i)
      ).toBeInTheDocument();
    });
    expect(postAttempted).toBe(true);
  });

  it("ImpactSection e CitizenHistoryPage exibem totais separados (UNIT/KG/L) e aviso de cota diária de pontuação", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/disposals/impact")) {
        return new Response(
          JSON.stringify({
            total_active_records: 2,
            reported_unverified_count: 1,
            pending_validation_count: 0,
            verified_receipt_count: 1,
            rejected_count: 0,
            cancelled_count: 0,
            expired_count: 0,
            reuse_considered_count: 1,
            active_verified_points_count: 1,
            points_with_reports_count: 1,
            period_start: null,
            period_end: null,
            generated_at: "2026-12-04T12:00:00Z",
            totals_by_unit: {
              declared_items_total: 5,
              verified_items_total: 2,
              declared_kg_total: "3.50",
              verified_kg_total: "1.50",
              declared_liter_total: "0.00",
              verified_liter_total: "0.00",
            },
            by_material: [
              {
                material_id: MOCK_MATERIALS[0].id,
                material_slug: MOCK_MATERIALS[0].slug,
                material_name: MOCK_MATERIALS[0].name,
                unit: "UNIT",
                record_count: 1,
                verified_record_count: 1,
                declared_quantity: "2.00",
                verified_quantity: "2.00",
                declared_item_count: 2,
                verified_item_count: 2,
                declared_kg: "0.00",
                verified_kg: "0.00",
                declared_liter: "0.00",
                verified_liter: "0.00",
              },
            ],
            methodology_note: "Contagem separada por unidade.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/disposals/history")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                disposal_id: "d-second-same-day",
                point_id: MOCK_POINT.id,
                point_name: MOCK_POINT.name,
                point_city: "Rio Tinto",
                point_state: "PB",
                material_id: MOCK_MATERIALS[1].id,
                material_name: MOCK_MATERIALS[1].name,
                material_slug: MOCK_MATERIALS[1].slug,
                quantity: "3.00",
                unit: "UNIT",
                considered_reuse: false,
                acknowledged_data_safety_guidance: true,
                notes: null,
                receipt_prefix: "ECO-7777",
                status: "VERIFIED_RECEIPT",
                source_origin: "WEB_ANONYMOUS",
                link_origin: "CLAIM_TOKEN",
                linked_at: "2026-12-04T14:00:00Z",
                validated_at: "2026-12-04T13:00:00Z",
                cancelled_at: null,
                created_at: "2026-12-04T12:00:00Z",
                latest_validation: null,
                points_awarded: "0.00",
                points_eligible: false,
                reference_local_date: "2026-12-04",
                reference_timezone: "America/Recife",
                items: [
                  {
                    id: "item-a",
                    disposal_record_id: "d-second-same-day",
                    line_order: 1,
                    material_id: MOCK_MATERIALS[1].id,
                    material_name: MOCK_MATERIALS[1].name,
                    material_slug: MOCK_MATERIALS[1].slug,
                    material_default_unit: "KG",
                    declared_item_count: 3,
                    declared_measurement_value: null,
                    declared_measurement_unit: null,
                    received_item_count: 3,
                    received_measurement_value: null,
                    received_measurement_unit: null,
                    item_status: "CONFIRMED",
                    validation_note: null,
                  },
                ],
              },
            ],
            total: 1,
            indicators: {
              total_records: 1,
              reported_unverified_count: 0,
              pending_validation_count: 0,
              verified_receipt_count: 1,
              rejected_count: 0,
              cancelled_count: 0,
              distinct_points_count: 1,
              points_balance: "20.00",
              totals_by_unit: {
                declared_items_total: 3,
                verified_items_total: 3,
                declared_kg_total: "0.00",
                verified_kg_total: "0.00",
                declared_liter_total: "0.00",
                verified_liter_total: "0.00",
              },
              by_material: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/disposals/points")) {
        return new Response(
          JSON.stringify({
            program_name: "EcoPontos",
            program_active: true,
            policy_notes: "Ativo",
            current_balance: "20.00",
            total_credited: "20.00",
            total_reversed: "0.00",
            entries: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/disposals/points-policy")) {
        return new Response(
          JSON.stringify({
            program_name: "EcoPontos",
            is_active: true,
            policy_notes: "Ativo",
            updated_at: "2026-12-04T12:00:00Z",
            rules: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    render(<ImpactSection />);
    await waitFor(() => {
      expect(screen.getByText(/Itens contáveis \(unidades\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Massa aferida\/declarada \(kg\)/i)).toBeInTheDocument();
      expect(screen.getByText(/1\.5 kg confirmado\(s\)/i)).toBeInTheDocument();
    });
    cleanup();

    render(
      <MemoryRouter>
        <CitizenHistoryPage
          currentUser={MOCK_CITIZEN}
          onOpenAccount={vi.fn()}
          onLogout={async () => {}}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Sem crédito extra \(cota diária da data já utilizada\)/i)
      ).toBeInTheDocument();
      expect(screen.getByText(/3 un\. • Peso não informado/i)).toBeInTheDocument();
    });
  });

  it("ManagerDisposalPanel envia item_validations item a item e exige confirmação excepcional acima do limite", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");
    const validatePayloadRef: {
      current: { item_validations: Array<Record<string, unknown>> } | null;
    } = { current: null };
    const inPersonPayloadRef: {
      current: { exceptional_over_limit: boolean; exceptional_limit_reason: string } | null;
    } = { current: null };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes(`/manager/points/${MOCK_POINT.id}/disposals`) && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify([
            {
              disposal_id: "d-multi-1",
              point_id: MOCK_POINT.id,
              point_name: MOCK_POINT.name,
              material_id: MOCK_MATERIALS[1].id,
              material_name: MOCK_MATERIALS[1].name,
              material_slug: MOCK_MATERIALS[1].slug,
              quantity: "3.00",
              unit: "UNIT",
              status: "REPORTED_UNVERIFIED",
              source_origin: "WEB_ANONYMOUS",
              considered_reuse: false,
              notes: null,
              receipt_prefix: "ECO-4444",
              is_linked_to_citizen: false,
              citizen_display_name: null,
              created_at: "2026-12-04T12:00:00Z",
              expires_at: "2027-01-03T12:00:00Z",
              validated_at: null,
              validations: [],
              items: [
                {
                  id: "line-1",
                  disposal_record_id: "d-multi-1",
                  line_order: 1,
                  material_id: MOCK_MATERIALS[1].id,
                  material_name: MOCK_MATERIALS[1].name,
                  material_slug: MOCK_MATERIALS[1].slug,
                  material_default_unit: "KG",
                  declared_item_count: 3,
                  declared_measurement_value: null,
                  declared_measurement_unit: null,
                  received_item_count: null,
                  received_measurement_value: null,
                  received_measurement_unit: null,
                  item_status: "PENDING",
                  validation_note: null,
                },
              ],
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/disposals/limits-policy")) {
        return new Response(
          JSON.stringify({ policy: MOCK_POLICY, citizen_quota: null }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrf_token: "csrf-ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/validate")) {
        validatePayloadRef.current = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({
            disposal: {
              disposal_id: "d-multi-1",
              point_id: MOCK_POINT.id,
              point_name: MOCK_POINT.name,
              material_id: MOCK_MATERIALS[1].id,
              material_name: MOCK_MATERIALS[1].name,
              material_slug: MOCK_MATERIALS[1].slug,
              quantity: "1.20",
              unit: "KG",
              status: "VERIFIED_RECEIPT",
              source_origin: "WEB_ANONYMOUS",
              considered_reuse: false,
              notes: null,
              receipt_prefix: "ECO-4444",
              is_linked_to_citizen: false,
              citizen_display_name: null,
              created_at: "2026-12-04T12:00:00Z",
              expires_at: "2027-01-03T12:00:00Z",
              validated_at: "2026-12-04T13:00:00Z",
              validations: [],
              items: [],
            },
            validation: {
              id: "val-1",
              disposal_record_id: "d-multi-1",
              point_id: MOCK_POINT.id,
              validator_user_id: "mgr-1",
              decision: "CONFIRMED",
              conference_mode: "IN_PERSON_MANAGER",
              declared_quantity: "3.00",
              received_quantity: "1.20",
              unit: "KG",
              administrative_note: null,
              reason: null,
              source_origin_snapshot: "WEB_ANONYMOUS",
              validated_at: "2026-12-04T13:00:00Z",
            },
            points_credited: "0.00",
            credit_status: "UNLINKED_ANONYMOUS",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith(`/manager/points/${MOCK_POINT.id}/disposals`) && init?.method === "POST") {
        inPersonPayloadRef.current = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({
            id: "d-inperson-1",
            receipt_protocol: "ECO-5555-6666-7777",
            receipt_prefix: "ECO-5555",
            claim_token: null,
            claim_token_expires_at: null,
            claim_eligible: false,
            status: "VERIFIED_RECEIPT",
            source_origin: "MANAGER_IN_PERSON",
            point_id: MOCK_POINT.id,
            point_name: MOCK_POINT.name,
            material_id: MOCK_MATERIALS[1].id,
            material_name: MOCK_MATERIALS[1].name,
            quantity: "25.00",
            unit: "KG",
            items: [],
            is_exceptional_over_limit: true,
            considered_reuse: false,
            linked_to_account: false,
            idempotent_replay: false,
            message: "Descarte presencial excepcional registrado.",
            created_at: "2026-12-04T13:10:00Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const user = userEvent.setup();
    render(
      <ManagerDisposalPanel
        pointId={MOCK_POINT.id}
        pointName={MOCK_POINT.name}
        materials={MOCK_MATERIALS}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/ECO-4444/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Conferir \/ Validar/i }));
    await user.type(screen.getAllByLabelText(/Peso aferido \(KG, opcional\)/i)[0], "1.2");
    await user.click(screen.getByRole("button", { name: /Confirmar recebimento/i }));

    await waitFor(() => {
      expect(validatePayloadRef.current).not.toBeNull();
    });
    const sentValidations = validatePayloadRef.current!.item_validations;
    expect(sentValidations).toHaveLength(1);
    expect(sentValidations[0].received_item_count).toBe(3);
    expect(sentValidations[0].received_measurement_value).toBe(1.2);
    expect(sentValidations[0].received_measurement_unit).toBe("KG");

    // Registro presencial acima de 10 kg exibe alerta de confirmação excepcional
    await user.selectOptions(
      screen.getByLabelText(/Material recebido/i),
      MOCK_MATERIALS[1].id
    );
    await user.type(screen.getAllByLabelText(/Peso aferido \(KG, opcional\)/i).slice(-1)[0], "25");

    const excCheckbox = await screen.findByLabelText(
      /Confirmar recebimento presencial excepcional acima dos limites públicos/i
    );
    await user.click(excCheckbox);
    await user.type(
      screen.getByPlaceholderText(/Justificativa obrigatória/i),
      "Entrega institucional escolar"
    );
    await user.click(screen.getByRole("button", { name: /Gerar protocolo presencial/i }));

    await waitFor(() => {
      expect(inPersonPayloadRef.current).not.toBeNull();
    });
    expect(inPersonPayloadRef.current!.exceptional_over_limit).toBe(true);
    expect(inPersonPayloadRef.current!.exceptional_limit_reason).toBe(
      "Entrega institucional escolar"
    );
  });

  it("AdminDisposalLimitsPanel permite configurar limites diários e limites por unidade", async () => {
    vi.stubEnv("VITE_DATA_MODE", "api");
    let patchBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/admin/disposals/limits-policy") && init?.method === "PATCH") {
        patchBody = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            ...MOCK_POLICY,
            max_protocols_per_citizen_per_day: 2,
            max_kg_per_material: "15.00",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/disposals/limits-policy")) {
        return new Response(
          JSON.stringify({ policy: MOCK_POLICY, citizen_quota: null }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ csrf_token: "csrf-ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("{}", { status: 404 });
    });

    const onFeedback = vi.fn();
    const user = userEvent.setup();
    render(
      <AdminDisposalLimitsPanel
        onFeedback={onFeedback}
        onError={vi.fn()}
        initialExpanded={true}
      />
    );

    const dayInput = await screen.findByLabelText(/Protocolos\/dia \(conta CITIZEN\)/i);
    await user.clear(dayInput);
    await user.type(dayInput, "2");

    const kgInput = screen.getByLabelText(/Máx\. quilogramas por material \(KG\)/i);
    await user.clear(kgInput);
    await user.type(kgInput, "15");

    await user.click(screen.getByRole("button", { name: /Salvar limites operacionais/i }));

    await waitFor(() => {
      expect(patchBody).not.toBeNull();
    });
    expect(patchBody).toMatchObject({
      max_protocols_per_citizen_per_day: 2,
      max_kg_per_material: 15,
      reference_timezone: "America/Recife",
    });
    expect(onFeedback).toHaveBeenCalledWith(expect.stringContaining("2/dia"));
  });
});
