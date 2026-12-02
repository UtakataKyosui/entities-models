import {
  domainError,
  err,
  type OpContext,
  ok,
  type Result,
  type Timestamp,
} from "@utakatakyosui/utils-core";

/**
 * Minimal shape of a hierarchical entity; `Category` and `Location` from `@utakatakyosui/btsu/models` satisfy it.
 *
 * @remarks
 * All tree functions are generic over `Id` and `T` and terminate on cyclic or dangling input. When `nodes`
 * contains several entries with the same id, only the first one is used.
 *
 * Pass branded ids (`CategoryId`, `LocationId`, e.g. from `asCategoryId("...")` or an entity's `id`).
 * A plain string literal such as `"cat-1"` makes `Id` infer as that literal and the call fails to type-check.
 * Do not mix categories and locations in one `nodes` array.
 */
export type TreeEntity<Id extends string> = {
  /** Unique id. */
  readonly id: Id;
  /** Parent id; absent for a root. A parent that is not in `nodes` also makes the node a root. */
  readonly parentId?: Id;
  /** Display name; used to sort siblings in {@link buildTree}. */
  readonly name: string;
};

/** One node of the forest returned by {@link buildTree}. */
export type TreeNode<T> = {
  /** The original entity (same object reference as in the input). */
  readonly node: T;
  /** Child nodes, sorted by name then id. `[]` for a leaf. */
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
 * Builds a sorted forest (array of root nodes) from a flat list of categories or locations, for display.
 *
 * @remarks
 * A node whose `parentId` is absent, or refers to an id not in `nodes`, is a root. Siblings (and roots) are
 * sorted by name (`localeCompare(…, "ja", { numeric: true })`), then by id.
 * Nodes that sit on a cycle (including a self-parent) are omitted. A node that is not on a cycle but whose
 * parent is (i.e. it hangs off a cycle) is treated like a node with a missing parent and becomes a root,
 * so no non-cyclic data is lost. `nodes` is not mutated; `TreeNode.node` reuses the input objects.
 *
 * @param nodes - All categories (or all locations).
 * @returns Root nodes with nested children. `[]` for empty input.
 *
 * @example
 * ```ts
 * const forest = buildTree(await store.categories.list());
 * const rootNames = forest.map((n) => n.node.name);
 * ```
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
 * Ids of all descendants of `id` (children, grandchildren, ...), excluding `id` itself.
 *
 * @remarks
 * Main use: expand a category/location filter to its subtree, since {@link filterItems} matches ids
 * exactly: `[id, ...getDescendantIds(nodes, id)]`.
 *
 * Breadth-first; within one level, children appear in input order. `[]` when `id` has no children or is
 * not in `nodes` (no error). Terminates on cycles: each id appears once, and `id` itself is never included
 * even when it lies on a cycle below itself. `nodes` is not mutated.
 *
 * @param nodes - All categories (or all locations).
 * @param id - Branded id of the subtree root (a plain string literal fails type inference).
 * @returns Descendant ids, breadth-first.
 *
 * @example
 * ```ts
 * const root = asCategoryId("cat-food");
 * const subtree = [root, ...getDescendantIds(categories, root)];
 * const foodItems = filterItems(items, { categoryIds: subtree });
 * ```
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
 * The ancestor chain from the root down to `id` (inclusive), e.g. for a breadcrumb.
 *
 * @remarks
 * `[]` if `id` is not in `nodes`. Walking up stops at an absent or missing parent, or when an already
 * visited node would repeat (cycle); in that case the path starts at the last node reached before the
 * repeat. `nodes` is not mutated; the returned elements are the input objects.
 *
 * @param nodes - All categories (or all locations).
 * @param id - Branded id of the node.
 * @returns Nodes ordered root first, `id`'s node last.
 *
 * @example
 * ```ts
 * const breadcrumb = item.locationId === undefined
 *   ? ""
 *   : getPath(locations, item.locationId).map((l) => l.name).join(" / ");
 * ```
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

/**
 * Whether moving `id` under `newParentId` would create a cycle.
 *
 * @remarks
 * `true` if `newParentId === id` or `newParentId` is a descendant of `id`. Does not check that either id
 * exists. Use it to disable invalid parent choices in a UI; {@link reparent} runs the same check itself.
 *
 * @param nodes - All categories (or all locations).
 * @param id - Branded id of the node to move.
 * @param newParentId - Branded id of the candidate parent.
 * @returns `true` if the move must be rejected.
 */
export function wouldCreateCycle<Id extends string, T extends TreeEntity<Id>>(
  nodes: readonly T[],
  id: Id,
  newParentId: Id,
): boolean {
  if (newParentId === id) return true;
  return getDescendantIds<Id, T>(nodes, id).includes(newParentId);
}

/**
 * Moves node `id` under `newParentId`, or makes it a root when `newParentId` is `null`.
 *
 * @remarks
 * Errors, in check order:
 * 1. `NOT_FOUND`: `id` is not in `nodes` (`details: { id }`).
 * 2. `NOT_FOUND`: non-null `newParentId` is not in `nodes` (`details: { id: newParentId }`).
 * 3. `CYCLE_DETECTED`: {@link wouldCreateCycle} (`details: { id, newParentId }`).
 * 4. `NO_CHANGE`: the node already has that parent (or is already a root for `null`) (`details: { id }`).
 *
 * On success: returns only the updated node, a copy with `parentId = newParentId` (the key is removed for
 * `null`) and `updatedAt = ctx.clock.now()` (called once, only on success). Other nodes, including the
 * node's descendants, need no change. `nodes` and the node are not mutated. Unlike stock operations, no
 * movement is produced. Next step: save it, e.g. `await store.categories.save(result.value)`.
 *
 * @param nodes - All categories (or all locations); every node must have `updatedAt`.
 * @param id - Branded id of the node to move.
 * @param newParentId - Branded id of the new parent, or `null` for a root.
 * @param ctx - Only the clock is used (an `OpContext` works).
 * @returns `ok(updatedNode)` or `err(DomainError)` with one of the codes above.
 *
 * @example
 * ```ts
 * const categories = await store.categories.list();
 * const r = reparent(categories, asCategoryId("cat-milk"), asCategoryId("cat-food"), defaultContext);
 * if (r.ok) await store.categories.save(r.value);
 * ```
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
