import {
  type DayOpeningMode,
  type DayOpeningSchedule,
  type OperatingHours,
  type TimeInterval,
  type WeekDayKey,
  type WeeklyOpeningHours,
} from "../types/domain";

export const WEEK_DAY_ORDER: readonly WeekDayKey[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export const WEEK_DAY_LABELS_PT: Record<WeekDayKey, string> = {
  monday: "Segunda-feira",
  tuesday: "Terça-feira",
  wednesday: "Quarta-feira",
  thursday: "Quinta-feira",
  friday: "Sexta-feira",
  saturday: "Sábado",
  sunday: "Domingo",
};

export const WEEK_DAY_SHORT_PT: Record<WeekDayKey, string> = {
  monday: "Seg",
  tuesday: "Ter",
  wednesday: "Qua",
  thursday: "Qui",
  friday: "Sex",
  saturday: "Sáb",
  sunday: "Dom",
};

export const HOLIDAY_VARIATION_NOTICE =
  "O funcionamento em feriados pode variar (sem cadastro específico de exceções).";

const TIME_24H_START_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const TIME_24H_END_RE = /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/;

const parseMinutes24h = (value: string, isEnd: boolean): number | null => {
  const trimmed = value.trim();
  const regex = isEnd ? TIME_24H_END_RE : TIME_24H_START_RE;
  if (!regex.test(trimmed)) {
    return null;
  }
  const [hh, mm] = trimmed.split(":").map(Number);
  return hh * 60 + mm;
};

export const createEmptyWeeklyHours = (): WeeklyOpeningHours => ({
  monday: { mode: "NOT_INFORMED", intervals: [] },
  tuesday: { mode: "NOT_INFORMED", intervals: [] },
  wednesday: { mode: "NOT_INFORMED", intervals: [] },
  thursday: { mode: "NOT_INFORMED", intervals: [] },
  friday: { mode: "NOT_INFORMED", intervals: [] },
  saturday: { mode: "NOT_INFORMED", intervals: [] },
  sunday: { mode: "NOT_INFORMED", intervals: [] },
});

export const cloneWeeklyHours = (source?: WeeklyOpeningHours | null): WeeklyOpeningHours => {
  const base = createEmptyWeeklyHours();
  if (!source) {
    return base;
  }
  for (const day of WEEK_DAY_ORDER) {
    const entry = source[day];
    if (!entry) continue;
    const mode: DayOpeningMode = entry.mode ?? "NOT_INFORMED";
    const intervals: TimeInterval[] = Array.isArray(entry.intervals)
      ? entry.intervals.slice(0, 2).map((it) => ({
          start: String(it.start ?? ""),
          end: String(it.end ?? ""),
        }))
      : [];
    base[day] = {
      mode,
      intervals: mode === "CUSTOM" ? intervals : [],
    };
  }
  return base;
};

export const isAllDaysNotInformed = (weekly?: WeeklyOpeningHours | null): boolean => {
  if (!weekly) {
    return true;
  }
  return WEEK_DAY_ORDER.every((day) => !weekly[day] || weekly[day].mode === "NOT_INFORMED");
};

export const validateAndNormalizeWeeklyHours = (
  weekly: WeeklyOpeningHours
): { normalized: WeeklyOpeningHours | null; error: string | null } => {
  const normalized = createEmptyWeeklyHours();

  for (const day of WEEK_DAY_ORDER) {
    const label = WEEK_DAY_LABELS_PT[day];
    const schedule = weekly[day];
    if (!schedule) {
      return { normalized: null, error: `${label}: configuração de horário ausente.` };
    }
    if (
      schedule.mode === "NOT_INFORMED" ||
      schedule.mode === "CLOSED" ||
      schedule.mode === "OPEN_24H"
    ) {
      normalized[day] = { mode: schedule.mode, intervals: [] };
      continue;
    }

    if (!schedule.intervals || schedule.intervals.length < 1 || schedule.intervals.length > 2) {
      return {
        normalized: null,
        error: `${label}: informe 1 ou 2 intervalos no formato 24h (HH:MM).`,
      };
    }

    const parsedList: Array<{ startMin: number; endMin: number; interval: TimeInterval }> = [];
    for (let idx = 0; idx < schedule.intervals.length; idx += 1) {
      const raw = schedule.intervals[idx];
      const start = raw.start.trim();
      const end = raw.end.trim();
      if (!start || !end) {
        return {
          normalized: null,
          error: `${label}: preencha início e fim do intervalo ${idx + 1} em formato 24h (HH:MM).`,
        };
      }
      const startMin = parseMinutes24h(start, false);
      const endMin = parseMinutes24h(end, true);
      if (startMin === null || endMin === null) {
        return {
          normalized: null,
          error: `${label}: horário inválido no intervalo ${idx + 1}. Use formato 24h HH:MM.`,
        };
      }
      if (endMin <= startMin) {
        return {
          normalized: null,
          error: `${label}: no intervalo ${idx + 1}, o fim (${end}) deve ser maior que o início (${start}).`,
        };
      }
      parsedList.push({ startMin, endMin, interval: { start, end } });
    }

    parsedList.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    if (parsedList.length === 2) {
      const [first, second] = parsedList;
      if (first.endMin > second.startMin || (first.startMin === second.startMin && first.endMin === second.endMin)) {
        return {
          normalized: null,
          error: `${label}: os dois intervalos informados não podem se sobrepor.`,
        };
      }
    }

    normalized[day] = {
      mode: "CUSTOM",
      intervals: parsedList.map((item) => item.interval),
    };
  }

  return { normalized, error: null };
};

export const formatDayScheduleText = (schedule?: DayOpeningSchedule | null): string => {
  if (!schedule || schedule.mode === "NOT_INFORMED") {
    return "Horário não informado";
  }
  if (schedule.mode === "CLOSED") {
    return "Fechado";
  }
  if (schedule.mode === "OPEN_24H") {
    return "Aberto 24 horas";
  }
  if (schedule.intervals.length === 0) {
    return "Horário não informado";
  }
  return schedule.intervals.map((it) => `${it.start}–${it.end}`).join(" e ");
};

const formatCompactDayToken = (schedule?: DayOpeningSchedule | null): string => {
  if (!schedule || schedule.mode === "NOT_INFORMED") {
    return "Não informado";
  }
  if (schedule.mode === "CLOSED") {
    return "Fechado";
  }
  if (schedule.mode === "OPEN_24H") {
    return "24h";
  }
  return schedule.intervals.length > 0
    ? schedule.intervals.map((it) => `${it.start}–${it.end}`).join(", ")
    : "Não informado";
};

export const formatWeeklySummary = (weekly?: WeeklyOpeningHours | null): string => {
  if (!weekly || isAllDaysNotInformed(weekly)) {
    return "Horário não informado";
  }

  const tokens = WEEK_DAY_ORDER.map((day) => ({
    day,
    token: formatCompactDayToken(weekly[day]),
  }));

  const unique = new Set(tokens.map((t) => t.token));
  if (unique.size === 1) {
    const only = tokens[0].token;
    if (only === "Fechado") return "Fechado todos os dias";
    if (only === "24h") return "Aberto 24 horas (todos os dias)";
  }

  const groups: Array<{ start: WeekDayKey; end: WeekDayKey; token: string }> = [];
  for (const item of tokens) {
    const prev = groups[groups.length - 1];
    if (prev && prev.token === item.token) {
      prev.end = item.day;
    } else {
      groups.push({ start: item.day, end: item.day, token: item.token });
    }
  }

  return groups
    .map((grp) => {
      const label =
        grp.start === grp.end
          ? WEEK_DAY_SHORT_PT[grp.start]
          : `${WEEK_DAY_SHORT_PT[grp.start]} a ${WEEK_DAY_SHORT_PT[grp.end]}`;
      return `${label}: ${grp.token}`;
    })
    .join("; ");
};

export const formatLegacyOrUnknownHours = (raw?: string | null): string => {
  const clean = (raw ?? "").trim();
  if (!clean) {
    return "Horário não informado";
  }
  const normalized = clean.toLowerCase();
  if (
    normalized === "não informado" ||
    normalized === "nao informado" ||
    normalized === "horário não informado" ||
    normalized === "horario nao informado" ||
    normalized === "a confirmar"
  ) {
    return "Horário não informado";
  }
  return clean;
};

export const formatCompactOperatingHours = (operatingHours?: OperatingHours | null): string => {
  if (!operatingHours) {
    return "Horário não informado";
  }
  if (operatingHours.weeklyHours && !isAllDaysNotInformed(operatingHours.weeklyHours)) {
    return formatWeeklySummary(operatingHours.weeklyHours);
  }
  return formatLegacyOrUnknownHours(operatingHours.weekdays);
};

export const getWeeklyDayRows = (
  weekly?: WeeklyOpeningHours | null
): Array<{ day: WeekDayKey; label: string; text: string; mode: DayOpeningMode }> | null => {
  if (!weekly || isAllDaysNotInformed(weekly)) {
    return null;
  }
  return WEEK_DAY_ORDER.map((day) => {
    const entry = weekly[day];
    return {
      day,
      label: WEEK_DAY_LABELS_PT[day],
      text: formatDayScheduleText(entry),
      mode: entry?.mode ?? "NOT_INFORMED",
    };
  });
};
