import { describe, expect, it, vi } from "vitest";
import {
  nextOccurrence,
  occurrenceInstant,
  occurrencesBetween,
  parseSchedule,
  type ScheduleInput,
} from "./schedule.js";

const daily: ScheduleInput = {
  startDate: "2026-01-01",
  time: "09:00",
  timeZone: "Asia/Tokyo",
  recurrence: { frequency: "daily" },
};

describe.skipIf(typeof globalThis.Temporal === "undefined")(
  "recurrence",
  () => {
    it("includes the start, uses an exclusive cursor and can jump centuries", () => {
      const s = {
        ...daily,
        recurrence: { frequency: "daily" as const, interval: 3 },
      };
      expect(nextOccurrence(s)).toEqual({ ok: true, value: "2026-01-01" });
      expect(nextOccurrence(s, "2025-12-31")).toEqual({
        ok: true,
        value: "2026-01-01",
      });
      expect(nextOccurrence(s, "2026-01-01")).toEqual({
        ok: true,
        value: "2026-01-04",
      });
      expect(nextOccurrence(daily, "9000-01-01")).toEqual({
        ok: true,
        value: "9000-01-02",
      });
    });

    it("anchors alternate weeks to the start's Monday and sorts weekdays without mutation", () => {
      const weekdays = [5, 1];
      const s = {
        ...daily,
        startDate: "2026-01-07",
        recurrence: { frequency: "weekly" as const, interval: 2, weekdays },
      };
      expect(occurrencesBetween(s, "2026-01-01", "2026-02-01")).toEqual({
        ok: true,
        value: ["2026-01-09", "2026-01-19", "2026-01-23"],
      });
      expect(weekdays).toEqual([5, 1]);
      expect(nextOccurrence({ ...s, until: "2026-01-08" })).toEqual({
        ok: true,
        value: null,
      });
    });

    it("constrains month ends without drifting", () => {
      const s = {
        ...daily,
        startDate: "2028-01-31",
        recurrence: { frequency: "monthly" as const },
      };
      expect(occurrencesBetween(s, "2028-01-01", "2028-04-30")).toEqual({
        ok: true,
        value: ["2028-01-31", "2028-02-29", "2028-03-31", "2028-04-30"],
      });
      expect(
        nextOccurrence(
          { ...s, recurrence: { frequency: "monthly", interval: 2 } },
          "2028-02-29",
        ),
      ).toEqual({ ok: true, value: "2028-03-31" });
    });

    it("restores leap day in leap years", () => {
      const s = {
        ...daily,
        startDate: "2024-02-29",
        recurrence: { frequency: "yearly" as const },
      };
      expect(occurrencesBetween(s, "2025-01-01", "2028-12-31")).toEqual({
        ok: true,
        value: ["2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"],
      });
    });

    it("includes until, handles exhaustion and supports the ISO date bounds", () => {
      expect(
        occurrencesBetween(
          { ...daily, until: "2026-01-02" },
          "2026-01-01",
          "2026-01-10",
        ),
      ).toEqual({ ok: true, value: ["2026-01-01", "2026-01-02"] });
      expect(nextOccurrence(daily, "9999-12-31")).toEqual({
        ok: true,
        value: null,
      });
      expect(
        nextOccurrence(
          {
            ...daily,
            startDate: "9999-12-31",
            recurrence: { frequency: "yearly" },
          },
          "9999-12-30",
        ),
      ).toEqual({ ok: true, value: "9999-12-31" });
      expect(
        occurrencesBetween(
          { ...daily, startDate: "0000-01-01" },
          "0000-01-01",
          "0000-01-01",
        ),
      ).toEqual({ ok: true, value: ["0000-01-01"] });
    });

    it("bounds expansion without silent truncation", () => {
      expect(occurrencesBetween(daily, "2026-01-01", "2026-01-02", 2).ok).toBe(
        true,
      );
      expect(occurrencesBetween(daily, "2026-01-01", "2026-01-03", 2).ok).toBe(
        false,
      );
      expect(occurrencesBetween(daily, "2026-02-01", "2026-01-01").ok).toBe(
        false,
      );
      expect(occurrencesBetween(daily, "2026-01-01", "2026-01-02", 0).ok).toBe(
        false,
      );
    });

    it.each([
      { startDate: "2026-02-30" },
      { timeZone: "Mars/Olympus" },
      { time: "24:00" },
      { recurrence: { frequency: "daily", interval: 0 } },
      { recurrence: { frequency: "weekly", weekdays: [] } },
      { recurrence: { frequency: "weekly", weekdays: [1, 1] } },
      { recurrence: { frequency: "weekly", weekdays: [8] } },
      { until: "2025-01-01" },
    ])("rejects invalid schedule %j", (patch) => {
      expect(parseSchedule({ ...daily, ...patch }).ok).toBe(false);
    });

    it("validates cursors and supplies defaults", () => {
      expect(nextOccurrence(daily, "invalid").ok).toBe(false);
      const result = parseSchedule({
        startDate: "2026-01-01",
        timeZone: "UTC",
        recurrence: { frequency: "daily" },
      });
      expect(result.ok && result.value.time).toBe("00:00");
      expect(result.ok && result.value.recurrence.interval).toBe(1);
    });
  },
);

describe.skipIf(typeof globalThis.Temporal === "undefined")(
  "time zones",
  () => {
    it("maps Tokyo local time to UTC", () => {
      expect(occurrenceInstant(daily, "2026-01-01")).toEqual({
        ok: true,
        value: "2026-01-01T00:00:00.000Z",
      });
    });
    it("moves a DST gap forward and restores the wall time the next day", () => {
      const s = { ...daily, timeZone: "America/New_York", time: "02:30" };
      expect(occurrenceInstant(s, "2026-03-08")).toEqual({
        ok: true,
        value: "2026-03-08T07:30:00.000Z",
      });
      expect(occurrenceInstant(s, "2026-03-09")).toEqual({
        ok: true,
        value: "2026-03-09T06:30:00.000Z",
      });
    });
    it("chooses the earlier instant in a DST fold", () => {
      expect(
        occurrenceInstant(
          { ...daily, timeZone: "America/New_York", time: "01:30" },
          "2026-11-01",
        ),
      ).toEqual({ ok: true, value: "2026-11-01T05:30:00.000Z" });
    });
  },
);

it("returns a validation failure when Temporal is unavailable", () => {
  vi.stubGlobal("Temporal", undefined);
  try {
    expect(parseSchedule(daily)).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
    expect(nextOccurrence(daily).ok).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
