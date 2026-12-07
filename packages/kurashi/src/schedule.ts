import {
  domainError,
  err,
  ok,
  parseWith,
  type Result,
} from "@utakatakyosui/utils-core";
import { z } from "zod";

const date = z.iso.date();
const interval = z.number().int().min(1).max(10000).default(1);
export const RecurrenceSchema = z.discriminatedUnion("frequency", [
  z.strictObject({ frequency: z.literal("daily"), interval }).readonly(),
  z
    .strictObject({
      frequency: z.literal("weekly"),
      interval,
      weekdays: z
        .array(z.number().int().min(1).max(7))
        .min(1)
        .max(7)
        .refine(
          (days) => new Set(days).size === days.length,
          "Weekdays must be unique",
        )
        .readonly(),
    })
    .readonly(),
  z.strictObject({ frequency: z.literal("monthly"), interval }).readonly(),
  z.strictObject({ frequency: z.literal("yearly"), interval }).readonly(),
]);
export type Recurrence = z.infer<typeof RecurrenceSchema>;

export function validZone(zone: string): boolean {
  try {
    Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(zone);
    return true;
  } catch {
    return false;
  }
}

/** ISO calendar only. Weekdays use ISO numbering: Monday = 1, Sunday = 7. */
export const ScheduleSchema = z
  .strictObject({
    startDate: date,
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .default("00:00"),
    timeZone: z
      .string()
      .min(1)
      .refine(validZone, "Invalid time zone (Temporal is required)"),
    recurrence: RecurrenceSchema,
    until: date.exactOptional(),
  })
  .refine((s) => s.until === undefined || s.until >= s.startDate, {
    message: "until must be on or after startDate",
    path: ["until"],
  })
  .readonly();
export type Schedule = z.infer<typeof ScheduleSchema>;
export type ScheduleInput = z.input<typeof ScheduleSchema>;

export function parseSchedule(input: unknown): Result<Schedule> {
  return parseWith(ScheduleSchema, input);
}

export function temporalFailure(cause: unknown): Result<never> {
  return err(
    domainError(
      "VALIDATION_FAILED",
      cause instanceof Error ? cause.message : String(cause),
    ),
  );
}

/** First occurrence strictly after `after`; omit it to include startDate. */
export function nextOccurrence(
  schedule: ScheduleInput,
  after?: string,
): Result<string | null> {
  const checked = parseSchedule(schedule);
  if (!checked.ok) return checked;
  if (after !== undefined) {
    const parsed = parseWith(date, after);
    if (!parsed.ok) return parsed;
  }
  try {
    const s = checked.value;
    const start = Temporal.PlainDate.from(s.startDate);
    const end = Temporal.PlainDate.from(s.until ?? "9999-12-31");
    if (after !== undefined && Temporal.PlainDate.compare(after, end) >= 0)
      return ok(null);
    const lower =
      after === undefined || after < s.startDate
        ? start
        : Temporal.PlainDate.from(after).add({ days: 1 });
    if (Temporal.PlainDate.compare(lower, end) > 0) return ok(null);
    const r = s.recurrence;
    let candidate: Temporal.PlainDate;
    if (r.frequency === "daily") {
      const days = start.until(lower, { largestUnit: "day" }).days;
      candidate = start.add({
        days: Math.ceil(days / r.interval) * r.interval,
      });
    } else if (r.frequency === "weekly") {
      const monday = start.subtract({ days: start.dayOfWeek - 1 });
      const days = monday.until(lower, { largestUnit: "day" }).days;
      let week = Math.floor(days / 7);
      week = Math.ceil(week / r.interval) * r.interval;
      const weekdays = [...r.weekdays].sort((a, b) => a - b);
      const candidates = weekdays.map((day) =>
        monday.add({ weeks: week, days: day - 1 }),
      );
      candidate =
        candidates.find((d) => Temporal.PlainDate.compare(d, lower) >= 0) ??
        monday.add({ weeks: week + r.interval, days: (weekdays[0] ?? 1) - 1 });
    } else {
      const periods =
        r.frequency === "monthly"
          ? (lower.year - start.year) * 12 + lower.month - start.month
          : lower.year - start.year;
      let index = Math.floor(periods / r.interval);
      const at = (n: number) =>
        start.add(
          r.frequency === "monthly"
            ? { months: n * r.interval }
            : { years: n * r.interval },
          { overflow: "constrain" },
        );
      candidate = at(index);
      if (Temporal.PlainDate.compare(candidate, lower) < 0)
        candidate = at(++index);
    }
    return ok(
      Temporal.PlainDate.compare(candidate, end) > 0
        ? null
        : candidate.toString(),
    );
  } catch (cause) {
    return temporalFailure(cause);
  }
}

/** Inclusive range. Fails rather than silently truncating; at most 1000 results per call. */
export function occurrencesBetween(
  schedule: ScheduleInput,
  from: string,
  to: string,
  limit = 1000,
): Result<readonly string[]> {
  const range = parseWith(
    z
      .strictObject({
        from: date,
        to: date,
        limit: z.number().int().min(1).max(1000),
      })
      .refine((r) => r.from <= r.to, "from must be on or before to"),
    { from, to, limit },
  );
  if (!range.ok) return range;
  try {
    const dates: string[] = [];
    // Year 0000 is valid ISO input; the preceding year isn't accepted by z.iso.date().
    let next =
      from === "0000-01-01"
        ? nextOccurrence(schedule)
        : nextOccurrence(
            schedule,
            Temporal.PlainDate.from(from).subtract({ days: 1 }).toString(),
          );
    while (next.ok && next.value !== null && next.value <= to) {
      if (dates.length === limit)
        return err(
          domainError(
            "VALIDATION_FAILED",
            "Occurrence limit exceeded; narrow the date range",
          ),
        );
      dates.push(next.value);
      next = nextOccurrence(schedule, next.value);
    }
    return next.ok ? ok(dates) : next;
  } catch (cause) {
    return temporalFailure(cause);
  }
}

/** Resolves an occurrence to a UTC instant. DST gaps move forward; folds use the earlier instant. */
export function occurrenceInstant(
  schedule: ScheduleInput,
  occurrenceDate: string,
): Result<string> {
  const checked = parseSchedule(schedule);
  if (!checked.ok) return checked;
  const parsed = parseWith(date, occurrenceDate);
  if (!parsed.ok) return parsed;
  try {
    const s = checked.value;
    const value = Temporal.PlainDate.from(occurrenceDate)
      .toPlainDateTime(s.time)
      .toZonedDateTime(s.timeZone, { disambiguation: "compatible" });
    return ok(value.toInstant().toString({ fractionalSecondDigits: 3 }));
  } catch (cause) {
    return temporalFailure(cause);
  }
}
