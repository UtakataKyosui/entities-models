import {
  domainError,
  err,
  type OpContext,
  ok,
  type Result,
  type Timestamp,
} from "@entities-models/models";

/**
 * Any hierarchical entity (Category, Location, ...).
 *
 * All functions in this module terminate on cyclic or dangling input. When `nodes` contains
 * several entries with the same id, only the first one is used.
 */
export type TreeEntity<Id extends string> = {
  readonly id: Id;
  readonly parentId?: Id;
  readonly name: string;
};

export type TreeNode<T> = {
  readonly node: T;
  readonly children: readonly TreeNode<T>[];
};

function indexById<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
): Map<Id, T> {
  const byId = new Map<Id, T>();
  for (const node of nodes) if (!byId.has(node.id)) byId.set(node.id, node);
  return byId;
}

/** parentId → children in input order (first occurrence of each id only). */
function indexChildren<Id extends string, T extends TreeEntity<Id>>(
  byId: ReadonlyMap<Id, T>,
): Map<Id, T[]> {
  const children = new Map<Id, T[]>();
  for (const node of byId.values()) {
    if (node.parentId === undefined) continue;
    const list = children.get(node.parentId);
    if (list === undefined) children.set(node.parentId, [node]);
    else list.push(node);
  }
  return children;
}

/** Ids of the nodes that sit on a parent cycle (including self-loops). */
function idsOnCycles<Id extends string, T extends TreeEntity<Id>>(
  byId: ReadonlyMap<Id, T>,
): Set<Id> {
  const onCycle = new Set<Id>();
  const done = new Set<Id>();
  for (const start of byId.keys()) {
    if (done.has(start)) continue;
    const path: Id[] = [];
    const indexInPath = new Map<Id, number>();
    let current: Id | undefined = start;
    while (current !== undefined && byId.has(current) && !done.has(current)) {
      const seenAt = indexInPath.get(current);
      if (seenAt !== undefined) {
        for (const id of path.slice(seenAt)) onCycle.add(id);
        break;
      }
      indexInPath.set(current, path.length);
      path.push(current);
      current = byId.get(current)?.parentId;
    }
    for (const id of path) done.add(id);
  }
  return onCycle;
}

function compareSiblings<Id extends string, T extends TreeEntity<Id>>(
  a: T,
  b: T,
): number {
  const c = a.name.localeCompare(b.name, "ja", { numeric: true });
  if (c !== 0) return c;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Builds a forest. A node whose `parentId` is absent, or refers to a missing id, is a root.
 * Siblings are sorted by name (`localeCompare(…, "ja", { numeric: true })`), then by id.
 * Nodes that sit on a cycle (including a self-parent) are omitted. A node that is not on a cycle
 * but whose parent is (i.e. it hangs off a cycle) is treated like a node with a missing parent and
 * becomes a root, so no non-cyclic data is lost. `nodes` is not mutated.
 */
export function buildTree<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
): TreeNode<T>[] {
  const byId = indexById<Id, T>(nodes);
  const onCycle = idsOnCycles<Id, T>(byId);
  const included = new Map<Id, T>();
  for (const [id, node] of byId) if (!onCycle.has(id)) included.set(id, node);

  const children = indexChildren<Id, T>(included);
  const visited = new Set<Id>();
  const build = (node: T): TreeNode<T> => {
    visited.add(node.id);
    const kids = (children.get(node.id) ?? [])
      .filter((child) => !visited.has(child.id))
      .sort(compareSiblings);
    return { node, children: kids.map(build) };
  };

  const roots = [...included.values()]
    .filter(
      (node) => node.parentId === undefined || !included.has(node.parentId),
    )
    .sort(compareSiblings);
  return roots.map(build);
}

/**
 * All descendants of `id`, excluding `id` itself, breadth-first. Within one level, children
 * appear in input order. [] when `id` has no children. Terminates on cycles: each id appears once,
 * and `id` itself is never included even when it lies on a cycle below itself.
 */
export function getDescendantIds<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
  id: Id,
): Id[] {
  const children = indexChildren<Id, T>(indexById<Id, T>(nodes));
  const seen = new Set<Id>([id]);
  const result: Id[] = [];
  const queue: Id[] = [id];
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i] as Id;
    for (const child of children.get(current) ?? []) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      result.push(child.id);
      queue.push(child.id);
    }
  }
  return result;
}

/**
 * The nodes from the root to `id` (inclusive). [] if `id` is not found.
 * Walking up stops at an absent or missing parent, or when an already visited node would repeat
 * (cycle); in that case the path starts at the last node reached before the repeat.
 */
export function getPath<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
  id: Id,
): T[] {
  const byId = indexById<Id, T>(nodes);
  const path: T[] = [];
  const visited = new Set<Id>();
  let current = byId.get(id);
  while (current !== undefined && !visited.has(current.id)) {
    visited.add(current.id);
    path.push(current);
    current =
      current.parentId === undefined ? undefined : byId.get(current.parentId);
  }
  return path.reverse();
}

/** true if `newParentId === id` or `newParentId` is a descendant of `id`. */
export function wouldCreateCycle<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
  id: Id,
  newParentId: Id,
): boolean {
  if (newParentId === id) return true;
  return getDescendantIds<Id, T>(nodes, id).includes(newParentId);
}

/**
 * Moves node `id` under `newParentId` (`null` = make it a root by removing the `parentId` key).
 * Check order: NOT_FOUND for `id` (details `{ id }`), NOT_FOUND for a non-null `newParentId`
 * (details `{ id: newParentId }`), CYCLE_DETECTED if {@link wouldCreateCycle}
 * (details `{ id, newParentId }`), NO_CHANGE if the parent is the same (details `{ id }`).
 * On success, `updatedAt = ctx.clock.now()` (called once; never called on an error) and only the
 * updated node is returned. `nodes` and the node are not mutated.
 */
export function reparent<
  Id extends string,
  T extends TreeEntity<Id> & { readonly updatedAt: Timestamp },
>(
  nodes: readonly T[],
  id: Id,
  newParentId: Id | null,
  ctx: Pick<OpContext, "clock">,
): Result<T> {
  const byId = indexById<Id, T>(nodes);
  const node = byId.get(id);
  if (node === undefined) {
    return err(domainError("NOT_FOUND", `Node not found: ${id}`, { id }));
  }
  if (newParentId !== null && !byId.has(newParentId)) {
    return err(
      domainError("NOT_FOUND", `Parent node not found: ${newParentId}`, {
        id: newParentId,
      }),
    );
  }
  if (newParentId !== null && wouldCreateCycle<Id, T>(nodes, id, newParentId)) {
    return err(
      domainError(
        "CYCLE_DETECTED",
        `Moving ${id} under ${newParentId} would create a cycle`,
        { id, newParentId },
      ),
    );
  }
  if ((node.parentId ?? null) === newParentId) {
    return err(
      domainError("NO_CHANGE", `Node ${id} already has this parent`, { id }),
    );
  }
  const next: Record<string, unknown> = { ...node };
  if (newParentId === null) delete next.parentId;
  else next.parentId = newParentId;
  next.updatedAt = ctx.clock.now();
  return ok(next as T);
}
