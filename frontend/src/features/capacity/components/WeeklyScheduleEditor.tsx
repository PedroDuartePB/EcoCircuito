import React, { useMemo, useState } from "react";
import { AlertCircle, CalendarRange, CheckCircle2, Copy } from "lucide-react";
import { type WeekDayKey, type WeeklyOpeningHours } from "../../../shared/types/domain";
import {
  formatDayScheduleText,
  formatWeeklySummary,
  getWeeklyDayRows,
  HOLIDAY_VARIATION_NOTICE,
  WEEK_DAY_LABELS_PT,
  WEEK_DAY_ORDER,
} from "../../../shared/utils/openingHours";

interface WeeklyScheduleEditorProps {
  pointId: string;
  draftWeeklyHours: WeeklyOpeningHours;
  isSaving: boolean;
  onChangeDayMode: (
    day: WeekDayKey,
    option: "NOT_INFORMED" | "CLOSED" | "OPEN_24H" | "CUSTOM_1" | "CUSTOM_2"
  ) => void;
  onChangeDayInterval: (
    day: WeekDayKey,
    index: number,
    field: "start" | "end",
    value: string
  ) => void;
  onApplyScheduleToDays: (sourceDay: WeekDayKey, targetDays: WeekDayKey[]) => void;
  onSubmit: (e: React.FormEvent) => void;
}

const START_HOURS = Array.from({ length: 24 }, (_, idx) => String(idx).padStart(2, "0"));
const END_HOURS = Array.from({ length: 25 }, (_, idx) => String(idx).padStart(2, "0"));
const QUARTER_MINUTES = ["00", "15", "30", "45"];
const ALL_MINUTES = Array.from({ length: 60 }, (_, idx) => String(idx).padStart(2, "0"));
const WEEKDAYS_MON_TO_FRI: readonly WeekDayKey[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
];

function splitTimeParts(raw: string): { hour: string; minute: string } {
  const clean = raw.trim();
  if (!/^\d{2}:\d{2}$/.test(clean)) {
    return { hour: "", minute: "" };
  }
  const [hour, minute] = clean.split(":");
  return { hour, minute };
}

export const WeeklyScheduleEditor: React.FC<WeeklyScheduleEditorProps> = ({
  pointId,
  draftWeeklyHours,
  isSaving,
  onChangeDayMode,
  onChangeDayInterval,
  onApplyScheduleToDays,
  onSubmit,
}) => {
  const [advancedMinuteMode, setAdvancedMinuteMode] = useState(false);
  const [copySourceDay, setCopySourceDay] = useState<WeekDayKey>("monday");
  const [copyTargetDays, setCopyTargetDays] = useState<WeekDayKey[]>([
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
  ]);
  const [batchFeedback, setBatchFeedback] = useState<string | null>(null);
  const [batchWarning, setBatchWarning] = useState<string | null>(null);
  const [pendingOverwrite, setPendingOverwrite] = useState<{
    actionLabel: string;
    sourceDay: WeekDayKey;
    targetDays: WeekDayKey[];
    occupiedLabels: string[];
  } | null>(null);

  const previewSummary = useMemo(
    () => formatWeeklySummary(draftWeeklyHours),
    [draftWeeklyHours]
  );
  const previewRows = useMemo(
    () => getWeeklyDayRows(draftWeeklyHours),
    [draftWeeklyHours]
  );

  const handleSelectHour = (
    day: WeekDayKey,
    index: number,
    field: "start" | "end",
    currentValue: string,
    nextHour: string
  ) => {
    if (!nextHour) {
      onChangeDayInterval(day, index, field, "");
      return;
    }
    const { minute } = splitTimeParts(currentValue);
    const resolvedMinute = nextHour === "24" ? "00" : minute || "00";
    onChangeDayInterval(day, index, field, `${nextHour}:${resolvedMinute}`);
  };

  const handleSelectMinute = (
    day: WeekDayKey,
    index: number,
    field: "start" | "end",
    currentValue: string,
    nextMinute: string
  ) => {
    if (!nextMinute) {
      onChangeDayInterval(day, index, field, "");
      return;
    }
    const { hour } = splitTimeParts(currentValue);
    if (!hour) {
      return;
    }
    const resolvedMinute = hour === "24" ? "00" : nextMinute;
    onChangeDayInterval(day, index, field, `${hour}:${resolvedMinute}`);
  };

  const requestBatchCopy = (
    sourceDay: WeekDayKey,
    targetDays: WeekDayKey[],
    actionLabel: string
  ) => {
    setBatchFeedback(null);
    setBatchWarning(null);
    setPendingOverwrite(null);

    const sourceSchedule = draftWeeklyHours[sourceDay];
    if (!sourceSchedule || sourceSchedule.mode === "NOT_INFORMED") {
      setBatchWarning(
        `Configure primeiro um horário para ${WEEK_DAY_LABELS_PT[sourceDay]} antes de replicar.`
      );
      return;
    }
    if (
      sourceSchedule.mode === "CUSTOM" &&
      sourceSchedule.intervals.some((it) => !it.start.trim() || !it.end.trim())
    ) {
      setBatchWarning(
        `Preencha todos os horários de ${WEEK_DAY_LABELS_PT[sourceDay]} antes de copiar.`
      );
      return;
    }

    const validTargets = targetDays.filter((d) => d !== sourceDay);
    if (validTargets.length === 0) {
      setBatchWarning("Selecione pelo menos um dia de destino diferente da origem.");
      return;
    }

    const occupied = validTargets.filter(
      (d) => draftWeeklyHours[d] && draftWeeklyHours[d].mode !== "NOT_INFORMED"
    );
    if (occupied.length > 0) {
      setPendingOverwrite({
        actionLabel,
        sourceDay,
        targetDays: validTargets,
        occupiedLabels: occupied.map((d) => WEEK_DAY_LABELS_PT[d]),
      });
      return;
    }

    onApplyScheduleToDays(sourceDay, validTargets);
    setBatchFeedback(
      `${actionLabel}: horário de ${WEEK_DAY_LABELS_PT[sourceDay]} aplicado com sucesso.`
    );
  };

  const toggleCopyTarget = (day: WeekDayKey) => {
    setPendingOverwrite(null);
    setCopyTargetDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-busy={isSaving}
      className="p-4 rounded-2xl bg-surface-subtle border border-edge-subtle space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h5 className="text-xs font-extrabold uppercase tracking-wider text-ink-heading">
            Horários semanais (seleção em formato 24h)
          </h5>
          <p className="text-[11px] text-ink-muted mt-0.5">{HOLIDAY_VARIATION_NOTICE}</p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-base cursor-pointer">
          <input
            type="checkbox"
            checked={advancedMinuteMode}
            onChange={(e) => setAdvancedMinuteMode(e.target.checked)}
            className="rounded border-edge-strong"
          />
          <span>Modo avançado (precisão de 1 minuto)</span>
        </label>
      </div>

      {/* Ações rápidas: Segunda a Sexta e Cópia explícita */}
      <div className="p-3 rounded-xl bg-surface-card border border-edge-subtle space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted inline-flex items-center gap-1.5">
            <CalendarRange className="w-3.5 h-3.5 text-ink-accent" />
            Atalhos semanais (sem sobrescrever sem aviso)
          </span>
          <button
            type="button"
            onClick={() =>
              requestBatchCopy(
                "monday",
                WEEKDAYS_MON_TO_FRI.filter((d) => d !== "monday"),
                "Aplicar de segunda a sexta"
              )
            }
            className="px-3 py-1.5 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-strong text-xs font-bold text-ink-base inline-flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5 text-ink-accent" />
            <span>Aplicar de segunda a sexta</span>
          </button>
        </div>

        <div className="pt-2 border-t border-edge-subtle space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={`hours-copy-source-${pointId}`}
              className="text-xs font-semibold text-ink-base"
            >
              Copiar horário de:
            </label>
            <select
              id={`hours-copy-source-${pointId}`}
              aria-label="Dia de origem para cópia"
              value={copySourceDay}
              onChange={(e) => {
                const nextSource = e.target.value as WeekDayKey;
                setCopySourceDay(nextSource);
                setPendingOverwrite(null);
              }}
              className="px-2.5 py-1 rounded-xl bg-surface-subtle border border-edge-strong text-xs font-semibold text-ink-base"
            >
              {WEEK_DAY_ORDER.map((d) => (
                <option key={d} value={d}>
                  {WEEK_DAY_LABELS_PT[d]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                requestBatchCopy(
                  copySourceDay,
                  copyTargetDays,
                  "Copiar horário para outros dias"
                )
              }
              className="px-3 py-1.5 rounded-xl bg-surface-subtle hover:bg-surface-muted border border-edge-strong text-xs font-bold text-ink-base"
            >
              Copiar horário para outros dias
            </button>
          </div>

          <div
            role="group"
            aria-label="Selecionar dias de destino para cópia"
            className="flex flex-wrap gap-3 text-xs text-ink-base"
          >
            {WEEK_DAY_ORDER.filter((d) => d !== copySourceDay).map((d) => (
              <label key={d} className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={copyTargetDays.includes(d)}
                  onChange={() => toggleCopyTarget(d)}
                  className="rounded border-edge-strong"
                />
                <span>{WEEK_DAY_LABELS_PT[d]}</span>
              </label>
            ))}
          </div>
        </div>

        {batchWarning && (
          <div
            role="alert"
            className="p-2.5 rounded-xl bg-status-warnBg border border-status-warnBorder text-xs font-semibold text-status-warnFg flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{batchWarning}</span>
          </div>
        )}

        {pendingOverwrite && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-status-warnBg border border-status-warnBorder text-xs text-status-warnFg space-y-2"
          >
            <p className="font-semibold">
              Os seguintes dias já possuem horários preenchidos:{" "}
              <strong>{pendingOverwrite.occupiedLabels.join(", ")}</strong>. Deseja sobrescrever com
              o horário de {WEEK_DAY_LABELS_PT[pendingOverwrite.sourceDay]}?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onApplyScheduleToDays(pendingOverwrite.sourceDay, pendingOverwrite.targetDays);
                  setBatchFeedback(
                    `${pendingOverwrite.actionLabel}: horários atualizados com confirmação.`
                  );
                  setPendingOverwrite(null);
                }}
                className="px-3 py-1 rounded-lg bg-action-primary text-action-primaryFg font-bold"
              >
                Confirmar substituição
              </button>
              <button
                type="button"
                onClick={() => setPendingOverwrite(null)}
                className="px-3 py-1 rounded-lg bg-surface-card border border-edge-strong text-ink-base font-semibold"
              >
                Cancelar substituição
              </button>
            </div>
          </div>
        )}

        {batchFeedback && (
          <div
            role="status"
            aria-live="polite"
            className="p-2.5 rounded-xl bg-status-okBg border border-status-okBorder text-xs font-semibold text-status-okFg flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{batchFeedback}</span>
          </div>
        )}
      </div>

      {/* Seleção dos 7 dias */}
      <div className="space-y-2.5">
        {WEEK_DAY_ORDER.map((day) => {
          const dayLabel = WEEK_DAY_LABELS_PT[day];
          const schedule = draftWeeklyHours[day];
          const selectValue =
            schedule.mode === "CUSTOM"
              ? schedule.intervals.length === 2
                ? "CUSTOM_2"
                : "CUSTOM_1"
              : schedule.mode;

          return (
            <div
              key={day}
              className="p-3 rounded-xl bg-surface-card border border-edge-subtle space-y-2"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <label
                  htmlFor={`adm-hours-mode-${pointId}-${day}`}
                  className="text-xs font-bold text-ink-base"
                >
                  {dayLabel}
                </label>
                <select
                  id={`adm-hours-mode-${pointId}-${day}`}
                  aria-label={`Modo de funcionamento — ${dayLabel}`}
                  value={selectValue}
                  onChange={(e) =>
                    onChangeDayMode(
                      day,
                      e.target.value as
                        | "NOT_INFORMED"
                        | "CLOSED"
                        | "OPEN_24H"
                        | "CUSTOM_1"
                        | "CUSTOM_2"
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-edge-strong text-xs font-semibold text-ink-base"
                >
                  <option value="NOT_INFORMED">Não informado</option>
                  <option value="CUSTOM_1">1 intervalo de horário</option>
                  <option value="CUSTOM_2">2 intervalos de horário</option>
                  <option value="OPEN_24H">Aberto 24 horas</option>
                  <option value="CLOSED">Fechado</option>
                </select>
              </div>

              {schedule.mode === "CUSTOM" ? (
                <div className="space-y-2 pt-1">
                  {schedule.intervals.map((interval, idx) => {
                    const startParts = splitTimeParts(interval.start);
                    const endParts = splitTimeParts(interval.end);
                    const baseMinutes = advancedMinuteMode ? ALL_MINUTES : QUARTER_MINUTES;
                    const startMinuteOptions =
                      startParts.minute && !baseMinutes.includes(startParts.minute)
                        ? [...baseMinutes, startParts.minute].sort()
                        : baseMinutes;
                    const endMinuteOptions =
                      endParts.hour === "24"
                        ? ["00"]
                        : endParts.minute && !baseMinutes.includes(endParts.minute)
                          ? [...baseMinutes, endParts.minute].sort()
                          : baseMinutes;

                    return (
                      <div
                        key={`${day}-${idx}`}
                        className="grid grid-cols-1 md:grid-cols-2 gap-3 p-2.5 rounded-xl bg-surface-subtle border border-edge-subtle"
                      >
                        <div>
                          <span className="block text-[11px] font-semibold text-ink-muted mb-1">
                            {dayLabel} — Início {idx + 1} (24h)
                          </span>
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              aria-label={`${dayLabel} — Hora início ${idx + 1}`}
                              value={startParts.hour}
                              onChange={(e) =>
                                handleSelectHour(day, idx, "start", interval.start, e.target.value)
                              }
                              className="px-2.5 py-1.5 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
                            >
                              <option value="">Hora</option>
                              {START_HOURS.map((h) => (
                                <option key={h} value={h}>
                                  {h}h
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={`${dayLabel} — Minuto início ${idx + 1}`}
                              value={startParts.minute}
                              disabled={!startParts.hour}
                              onChange={(e) =>
                                handleSelectMinute(day, idx, "start", interval.start, e.target.value)
                              }
                              className="px-2.5 py-1.5 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base disabled:opacity-50"
                            >
                              <option value="">Min</option>
                              {startMinuteOptions.map((m) => (
                                <option key={m} value={m}>
                                  {m} min
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <span className="block text-[11px] font-semibold text-ink-muted mb-1">
                            {dayLabel} — Término {idx + 1} (24h)
                          </span>
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              aria-label={`${dayLabel} — Hora término ${idx + 1}`}
                              value={endParts.hour}
                              onChange={(e) =>
                                handleSelectHour(day, idx, "end", interval.end, e.target.value)
                              }
                              className="px-2.5 py-1.5 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base"
                            >
                              <option value="">Hora</option>
                              {END_HOURS.map((h) => (
                                <option key={h} value={h}>
                                  {h}h
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={`${dayLabel} — Minuto término ${idx + 1}`}
                              value={endParts.minute}
                              disabled={!endParts.hour}
                              onChange={(e) =>
                                handleSelectMinute(day, idx, "end", interval.end, e.target.value)
                              }
                              className="px-2.5 py-1.5 rounded-xl bg-surface-card border border-edge-strong text-xs text-ink-base disabled:opacity-50"
                            >
                              <option value="">Min</option>
                              {endMinuteOptions.map((m) => (
                                <option key={m} value={m}>
                                  {m} min
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-ink-muted">
                  Pré-visualização: {formatDayScheduleText(schedule)}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Prévia do resumo semanal antes de salvar */}
      <div
        aria-label="Prévia do resumo semanal"
        className="p-3 rounded-xl bg-surface-card border border-edge-subtle space-y-1.5 text-xs"
      >
        <p className="font-bold text-ink-heading">
          Prévia antes de salvar: <span className="font-normal text-ink-base">{previewSummary}</span>
        </p>
        {previewRows && (
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-0.5 text-[11px] text-ink-muted">
            {previewRows.map((row) => (
              <li key={row.day}>
                <strong className="text-ink-base">{row.label}:</strong> {row.text}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={isSaving}
          className="px-4 py-2 rounded-xl bg-action-primary text-action-primaryFg text-xs font-bold disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isSaving ? "Salvando horários..." : "Salvar horários"}
        </button>
        {isSaving && (
          <span role="status" aria-live="polite" className="text-xs font-semibold text-ink-base">
            Salvando horários...
          </span>
        )}
      </div>
    </form>
  );
};
