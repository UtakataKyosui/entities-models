import {
  type OpContext,
  parseWith,
  type Result,
  TimestampSchema,
} from "@utakatakyosui/utils-core";
import { z } from "zod";
import {
  nextOccurrence,
  occurrencesBetween,
  ScheduleSchema,
} from "./schedule.js";

export {
  type Clock,
  type DomainError,
  defaultContext,
  fixedClock,
  type IdGenerator,
  type OpContext,
  type Result,
  sequentialIdGenerator,
} from "@utakatakyosui/utils-core";
export {
  nextOccurrence,
  occurrenceInstant,
  occurrencesBetween,
  parseSchedule,
  type Recurrence,
  RecurrenceSchema,
  type Schedule,
  type ScheduleInput,
  ScheduleSchema,
} from "./schedule.js";

export const TaskIdSchema = z.string().min(1).brand<"TaskId">();
export type TaskId = z.infer<typeof TaskIdSchema>;
export const TaskRecordIdSchema = z.string().min(1).brand<"TaskRecordId">();
export type TaskRecordId = z.infer<typeof TaskRecordIdSchema>;
const taskFields = z.strictObject({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(2000).exactOptional(),
  schedule: ScheduleSchema,
});
export const TaskStatusSchema = z.enum(["active", "paused", "archived"]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskSchema = taskFields
  .extend({
    id: TaskIdSchema,
    status: TaskStatusSchema,
    nextDueDate: z.iso.date().nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .refine(
    (task) => {
      if (task.nextDueDate === null) return true;
      const found = occurrencesBetween(
        task.schedule,
        task.nextDueDate,
        task.nextDueDate,
      );
      return found.ok && found.value.length === 1;
    },
    {
      message: "nextDueDate must belong to the schedule",
      path: ["nextDueDate"],
    },
  )
  .readonly();
export type Task = z.infer<typeof TaskSchema>;
export type CreateTaskInput = Readonly<z.input<typeof taskFields>>;

export function parseTask(input: unknown): Result<Task> {
  return parseWith(TaskSchema, input);
}

/**
 * Creates an active task with its first scheduled date, or returns a domain error
 * for invalid input or unavailable Temporal support. The injected ID source and
 * clock run after validation and schedule calculation. No data is saved.
 */
export function createTask(
  input: CreateTaskInput,
  ctx: OpContext,
): Result<Task> {
  const checked = parseWith(taskFields, input);
  if (!checked.ok) return checked;
  const next = nextOccurrence(checked.value.schedule);
  if (!next.ok) return next;
  const now = ctx.clock.now();
  return parseTask({
    ...checked.value,
    id: ctx.ids.generate(),
    status: "active",
    nextDueDate: next.value,
    createdAt: now,
    updatedAt: now,
  });
}

export const TaskRecordSchema = z
  .strictObject({
    id: TaskRecordIdSchema,
    taskId: TaskIdSchema,
    occurrenceDate: z.iso.date(),
    outcome: z.enum(["completed", "skipped"]),
    recordedAt: TimestampSchema,
  })
  .readonly();
export type TaskRecord = z.infer<typeof TaskRecordSchema>;
export function parseTaskRecord(input: unknown): Result<TaskRecord> {
  return parseWith(TaskRecordSchema, input);
}

export type TaskPatch = Readonly<{ title?: string; notes?: string | null }>;
/** Edits descriptive fields. Schedule changes should create a new task so history remains interpretable. */
export function updateTask(
  task: Task,
  patch: TaskPatch,
  ctx: Pick<OpContext, "clock">,
): Result<Task> {
  const candidate = {
    ...task,
    title: patch.title === undefined ? task.title : patch.title,
    updatedAt: ctx.clock.now(),
  };
  if (patch.notes === null) delete candidate.notes;
  else if (patch.notes !== undefined) candidate.notes = patch.notes;
  return parseTask(candidate);
}
