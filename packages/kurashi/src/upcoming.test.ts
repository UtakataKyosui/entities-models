import { describe, expect, it } from "vitest";
import {
  archiveTask,
  completeTask,
  pauseTask,
  upcomingOccurrences,
} from "./core.js";
import {
  createTask,
  fixedClock,
  type Result,
  type ScheduleInput,
  sequentialIdGenerator,
} from "./models.js";

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}
const ctx = () => ({
  clock: fixedClock("2026-03-05T00:00:00.000Z"),
  ids: sequentialIdGenerator("task"),
});
const daily = (
  timeZone: string,
  time: string,
  startDate: string,
  until?: string,
): { title: string; schedule: ScheduleInput } => ({
  title: `${timeZone} ${time}`,
  schedule: {
    startDate,
    time,
    timeZone,
    recurrence: { frequency: "daily" },
    ...(until === undefined ? {} : { until }),
  },
});
const summary = (
  rows: readonly { occurrenceDate: string; scheduledAt: string }[],
) => rows.map((row) => `${row.occurrenceDate} ${row.scheduledAt}`);

describe.skipIf(typeof globalThis.Temporal === "undefined")(
  "upcomingOccurrences",
  () => {
    it("merges tasks from different time zones in instant order with a half-open interval", () => {
      const context = ctx();
      const tokyo = unwrap(
        createTask(daily("Asia/Tokyo", "09:00", "2026-01-01"), context),
      );
      const newYork = unwrap(
        createTask(daily("America/New_York", "20:00", "2026-01-01"), context),
      );
      const rows = unwrap(
        upcomingOccurrences(
          [newYork, tokyo],
          "2026-01-01T00:00:00.000Z",
          "2026-01-03T00:00:00.000Z",
        ),
      );
      expect(
        rows.map((row) => [row.taskId, row.occurrenceDate, row.scheduledAt]),
      ).toEqual([
        [tokyo.id, "2026-01-01", "2026-01-01T00:00:00.000Z"],
        [tokyo.id, "2026-01-02", "2026-01-02T00:00:00.000Z"],
        [newYork.id, "2026-01-01", "2026-01-02T01:00:00.000Z"],
      ]);
    });

    it("includes the start instant, excludes the end instant and keeps input order for ties", () => {
      const context = ctx();
      const first = unwrap(
        createTask(daily("Asia/Tokyo", "09:00", "2026-01-01"), context),
      );
      const second = unwrap(
        createTask(daily("UTC", "00:00", "2026-01-01"), context),
      );
      const at = (from: string, to: string) =>
        unwrap(upcomingOccurrences([first, second], from, to)).map(
          (row) => row.taskId,
        );
      expect(
        at("2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.001Z"),
      ).toEqual([first.id, second.id]);
      expect(
        at("2026-01-01T00:00:00.001Z", "2026-01-02T00:00:00.000Z"),
      ).toEqual([]);
      expect(
        at("2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z"),
      ).toEqual([]);
    });

    it("resolves each occurrence from its own date across daylight saving changes", () => {
      const context = ctx();
      const spring = unwrap(
        createTask(daily("America/New_York", "02:30", "2026-03-06"), context),
      );
      expect(
        summary(
          unwrap(
            upcomingOccurrences(
              [spring],
              "2026-03-06T00:00:00.000Z",
              "2026-03-10T00:00:00.000Z",
            ),
          ),
        ),
      ).toEqual([
        "2026-03-06 2026-03-06T07:30:00.000Z",
        "2026-03-07 2026-03-07T07:30:00.000Z",
        "2026-03-08 2026-03-08T07:30:00.000Z",
        "2026-03-09 2026-03-09T06:30:00.000Z",
      ]);
      const fall = unwrap(
        createTask(daily("America/New_York", "01:30", "2026-10-31"), context),
      );
      expect(
        summary(
          unwrap(
            upcomingOccurrences(
              [fall],
              "2026-10-31T00:00:00.000Z",
              "2026-11-03T00:00:00.000Z",
            ),
          ),
        ),
      ).toEqual([
        "2026-10-31 2026-10-31T05:30:00.000Z",
        "2026-11-01 2026-11-01T05:30:00.000Z",
        "2026-11-02 2026-11-02T06:30:00.000Z",
      ]);
    });

    it("starts at the pending occurrence and lists overdue ones inside the interval", () => {
      const context = ctx();
      const task = unwrap(
        createTask(daily("Asia/Tokyo", "09:00", "2026-01-01"), context),
      );
      const advanced = unwrap(completeTask(task, context)).task;
      const range: [string, string] = [
        "2025-12-01T00:00:00.000Z",
        "2026-01-03T00:00:00.000Z",
      ];
      expect(
        unwrap(upcomingOccurrences([advanced], ...range)).map(
          (row) => row.occurrenceDate,
        ),
      ).toEqual(["2026-01-02"]);
      expect(
        unwrap(upcomingOccurrences([task], ...range)).map(
          (row) => row.occurrenceDate,
        ),
      ).toEqual(["2026-01-01", "2026-01-02"]);
    });

    it("reaches a distant interval without walking every earlier occurrence", () => {
      const task = unwrap(
        createTask(daily("Asia/Tokyo", "09:00", "2000-01-01"), ctx()),
      );
      expect(
        unwrap(
          upcomingOccurrences(
            [task],
            "2026-03-01T00:00:00.000Z",
            "2026-03-03T00:00:00.000Z",
            2,
          ),
        ).map((row) => row.occurrenceDate),
      ).toEqual(["2026-03-01", "2026-03-02"]);
    });

    it("excludes paused, archived and exhausted tasks", () => {
      const context = ctx();
      const active = unwrap(
        createTask(daily("UTC", "08:00", "2026-01-01"), context),
      );
      const paused = unwrap(
        pauseTask(
          unwrap(createTask(daily("UTC", "08:00", "2026-01-01"), context)),
          context,
        ),
      );
      const archived = unwrap(
        archiveTask(
          unwrap(createTask(daily("UTC", "08:00", "2026-01-01"), context)),
          context,
        ),
      );
      const exhausted = unwrap(
        completeTask(
          unwrap(
            createTask(
              daily("UTC", "08:00", "2026-01-01", "2026-01-01"),
              context,
            ),
          ),
          context,
        ),
      ).task;
      expect(exhausted.nextDueDate).toBeNull();
      expect(
        unwrap(
          upcomingOccurrences(
            [paused, archived, exhausted, active],
            "2026-01-01T00:00:00.000Z",
            "2026-01-02T00:00:00.000Z",
          ),
        ).map((row) => row.taskId),
      ).toEqual([active.id]);
    });

    it("stops at the end of a finite schedule", () => {
      const task = unwrap(
        createTask(daily("UTC", "08:00", "2026-01-01", "2026-01-02"), ctx()),
      );
      expect(
        unwrap(
          upcomingOccurrences(
            [task],
            "2026-01-01T00:00:00.000Z",
            "2026-02-01T00:00:00.000Z",
          ),
        ),
      ).toHaveLength(2);
    });

    it("fails instead of truncating when the occurrence limit is exceeded", () => {
      const task = unwrap(
        createTask(daily("UTC", "08:00", "2026-01-01"), ctx()),
      );
      const range: [string, string] = [
        "2026-01-01T00:00:00.000Z",
        "2026-01-06T00:00:00.000Z",
      ];
      expect(unwrap(upcomingOccurrences([task], ...range, 5))).toHaveLength(5);
      expect(upcomingOccurrences([task], ...range, 4)).toMatchObject({
        ok: false,
        error: { code: "VALIDATION_FAILED" },
      });
      expect(unwrap(upcomingOccurrences([task], ...range))).toHaveLength(5);
      expect(
        upcomingOccurrences(
          [task],
          "2026-01-01T00:00:00.000Z",
          "2030-01-01T00:00:00.000Z",
        ),
      ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    });

    it("rejects invalid ranges, limits and tasks, and does not modify its input", () => {
      const task = unwrap(
        createTask(daily("UTC", "08:00", "2026-01-01"), ctx()),
      );
      const later = "2026-01-02T00:00:00.000Z";
      const earlier = "2026-01-01T00:00:00.000Z";
      expect(upcomingOccurrences([task], later, earlier).ok).toBe(false);
      expect(upcomingOccurrences([task], "invalid", later).ok).toBe(false);
      expect(upcomingOccurrences([task], earlier, later, 0).ok).toBe(false);
      expect(upcomingOccurrences([task], earlier, later, 1001).ok).toBe(false);
      expect(upcomingOccurrences([task], earlier, later, 1.5).ok).toBe(false);
      expect(
        upcomingOccurrences(
          [{ ...task, nextDueDate: "2026-01-01x" }],
          earlier,
          later,
        ).ok,
      ).toBe(false);
      const tasks = [task];
      const before = structuredClone(tasks);
      unwrap(upcomingOccurrences(tasks, earlier, later));
      expect(tasks).toEqual(before);
    });
  },
);
