import { describe, expect, it } from "vitest";
import {
  archiveTask,
  completeTask,
  dueTasks,
  filterTasks,
  pauseTask,
  resumeTask,
  skipTask,
} from "./core.js";
import {
  createTask,
  fixedClock,
  parseTask,
  parseTaskRecord,
  type Result,
  sequentialIdGenerator,
  updateTask,
} from "./models.js";

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}
const ctx = () => ({
  clock: fixedClock("2026-03-05T00:00:00.000Z"),
  ids: sequentialIdGenerator("task"),
});
const input = {
  title: " 換気扇の掃除 ",
  schedule: {
    startDate: "2026-01-31",
    time: "09:00",
    timeZone: "Asia/Tokyo",
    recurrence: { frequency: "monthly" as const },
  },
};

describe.skipIf(typeof globalThis.Temporal === "undefined")(
  "household tasks",
  () => {
    it("creates JSON-safe validated readonly models and supports shared repositories", async () => {
      const task = unwrap(createTask(input, ctx()));
      expect(task.title).toBe("換気扇の掃除");
      expect(task.nextDueDate).toBe("2026-01-31");
      expect(unwrap(parseTask(JSON.parse(JSON.stringify(task))))).toEqual(task);
      expect(Object.isFrozen(task.schedule.recurrence)).toBe(true);
      const { createInMemoryRepository } = await import("./core.js");
      const repo = createInMemoryRepository<typeof task, typeof task.id>();
      await repo.save(task);
      expect(await repo.get(task.id)).toEqual(task);
    });

    it("resolves one overdue occurrence, records it and preserves the original task", () => {
      const context = ctx();
      const task = unwrap(createTask(input, context));
      const first = unwrap(completeTask(task, context));
      expect(first.task.nextDueDate).toBe("2026-02-28");
      expect(first.record).toMatchObject({
        taskId: task.id,
        occurrenceDate: "2026-01-31",
        outcome: "completed",
        recordedAt: context.clock.now(),
      });
      expect(unwrap(parseTaskRecord(first.record))).toEqual(first.record);
      const second = unwrap(skipTask(first.task, context));
      expect(second.task.nextDueDate).toBe("2026-03-31");
      expect(second.record.outcome).toBe("skipped");
      expect(second.record.id).not.toBe(first.record.id);
      expect(task.nextDueDate).toBe("2026-01-31");
    });

    it("resolves only the intended occurrence and rejects retries against the updated task", () => {
      const context = ctx();
      const task = unwrap(createTask(input, context));
      const first = unwrap(
        completeTask(task, context, { expectedDueDate: "2026-01-31" }),
      );
      expect(first.task.nextDueDate).toBe("2026-02-28");
      expect(first.record.occurrenceDate).toBe("2026-01-31");

      // A retry of the same request reaches the already advanced task.
      for (const retry of [completeTask, skipTask]) {
        const result = retry(first.task, context, {
          expectedDueDate: "2026-01-31",
        });
        expect(result).toMatchObject({
          ok: false,
          error: {
            code: "INVALID_TRANSITION",
            details: {
              expectedDueDate: "2026-01-31",
              nextDueDate: "2026-02-28",
            },
          },
        });
      }
      expect(first.task.nextDueDate).toBe("2026-02-28");

      const skipped = unwrap(
        skipTask(first.task, context, { expectedDueDate: "2026-02-28" }),
      );
      expect(skipped.record).toMatchObject({
        occurrenceDate: "2026-02-28",
        outcome: "skipped",
      });
      expect(skipped.task.nextDueDate).toBe("2026-03-31");
    });

    it("validates the intended occurrence date", () => {
      const task = unwrap(createTask(input, ctx()));
      expect(
        completeTask(task, ctx(), { expectedDueDate: "2026-1-31" }),
      ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    });

    it("exhausts finite schedules and rejects further resolution", () => {
      const context = ctx();
      const task = unwrap(
        createTask(
          { ...input, schedule: { ...input.schedule, until: "2026-01-31" } },
          context,
        ),
      );
      const done = unwrap(completeTask(task, context)).task;
      expect(done.nextDueDate).toBeNull();
      expect(completeTask(done, context)).toMatchObject({
        ok: false,
        error: { code: "INVALID_TRANSITION" },
      });
    });

    it("preserves the pending date across pause/resume and makes archives terminal", () => {
      const context = ctx();
      const task = unwrap(createTask(input, context));
      const paused = unwrap(pauseTask(task, context));
      expect(completeTask(paused, context).ok).toBe(false);
      expect(pauseTask(paused, context).ok).toBe(false);
      const resumed = unwrap(resumeTask(paused, context));
      expect(resumed.nextDueDate).toBe(task.nextDueDate);
      const archived = unwrap(archiveTask(resumed, context));
      expect(resumeTask(archived, context).ok).toBe(false);
      expect(skipTask(archived, context).ok).toBe(false);
    });

    it("compares exact due instants and excludes paused tasks", () => {
      const context = ctx();
      const task = unwrap(createTask(input, context));
      const paused = unwrap(pauseTask(task, context));
      expect(unwrap(dueTasks([task], "2026-01-30T23:59:59.999Z"))).toEqual([]);
      expect(
        unwrap(dueTasks([task, paused], "2026-01-31T00:00:00.000Z")),
      ).toEqual([task]);
      expect(dueTasks([task], "invalid").ok).toBe(false);
    });

    it("edits descriptive fields and filters by status and normalized text", () => {
      const context = ctx();
      const task = unwrap(createTask(input, context));
      const updated = unwrap(
        updateTask(task, { title: "ＡＢＣ", notes: "台所" }, context),
      );
      expect(
        filterTasks([updated], { status: "active", query: "abc" }),
      ).toEqual([updated]);
      expect(
        unwrap(updateTask(updated, { notes: null }, context)),
      ).not.toHaveProperty("notes");
      expect(updateTask(task, { title: " " }, context).ok).toBe(false);
      expect(task.title).toBe("換気扇の掃除");
    });

    it("rejects inconsistent cursors, invalid entity data and invalid injected timestamps", () => {
      const task = unwrap(createTask(input, ctx()));
      expect(parseTask({ ...task, nextDueDate: "2026-02-27" }).ok).toBe(false);
      expect(createTask({ ...input, title: " " }, ctx()).ok).toBe(false);
      expect(
        createTask(input, { ...ctx(), clock: fixedClock("invalid") }).ok,
      ).toBe(false);
      expect(parseTaskRecord({}).ok).toBe(false);
    });
  },
);
