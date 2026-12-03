import {
  domainError,
  err,
  type OpContext,
  ok,
  parseWith,
  type Result,
  TimestampSchema,
} from "@utakatakyosui/utils-core";
import { z } from "zod";
import {
  parseTask,
  parseTaskRecord,
  type Task,
  type TaskRecord,
  type TaskStatus,
} from "./models.js";
import {
  nextOccurrence,
  occurrenceInstant,
  temporalFailure,
} from "./schedule.js";

export {
  createInMemoryRepository,
  getOrError,
  persist,
  type Repository,
} from "@utakatakyosui/utils-core";
export {
  nextOccurrence,
  occurrenceInstant,
  occurrencesBetween,
} from "./schedule.js";

export interface TaskChange {
  readonly task: Task;
  readonly record: TaskRecord;
}

export interface ResolveTaskOptions {
  /**
   * The occurrence date the caller intends to resolve. When it differs from
   * `task.nextDueDate`, nothing is advanced or recorded.
   */
  readonly expectedDueDate?: string;
}

const expectedDueDateSchema = z.iso.date();

/** Resolves exactly one scheduled occurrence, even when several are overdue. */
function resolveTask(
  task: Task,
  outcome: TaskRecord["outcome"],
  ctx: OpContext,
  options: ResolveTaskOptions,
): Result<TaskChange> {
  const checked = parseTask(task);
  if (!checked.ok) return checked;
  if (task.status !== "active" || task.nextDueDate === null) {
    return err(
      domainError(
        "INVALID_TRANSITION",
        "Only active tasks with a pending occurrence can be resolved",
      ),
    );
  }
  if (options.expectedDueDate !== undefined) {
    const expected = parseWith(expectedDueDateSchema, options.expectedDueDate);
    if (!expected.ok) return expected;
    if (expected.value !== task.nextDueDate) {
      return err(
        domainError(
          "INVALID_TRANSITION",
          "The requested occurrence is not the task's pending occurrence",
          {
            expectedDueDate: expected.value,
            nextDueDate: task.nextDueDate,
          },
        ),
      );
    }
  }
  const next = nextOccurrence(task.schedule, task.nextDueDate);
  if (!next.ok) return next;
  const now = ctx.clock.now();
  const updated = parseTask({
    ...task,
    nextDueDate: next.value,
    updatedAt: now,
  });
  if (!updated.ok) return updated;
  const record = parseTaskRecord({
    id: ctx.ids.generate(),
    taskId: task.id,
    occurrenceDate: task.nextDueDate,
    outcome,
    recordedAt: now,
  });
  return record.ok ? ok({ task: updated.value, record: record.value }) : record;
}

/**
 * Completes the occurrence at `task.nextDueDate` and returns the updated task
 * and a completion record. An inactive task or one with no next date yields
 * `INVALID_TRANSITION`. Invalid input and date calculation failures also
 * return errors. Uses the injected clock and record ID source without saving.
 *
 * Pass `options.expectedDueDate` to resolve only the occurrence the caller
 * intends. If it differs from `task.nextDueDate` (for example when a retry
 * reaches a task that was already advanced), the result is an
 * `INVALID_TRANSITION` error whose `details` hold `expectedDueDate` and
 * `nextDueDate`; the schedule is not advanced and no record is created. A
 * malformed date yields `VALIDATION_FAILED`.
 *
 * @remarks For retries, preserve the requested occurrence date and pass it as
 * `expectedDueDate`. Also verify it when atomically persisting the task and
 * record.
 */
export function completeTask(
  task: Task,
  ctx: OpContext,
  options: ResolveTaskOptions = {},
): Result<TaskChange> {
  return resolveTask(task, "completed", ctx, options);
}
/** Like {@link completeTask}, but records the occurrence as skipped. */
export function skipTask(
  task: Task,
  ctx: OpContext,
  options: ResolveTaskOptions = {},
): Result<TaskChange> {
  return resolveTask(task, "skipped", ctx, options);
}

function transition(
  task: Task,
  from: readonly TaskStatus[],
  to: TaskStatus,
  ctx: Pick<OpContext, "clock">,
): Result<Task> {
  const checked = parseTask(task);
  if (!checked.ok) return checked;
  if (!from.includes(task.status))
    return err(
      domainError(
        "INVALID_TRANSITION",
        `Cannot change ${task.status} to ${to}`,
      ),
    );
  return parseTask({ ...task, status: to, updatedAt: ctx.clock.now() });
}
export function pauseTask(
  task: Task,
  ctx: Pick<OpContext, "clock">,
): Result<Task> {
  return transition(task, ["active"], "paused", ctx);
}
export function resumeTask(
  task: Task,
  ctx: Pick<OpContext, "clock">,
): Result<Task> {
  return transition(task, ["paused"], "active", ctx);
}
export function archiveTask(
  task: Task,
  ctx: Pick<OpContext, "clock">,
): Result<Task> {
  return transition(task, ["active", "paused"], "archived", ctx);
}

/** Inclusive instant comparison, in input order. Paused, archived and exhausted tasks are excluded. */
export function dueTasks(
  tasks: readonly Task[],
  at: string,
): Result<readonly Task[]> {
  const checked = parseWith(TimestampSchema, at);
  if (!checked.ok) return checked;
  try {
    const instant = Temporal.Instant.from(at);
    const due: Task[] = [];
    for (const task of tasks) {
      const parsed = parseTask(task);
      if (!parsed.ok) return parsed;
      if (task.status !== "active" || task.nextDueDate === null) continue;
      const when = occurrenceInstant(task.schedule, task.nextDueDate);
      if (!when.ok) return when;
      if (Temporal.Instant.compare(when.value, instant) <= 0) due.push(task);
    }
    return ok(due);
  } catch (cause) {
    return temporalFailure(cause);
  }
}

export function filterTasks(
  tasks: readonly Task[],
  filter: Readonly<{ status?: TaskStatus; query?: string }> = {},
): Task[] {
  const query = filter.query?.normalize("NFKC").toLowerCase().trim();
  return tasks.filter(
    (task) =>
      (filter.status === undefined || task.status === filter.status) &&
      (!query ||
        `${task.title} ${task.notes ?? ""}`
          .normalize("NFKC")
          .toLowerCase()
          .includes(query)),
  );
}
