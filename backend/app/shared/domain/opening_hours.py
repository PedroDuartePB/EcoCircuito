from __future__ import annotations

import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from enum import StrEnum
from typing import Any

_TIME_24H_START_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")
_TIME_24H_END_RE = re.compile(r"^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$")


class WeekDayKey(StrEnum):
    """Dias da semana em ordem fixa (segunda a domingo)."""

    MONDAY = "monday"
    TUESDAY = "tuesday"
    WEDNESDAY = "wednesday"
    THURSDAY = "thursday"
    FRIDAY = "friday"
    SATURDAY = "saturday"
    SUNDAY = "sunday"


WEEK_DAY_ORDER: tuple[WeekDayKey, ...] = (
    WeekDayKey.MONDAY,
    WeekDayKey.TUESDAY,
    WeekDayKey.WEDNESDAY,
    WeekDayKey.THURSDAY,
    WeekDayKey.FRIDAY,
    WeekDayKey.SATURDAY,
    WeekDayKey.SUNDAY,
)

WEEK_DAY_LABELS_PT: dict[WeekDayKey, str] = {
    WeekDayKey.MONDAY: "Segunda-feira",
    WeekDayKey.TUESDAY: "Terça-feira",
    WeekDayKey.WEDNESDAY: "Quarta-feira",
    WeekDayKey.THURSDAY: "Quinta-feira",
    WeekDayKey.FRIDAY: "Sexta-feira",
    WeekDayKey.SATURDAY: "Sábado",
    WeekDayKey.SUNDAY: "Domingo",
}

WEEK_DAY_SHORT_PT: dict[WeekDayKey, str] = {
    WeekDayKey.MONDAY: "Seg",
    WeekDayKey.TUESDAY: "Ter",
    WeekDayKey.WEDNESDAY: "Qua",
    WeekDayKey.THURSDAY: "Qui",
    WeekDayKey.FRIDAY: "Sex",
    WeekDayKey.SATURDAY: "Sáb",
    WeekDayKey.SUNDAY: "Dom",
}


class DayOpeningMode(StrEnum):
    """Estados explícitos de funcionamento para cada dia da semana."""

    NOT_INFORMED = "NOT_INFORMED"
    CLOSED = "CLOSED"
    OPEN_24H = "OPEN_24H"
    CUSTOM = "CUSTOM"


@dataclass(frozen=True, kw_only=True)
class TimeInterval:
    """Intervalo de funcionamento em formato 24 horas (HH:MM)."""

    start: str
    end: str

    def to_dict(self) -> dict[str, str]:
        return {"start": self.start, "end": self.end}


@dataclass(frozen=True, kw_only=True)
class DayOpeningSchedule:
    """Configuração de funcionamento para um único dia da semana."""

    mode: DayOpeningMode
    intervals: tuple[TimeInterval, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "mode": self.mode.value,
            "intervals": [interval.to_dict() for interval in self.intervals],
        }


def _parse_minutes(value: str, *, is_end: bool, day_label: str) -> int:
    clean = value.strip()
    pattern = _TIME_24H_END_RE if is_end else _TIME_24H_START_RE
    if not pattern.match(clean):
        raise ValueError(
            f"{day_label}: horário '{value}' inválido. Utilize o formato 24h HH:MM."
        )
    hour_str, minute_str = clean.split(":", maxsplit=1)
    return int(hour_str) * 60 + int(minute_str)


def validate_and_normalize_weekly_hours(
    raw: Mapping[str, Any],
    *,
    error_factory: Callable[[str], Exception] = ValueError,
) -> dict[str, dict[str, Any]]:
    """Valida os 7 dias da semana, intervalos 24h e ausência de sobreposições."""
    expected_keys = {day.value for day in WEEK_DAY_ORDER}
    provided_keys = set(raw.keys())
    if provided_keys != expected_keys:
        missing = sorted(expected_keys - provided_keys)
        extra = sorted(provided_keys - expected_keys)
        parts: list[str] = []
        if missing:
            parts.append(f"dias ausentes: {', '.join(missing)}")
        if extra:
            parts.append(f"campos não reconhecidos: {', '.join(extra)}")
        raise error_factory(
            "A grade semanal deve informar exatamente os sete dias da semana "
            f"({'; '.join(parts)})."
        )

    normalized: dict[str, dict[str, Any]] = {}
    for day in WEEK_DAY_ORDER:
        day_label = WEEK_DAY_LABELS_PT[day]
        entry = raw.get(day.value)
        if not isinstance(entry, Mapping):
            raise error_factory(f"{day_label}: estrutura de horário inválida.")

        allowed_day_keys = {"mode", "intervals"}
        unknown_day_keys = set(entry.keys()) - allowed_day_keys
        if unknown_day_keys:
            raise error_factory(
                f"{day_label}: campos desconhecidos ({', '.join(sorted(unknown_day_keys))})."
            )

        raw_mode = entry.get("mode")
        try:
            mode = DayOpeningMode(str(raw_mode))
        except ValueError as exc:
            raise error_factory(f"{day_label}: modo de funcionamento inválido.") from exc

        raw_intervals = entry.get("intervals", [])
        if not isinstance(raw_intervals, Sequence) or isinstance(raw_intervals, (str, bytes)):
            raise error_factory(f"{day_label}: lista de intervalos inválida.")

        if mode in (DayOpeningMode.NOT_INFORMED, DayOpeningMode.CLOSED, DayOpeningMode.OPEN_24H):
            if len(raw_intervals) > 0:
                raise error_factory(
                    f"{day_label}: dias marcados como '{mode.value}' não podem conter intervalos."
                )
            normalized[day.value] = DayOpeningSchedule(mode=mode, intervals=()).to_dict()
            continue

        if len(raw_intervals) < 1 or len(raw_intervals) > 2:
            raise error_factory(
                f"{day_label}: informe 1 ou 2 intervalos de funcionamento em formato 24h."
            )

        parsed_with_minutes: list[tuple[int, int, TimeInterval]] = []
        for idx, item in enumerate(raw_intervals, start=1):
            if not isinstance(item, Mapping):
                raise error_factory(f"{day_label}: intervalo {idx} inválido.")
            if set(item.keys()) != {"start", "end"}:
                raise error_factory(
                    f"{day_label}: intervalo {idx} deve informar apenas 'start' e 'end'."
                )
            start_raw = item.get("start")
            end_raw = item.get("end")
            if not isinstance(start_raw, str) or not isinstance(end_raw, str):
                raise error_factory(
                    f"{day_label}: horários do intervalo {idx} devem ser texto HH:MM."
                )

            try:
                start_min = _parse_minutes(start_raw, is_end=False, day_label=day_label)
                end_min = _parse_minutes(end_raw, is_end=True, day_label=day_label)
            except ValueError as exc:
                raise error_factory(str(exc)) from exc

            if end_min <= start_min:
                raise error_factory(
                    f"{day_label}: o horário de término ({end_raw.strip()}) deve ser "
                    f"posterior ao início ({start_raw.strip()})."
                )
            parsed_with_minutes.append(
                (
                    start_min,
                    end_min,
                    TimeInterval(start=start_raw.strip(), end=end_raw.strip()),
                )
            )

        parsed_with_minutes.sort(key=lambda tup: (tup[0], tup[1]))
        if len(parsed_with_minutes) == 2:
            first_start, first_end, _ = parsed_with_minutes[0]
            second_start, second_end, _ = parsed_with_minutes[1]
            same_span = first_start == second_start and first_end == second_end
            if first_end > second_start or same_span:
                raise error_factory(
                    f"{day_label}: os intervalos de horário informados não podem se sobrepor."
                )

        normalized[day.value] = DayOpeningSchedule(
            mode=mode,
            intervals=tuple(tup[2] for tup in parsed_with_minutes),
        ).to_dict()

    return normalized


def is_all_not_informed(weekly_hours: Mapping[str, Any] | None) -> bool:
    """Retorna True se todos os 7 dias estiverem ausentes ou como NOT_INFORMED."""
    if not weekly_hours:
        return True
    for day in WEEK_DAY_ORDER:
        entry = weekly_hours.get(day.value)
        if not isinstance(entry, Mapping):
            continue
        if entry.get("mode") != DayOpeningMode.NOT_INFORMED.value:
            return False
    return True


def _format_day_descriptor(entry: Mapping[str, Any] | None) -> str:
    if not isinstance(entry, Mapping):
        return "Não informado"
    mode = entry.get("mode")
    if mode == DayOpeningMode.CLOSED.value:
        return "Fechado"
    if mode == DayOpeningMode.OPEN_24H.value:
        return "24h"
    if mode == DayOpeningMode.CUSTOM.value:
        intervals = entry.get("intervals") or []
        formatted = [
            f"{it['start']}-{it['end']}"
            for it in intervals
            if isinstance(it, Mapping) and it.get("start") and it.get("end")
        ]
        return ", ".join(formatted) if formatted else "Não informado"
    return "Não informado"


def format_weekly_hours_summary(
    weekly_hours: Mapping[str, Any] | None,
    *,
    max_length: int = 200,
) -> str:
    """Gera resumo compacto em português brasileiro respeitando o limite da coluna legacy."""
    if is_all_not_informed(weekly_hours) or weekly_hours is None:
        return "Horário não informado"

    descriptors = [
        (day, _format_day_descriptor(weekly_hours.get(day.value))) for day in WEEK_DAY_ORDER
    ]
    unique_values = {desc for _, desc in descriptors}
    if unique_values == {"Fechado"}:
        return "Fechado todos os dias"
    if unique_values == {"24h"}:
        return "Aberto 24 horas (todos os dias)"

    groups: list[tuple[WeekDayKey, WeekDayKey, str]] = []
    for day, desc in descriptors:
        if groups and groups[-1][2] == desc:
            start_day, _, _ = groups[-1]
            groups[-1] = (start_day, day, desc)
        else:
            groups.append((day, day, desc))

    segments: list[str] = []
    for start_day, end_day, desc in groups:
        if start_day == end_day:
            label = WEEK_DAY_SHORT_PT[start_day]
        else:
            label = f"{WEEK_DAY_SHORT_PT[start_day]} a {WEEK_DAY_SHORT_PT[end_day]}"
        segments.append(f"{label}: {desc}")

    full_summary = "; ".join(segments)
    if len(full_summary) <= max_length:
        return full_summary

    # Fallback compacto preservando dias com atendimento configurado se passar de 200 caracteres
    open_segments = [
        seg
        for seg, grp in zip(segments, groups, strict=True)
        if grp[2] != "Não informado"
    ]
    compact = "; ".join(open_segments) if open_segments else full_summary
    if len(compact) <= max_length:
        return compact
    return compact[: max_length - 1].rstrip() + "…"
