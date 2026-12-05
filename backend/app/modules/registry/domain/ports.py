from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Protocol
from uuid import UUID

from app.shared.domain.events import DomainEvent

from .entities import (
    AnonymousDisposalRecord,
    CitizenDailyQuotaStatus,
    CitizenDisposalView,
    CitizenHistoryResult,
    CitizenPointsSummary,
    ConferenceMode,
    DisposalClaimResult,
    DisposalLimitPolicy,
    DisposalLinkOrigin,
    DisposalSourceOrigin,
    DisposalStatus,
    EligiblePointMaterialSummary,
    ManagerDisposalView,
    ManagerItemValidationInput,
    ManagerValidationResult,
    MaterialCatalogSummary,
    MaterialScoringRule,
    NormalizedDisposalItem,
    PublicImpactSummary,
    PublicProtocolLookupView,
    ScoringProgramPolicy,
)


class DisposalRepository(Protocol):
    """Contrato de persistência e leitura isolada para o módulo registry."""

    def get_point_eligibility(self, point_id: UUID) -> EligiblePointMaterialSummary | None: ...

    def is_manager_assigned_to_point(self, *, user_id: UUID, point_id: UUID) -> bool: ...

    def get_material_summary(self, material_id: UUID) -> MaterialCatalogSummary | None: ...

    def find_by_idempotency_key(
        self, idempotency_key: str
    ) -> tuple[str, AnonymousDisposalRecord, str, str, bool] | None: ...

    def create_disposal_record(
        self,
        *,
        record_id: UUID,
        point_id: UUID,
        items: tuple[NormalizedDisposalItem, ...],
        considered_reuse: bool,
        acknowledged_data_safety_guidance: bool,
        notes: str | None,
        receipt_hash: str,
        receipt_prefix: str,
        initial_status: DisposalStatus,
        source_origin: DisposalSourceOrigin,
        created_by_manager_id: UUID | None,
        expires_at: datetime | None,
        validated_at: datetime | None,
        reference_timezone: str,
        reference_local_date: date,
        is_exceptional_over_limit: bool,
        exceptional_limit_reason: str | None,
        link_user_id: UUID | None,
        link_origin: DisposalLinkOrigin | None,
        max_protocols_per_day: int,
        anon_session_hash: str | None,
        anonymous_session_max_per_day: int,
        claim_token_hash: str | None,
        claim_token_expires_at: datetime | None,
        immediate_validation: tuple[UUID, ConferenceMode, str | None] | None,
        idempotency_key: str | None,
        request_fingerprint: str | None,
        events: tuple[DomainEvent, ...],
    ) -> AnonymousDisposalRecord: ...

    def get_limit_policy(self) -> DisposalLimitPolicy: ...

    def get_citizen_daily_quota_status(
        self,
        *,
        user_id: UUID,
        reference_local_date: date,
        policy: DisposalLimitPolicy,
    ) -> CitizenDailyQuotaStatus: ...

    def update_limit_policy(
        self,
        *,
        actor_user_id: UUID,
        max_protocols_per_citizen_per_day: int,
        max_material_lines_per_protocol: int,
        max_unit_count_per_material: int,
        max_kg_per_material: Decimal,
        max_liter_per_material: Decimal,
        reference_timezone: str,
        anonymous_session_max_per_day: int,
        policy_notes: str,
        now: datetime,
        events: tuple[DomainEvent, ...],
    ) -> DisposalLimitPolicy: ...

    def lookup_by_receipt_hash(
        self, receipt_hash: str, *, now: datetime
    ) -> PublicProtocolLookupView | None: ...

    def get_public_impact_summary(self) -> PublicImpactSummary: ...

    def list_citizen_history(
        self,
        *,
        user_id: UUID,
        status_filter: DisposalStatus | None,
        limit: int,
        offset: int,
    ) -> CitizenHistoryResult: ...

    def get_citizen_disposal_detail(
        self, *, user_id: UUID, disposal_id: UUID
    ) -> CitizenDisposalView | None: ...

    def mark_citizen_disposal_pending(
        self,
        *,
        user_id: UUID,
        disposal_id: UUID,
        now: datetime,
        events: tuple[DomainEvent, ...],
    ) -> CitizenDisposalView: ...

    def cancel_citizen_disposal(
        self,
        *,
        user_id: UUID,
        disposal_id: UUID,
        cancelled_at: datetime,
        events: tuple[DomainEvent, ...],
    ) -> CitizenDisposalView: ...

    def unlink_citizen_disposal(self, *, user_id: UUID, disposal_id: UUID) -> bool: ...

    def claim_anonymous_disposal(
        self,
        *,
        user_id: UUID,
        receipt_hash: str,
        claim_token_hash: str,
        now: datetime,
    ) -> DisposalClaimResult: ...

    def get_citizen_points_summary(self, *, user_id: UUID) -> CitizenPointsSummary: ...

    def list_point_disposals_for_manager(
        self,
        *,
        point_id: UUID,
        status_filter: DisposalStatus | None,
        limit: int,
        offset: int,
    ) -> tuple[ManagerDisposalView, ...]: ...

    def lookup_point_disposal_for_manager(
        self,
        *,
        point_id: UUID,
        receipt_hash: str,
    ) -> ManagerDisposalView | None: ...

    def validate_disposal_by_manager(
        self,
        *,
        validator_user_id: UUID,
        point_id: UUID,
        disposal_id: UUID,
        approve: bool,
        conference_mode: ConferenceMode,
        received_quantity: Decimal | None,
        item_validations: tuple[ManagerItemValidationInput, ...],
        administrative_note: str | None,
        reason: str | None,
        now: datetime,
    ) -> ManagerValidationResult: ...

    def reverse_confirmed_disposal_with_audit(
        self,
        *,
        actor_user_id: UUID,
        disposal_id: UUID,
        reason: str,
        now: datetime,
    ) -> ManagerValidationResult: ...

    def get_scoring_policy(self) -> ScoringProgramPolicy: ...

    def update_scoring_program_config(
        self,
        *,
        actor_user_id: UUID,
        program_name: str,
        is_active: bool,
        policy_notes: str,
        now: datetime,
        events: tuple[DomainEvent, ...],
    ) -> ScoringProgramPolicy: ...

    def upsert_material_scoring_rule(
        self,
        *,
        actor_user_id: UUID,
        material_id: UUID,
        points_per_unit: Decimal,
        is_enabled: bool,
        rule_description: str | None,
        now: datetime,
        events: tuple[DomainEvent, ...],
    ) -> MaterialScoringRule: ...
