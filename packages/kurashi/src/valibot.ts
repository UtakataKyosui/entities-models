import {
  frozen,
  IsoDateSchema,
  TimestampSchema,
} from "@utakatakyosui/utils-core/valibot";
import * as v from "valibot";
import type { TaskId, TaskRecordId } from "./models.js";
import { occurrencesBetween, validZone } from "./schedule.js";

export {
  IsoDateSchema,
  TimestampSchema,
} from "@utakatakyosui/utils-core/valibot";

const interval = v.optional(
  v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(10000)),
  1,
);

const weekday = v.pipe(
  v.number(),
  v.safeInteger(),
  v.minValue(1),
  v.maxValue(7),
);

const daily = v.strictObject({ frequency: v.literal("daily"), interval });
const weekly = v.strictObject({
  frequency: v.literal("weekly"),
  interval,
  weekdays: frozen(
    v.pipe(
      v.array(weekday),
      v.minLength(1),
      v.maxLength(7),
      v.check(
        (days) => new Set(days).size === days.length,
        "Weekdays must be unique",
      ),
    ),
  ),
});
const monthly = v.strictObject({ frequency: v.literal("monthly"), interval });
const yearly = v.strictObject({ frequency: v.literal("yearly"), interval });

/** Valibot version of `RecurrenceSchema`: a variant on `frequency`; unknown keys are rejected and output is frozen. */
export const RecurrenceSchema = frozen(
  v.variant("frequency", [daily, weekly, monthly, yearly]),
);

/**
 * Valibot version of `ScheduleSchema`. `time` defaults to `"00:00"` and `recurrence.interval` to `1`.
 * Validating `timeZone` requires `Temporal`; without it every schedule is rejected.
 */
export const ScheduleSchema = frozen(
  v.pipe(
    v.strictObject({
      startDate: IsoDateSchema,
      time: v.optional(
        v.pipe(v.string(), v.regex(/^([01]\d|2[0-3]):[0-5]\d$/)),
        "00:00",
      ),
      timeZone: v.pipe(
        v.string(),
        v.minLength(1),
        v.check(validZone, "Invalid time zone (Temporal is required)"),
      ),
      recurrence: RecurrenceSchema,
      until: v.exactOptional(IsoDateSchema),
    }),
    v.forward(
      v.check(
        (s) => s.until === undefined || s.until >= s.startDate,
        "until must be on or after startDate",
      ),
      ["until"],
    ),
  ),
);

/** Valibot version of `TaskIdSchema`: a non-empty string, branded. */
export const TaskIdSchema: v.GenericSchema<string, TaskId> = v.pipe(
  v.string(),
  v.minLength(1),
  v.transform((id) => id as TaskId),
);
/** Valibot version of `TaskRecordIdSchema`: a non-empty string, branded. */
export const TaskRecordIdSchema: v.GenericSchema<string, TaskRecordId> = v.pipe(
  v.string(),
  v.minLength(1),
  v.transform((id) => id as TaskRecordId),
);

/** Valibot version of `TaskStatusSchema`. */
export const TaskStatusSchema = v.picklist(["active", "paused", "archived"]);

/**
 * Valibot version of `TaskSchema`: unknown keys are rejected, `nextDueDate` must be `null` or an
 * occurrence of `schedule`, and output is frozen.
 */
export const TaskSchema = frozen(
  v.pipe(
    v.strictObject({
      title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
      notes: v.exactOptional(v.pipe(v.string(), v.maxLength(2000))),
      schedule: ScheduleSchema,
      id: TaskIdSchema,
      status: TaskStatusSchema,
      nextDueDate: v.nullable(IsoDateSchema),
      createdAt: TimestampSchema,
      updatedAt: TimestampSchema,
    }),
    v.forward(
      v.check((task) => {
        if (task.nextDueDate === null) return true;
        const found = occurrencesBetween(
          task.schedule,
          task.nextDueDate,
          task.nextDueDate,
        );
        return found.ok && found.value.length === 1;
      }, "nextDueDate must belong to the schedule"),
      ["nextDueDate"],
    ),
  ),
);

/** Valibot version of `TaskRecordSchema`: unknown keys are rejected and output is frozen. */
export const TaskRecordSchema = frozen(
  v.strictObject({
    id: TaskRecordIdSchema,
    taskId: TaskIdSchema,
    occurrenceDate: IsoDateSchema,
    outcome: v.picklist(["completed", "skipped"]),
    recordedAt: TimestampSchema,
  }),
);
