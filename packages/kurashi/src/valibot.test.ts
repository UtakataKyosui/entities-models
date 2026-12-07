import * as v from "valibot";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import {
  TaskIdSchema as ZodTaskIdSchema,
  TaskRecordIdSchema as ZodTaskRecordIdSchema,
  TaskRecordSchema as ZodTaskRecordSchema,
  TaskSchema as ZodTaskSchema,
  TaskStatusSchema as ZodTaskStatusSchema,
} from "./models.js";
import {
  RecurrenceSchema as ZodRecurrenceSchema,
  ScheduleSchema as ZodScheduleSchema,
} from "./schedule.js";
import {
  RecurrenceSchema,
  ScheduleSchema,
  TaskIdSchema,
  TaskRecordIdSchema,
  TaskRecordSchema,
  TaskSchema,
  TaskStatusSchema,
} from "./valibot.js";

const at = "2026-01-02T03:04:05.678Z";
const schedule = {
  startDate: "2026-01-01",
  timeZone: "Asia/Tokyo",
  recurrence: { frequency: "daily" },
};
const task = {
  id: "t1",
  title: " Water plants ",
  status: "active",
  schedule,
  nextDueDate: "2026-01-01",
  createdAt: at,
  updatedAt: at,
};
const record = {
  id: "r1",
  taskId: "t1",
  occurrenceDate: "2026-01-01",
  outcome: "completed",
  recordedAt: at,
};

type Parity = { zod: z.ZodType; valibot: v.GenericSchema; inputs: unknown[] };

const parity: Record<string, Parity> = {
  TaskId: { zod: ZodTaskIdSchema, valibot: TaskIdSchema, inputs: ["a", ""] },
  TaskRecordId: {
    zod: ZodTaskRecordIdSchema,
    valibot: TaskRecordIdSchema,
    inputs: ["a", ""],
  },
  TaskStatus: {
    zod: ZodTaskStatusSchema,
    valibot: TaskStatusSchema,
    inputs: ["active", "paused", "archived", "done"],
  },
  Recurrence: {
    zod: ZodRecurrenceSchema,
    valibot: RecurrenceSchema,
    inputs: [
      { frequency: "daily" },
      { frequency: "daily", interval: 3 },
      { frequency: "daily", interval: 0 },
      { frequency: "daily", interval: 10001 },
      { frequency: "daily", interval: 1.5 },
      { frequency: "daily", interval: undefined },
      { frequency: "daily", extra: 1 },
      { frequency: "weekly", weekdays: [1, 3] },
      { frequency: "weekly", weekdays: [] },
      { frequency: "weekly", weekdays: [1, 1] },
      { frequency: "weekly", weekdays: [0] },
      { frequency: "weekly", weekdays: [8] },
      { frequency: "weekly", weekdays: [1, 2, 3, 4, 5, 6, 7] },
      { frequency: "weekly" },
      { frequency: "monthly", interval: 2 },
      { frequency: "yearly" },
      { frequency: "hourly" },
      {},
    ],
  },
  Schedule: {
    zod: ZodScheduleSchema,
    valibot: ScheduleSchema,
    inputs: [
      schedule,
      { ...schedule, time: "09:30" },
      { ...schedule, time: "24:00" },
      { ...schedule, time: "9:30" },
      { ...schedule, timeZone: "" },
      { ...schedule, timeZone: "Not/AZone" },
      { ...schedule, until: "2026-01-01" },
      { ...schedule, until: "2026-02-01" },
      { ...schedule, until: "2025-12-31" },
      { ...schedule, until: undefined },
      { ...schedule, startDate: "2026-02-30" },
      { ...schedule, extra: 1 },
      { ...schedule, recurrence: { frequency: "weekly", weekdays: [1] } },
    ],
  },
  Task: {
    zod: ZodTaskSchema,
    valibot: TaskSchema,
    inputs: [
      task,
      { ...task, nextDueDate: null },
      { ...task, nextDueDate: "2025-12-31" },
      {
        ...task,
        schedule: {
          ...schedule,
          recurrence: { frequency: "weekly", weekdays: [1] },
        },
        nextDueDate: "2026-01-05",
      },
      {
        ...task,
        schedule: {
          ...schedule,
          recurrence: { frequency: "weekly", weekdays: [1] },
        },
        nextDueDate: "2026-01-06",
      },
      { ...task, nextDueDate: "2026-02-30" },
      { ...task, nextDueDate: undefined },
      { ...task, notes: "n".repeat(2001) },
      { ...task, title: "  " },
      { ...task, extra: 1 },
      { ...task, status: "done" },
    ],
  },
  TaskRecord: {
    zod: ZodTaskRecordSchema,
    valibot: TaskRecordSchema,
    inputs: [
      record,
      { ...record, outcome: "skipped" },
      { ...record, outcome: "x" },
      { ...record, occurrenceDate: "2026-02-30" },
      { ...record, extra: 1 },
    ],
  },
};

describe.skipIf(typeof globalThis.Temporal === "undefined")(
  "Valibot schemas",
  () => {
    describe.each(Object.entries(parity))("%s parity with Zod", (_, c) => {
      it.each(c.inputs.map((input) => [input]))(
        "accepts and rejects like Zod: %j",
        (input) => {
          const expected = c.zod.safeParse(input);
          const actual = v.safeParse(c.valibot, input);
          expect(actual.success).toBe(expected.success);
          if (expected.success && actual.success) {
            expect(actual.output).toEqual(expected.data);
            expect(Object.isFrozen(actual.output)).toBe(
              Object.isFrozen(expected.data),
            );
          }
        },
      );
    });
  },
);

describe("types", () => {
  it("match the Zod-derived types", () => {
    expectTypeOf<v.InferOutput<typeof RecurrenceSchema>>().toEqualTypeOf<
      z.infer<typeof ZodRecurrenceSchema>
    >();
    expectTypeOf<v.InferOutput<typeof ScheduleSchema>>().toEqualTypeOf<
      z.infer<typeof ZodScheduleSchema>
    >();
    expectTypeOf<v.InferOutput<typeof TaskSchema>>().toEqualTypeOf<
      z.infer<typeof ZodTaskSchema>
    >();
    expectTypeOf<v.InferOutput<typeof TaskRecordSchema>>().toEqualTypeOf<
      z.infer<typeof ZodTaskRecordSchema>
    >();
  });
});
