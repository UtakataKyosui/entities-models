import {
  type Category,
  type CategoryId,
  type Clock,
  createCategory,
  createLocation,
  fixedClock,
  type Location,
  type LocationId,
  sequentialIdGenerator,
} from "@entities-models/models";
import { describe, expect, it } from "vitest";
import {
  buildTree,
  getDescendantIds,
  getPath,
  reparent,
  type TreeEntity,
  type TreeNode,
  wouldCreateCycle,
} from "./tree.js";

const T0 = "2026-01-01T00:00:00.000Z";
const T1 = "2026-02-01T00:00:00.000Z";

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/**
 * Branded test id. With plain string literals, `Id` would be inferred from the `id` argument as a
 * literal type; real callers use branded ids (CategoryId, LocationId), so mirror that here.
 */
type NId = string & { readonly __brand: "NId" };
const id = (s: string): NId => s as NId;
type N = TreeEntity<NId> & { readonly updatedAt: string };

function n(raw: string, parentId?: string, name: string = raw): N {
  return parentId === undefined
    ? { id: id(raw), name, updatedAt: T0 }
    : { id: id(raw), parentId: id(parentId), name, updatedAt: T0 };
}

/** Compact view of a forest: "id(child,child)" */
function shape<T extends { readonly id: string }>(
  forest: readonly TreeNode<T>[],
): string[] {
  return forest.map((t) =>
    t.children.length === 0
      ? t.node.id
      : `${t.node.id}(${shape(t.children).join(",")})`,
  );
}

function countingClock(at: string): { clock: Clock; calls: () => number } {
  let calls = 0;
  return {
    clock: {
      now: () => {
        calls += 1;
        return at;
      },
    },
    calls: () => calls,
  };
}

// house
// ├─ kitchen
// │  ├─ shelf
// │  │  └─ box
// │  └─ drawer
// └─ bedroom
// garage
const nodes = deepFreeze([
  n("box", "shelf"),
  n("house"),
  n("kitchen", "house"),
  n("shelf", "kitchen"),
  n("bedroom", "house"),
  n("drawer", "kitchen"),
  n("garage"),
]);

describe("buildTree", () => {
  it("builds a forest with multiple roots, siblings sorted by name", () => {
    expect(shape(buildTree(nodes))).toEqual([
      "garage",
      "house(bedroom,kitchen(drawer,shelf(box)))",
    ]);
  });

  it("returns [] for []", () => {
    expect(buildTree([])).toEqual([]);
  });

  it("keeps the node objects themselves", () => {
    const forest = buildTree(nodes);
    expect(forest[0]?.node).toBe(nodes[6]);
  });

  it("treats a node with a missing parent (orphan) as a root", () => {
    const xs = deepFreeze([n("a"), n("orphan", "ghost"), n("child", "orphan")]);
    expect(shape(buildTree(xs))).toEqual(["a", "orphan(child)"]);
  });

  it("sorts siblings numerically by name, then by id", () => {
    const xs = deepFreeze([
      n("p"),
      n("c3", "p", "Shelf 10"),
      n("c2", "p", "Shelf 2"),
      n("c1b", "p", "Same"),
      n("c1a", "p", "Same"),
    ]);
    expect(shape(buildTree(xs))).toEqual(["p(c1a,c1b,c2,c3)"]);
  });

  it("omits nodes on a cycle (incl. self-loops); nodes hanging off a cycle become roots", () => {
    const xs = deepFreeze([
      n("root"),
      n("a", "b"),
      n("b", "a"),
      n("hang", "a"),
      n("hangChild", "hang"),
      n("self", "self"),
      n("ok", "root"),
    ]);
    expect(shape(buildTree(xs))).toEqual(["hang(hangChild)", "root(ok)"]);
  });

  it("omits a longer cycle", () => {
    const xs = deepFreeze([n("a", "c"), n("b", "a"), n("c", "b"), n("d")]);
    expect(shape(buildTree(xs))).toEqual(["d"]);
  });

  it("uses the first occurrence of a duplicate id", () => {
    const xs = deepFreeze([n("r"), n("x", "r", "first"), n("x", undefined)]);
    const forest = buildTree(xs);
    expect(shape(forest)).toEqual(["r(x)"]);
    expect(forest[0]?.children[0]?.node.name).toBe("first");
  });
});

describe("getDescendantIds", () => {
  it("returns all descendants breadth-first, excluding id", () => {
    expect(getDescendantIds(nodes, id("house"))).toEqual([
      "kitchen",
      "bedroom",
      "shelf",
      "drawer",
      "box",
    ]);
    expect(getDescendantIds(nodes, id("kitchen"))).toEqual([
      "shelf",
      "drawer",
      "box",
    ]);
  });

  it("returns [] for a leaf or an unknown id", () => {
    expect(getDescendantIds(nodes, id("box"))).toEqual([]);
    expect(getDescendantIds(nodes, id("nope"))).toEqual([]);
  });

  it("terminates on cycles and never includes id", () => {
    const xs = deepFreeze([n("a", "c"), n("b", "a"), n("c", "b"), n("d", "b")]);
    expect(getDescendantIds(xs, id("a"))).toEqual(["b", "c", "d"]);
    expect(getDescendantIds(deepFreeze([n("s", "s")]), id("s"))).toEqual([]);
  });
});

describe("getPath", () => {
  it("returns the path from the root to the node, inclusive", () => {
    expect(getPath(nodes, id("box")).map((x) => x.id)).toEqual([
      "house",
      "kitchen",
      "shelf",
      "box",
    ]);
    expect(getPath(nodes, id("house")).map((x) => x.id)).toEqual(["house"]);
  });

  it("returns [] for an unknown id", () => {
    expect(getPath(nodes, id("nope"))).toEqual([]);
  });

  it("stops at a missing parent", () => {
    const xs = deepFreeze([n("orphan", "ghost"), n("child", "orphan")]);
    expect(getPath(xs, id("child")).map((x) => x.id)).toEqual([
      "orphan",
      "child",
    ]);
  });

  it("stops at a cycle", () => {
    const xs = deepFreeze([n("a", "b"), n("b", "a"), n("c", "a")]);
    expect(getPath(xs, id("c")).map((x) => x.id)).toEqual(["b", "a", "c"]);
    expect(
      getPath(deepFreeze([n("s", "s")]), id("s")).map((x) => x.id),
    ).toEqual(["s"]);
  });
});

describe("wouldCreateCycle", () => {
  it("is true for self and descendants", () => {
    expect(wouldCreateCycle(nodes, id("kitchen"), id("kitchen"))).toBe(true);
    expect(wouldCreateCycle(nodes, id("kitchen"), id("shelf"))).toBe(true);
    expect(wouldCreateCycle(nodes, id("kitchen"), id("box"))).toBe(true);
  });

  it("is false for ancestors, siblings and unrelated nodes", () => {
    expect(wouldCreateCycle(nodes, id("kitchen"), id("house"))).toBe(false);
    expect(wouldCreateCycle(nodes, id("kitchen"), id("bedroom"))).toBe(false);
    expect(wouldCreateCycle(nodes, id("box"), id("garage"))).toBe(false);
  });
});

describe("reparent", () => {
  it("moves a node under a new parent and sets updatedAt", () => {
    const c = countingClock(T1);
    const r = reparent(nodes, id("shelf"), id("bedroom"), c);
    expect(r).toEqual({
      ok: true,
      value: { id: "shelf", parentId: "bedroom", name: "shelf", updatedAt: T1 },
    });
    expect(c.calls()).toBe(1);
    expect(nodes[3]).toEqual(n("shelf", "kitchen"));
  });

  it("null removes the parentId key", () => {
    const r = reparent(nodes, id("kitchen"), null, { clock: fixedClock(T1) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.hasOwn(r.value, "parentId")).toBe(false);
    expect(r.value).toEqual({ id: "kitchen", name: "kitchen", updatedAt: T1 });
  });

  it("makes a root a child", () => {
    const r = reparent(nodes, id("garage"), id("house"), {
      clock: fixedClock(T1),
    });
    expect(r.ok && r.value.parentId).toBe("house");
  });

  it("NOT_FOUND for a missing id or a missing new parent", () => {
    const c = countingClock(T1);
    const r1 = reparent(nodes, id("nope"), id("house"), c);
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.error.code).toBe("NOT_FOUND");
      expect(r1.error.details).toEqual({ id: "nope" });
    }
    const r2 = reparent(nodes, id("kitchen"), id("ghost"), c);
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.error.code).toBe("NOT_FOUND");
      expect(r2.error.details).toEqual({ id: "ghost" });
    }
    expect(c.calls()).toBe(0);
  });

  it("CYCLE_DETECTED for self or a descendant", () => {
    const c = countingClock(T1);
    for (const target of [id("kitchen"), id("shelf"), id("box")]) {
      const r = reparent(nodes, id("kitchen"), target, c);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.code).toBe("CYCLE_DETECTED");
        expect(r.error.details).toEqual({ id: "kitchen", newParentId: target });
      }
    }
    expect(c.calls()).toBe(0);
  });

  it("NO_CHANGE for the same parent (including null for a root)", () => {
    const c = countingClock(T1);
    const r1 = reparent(nodes, id("kitchen"), id("house"), c);
    expect(!r1.ok && r1.error.code).toBe("NO_CHANGE");
    const r2 = reparent(nodes, id("house"), null, c);
    expect(!r2.ok && r2.error.code).toBe("NO_CHANGE");
    expect(c.calls()).toBe(0);
  });

  it("check order: NOT_FOUND before CYCLE_DETECTED before NO_CHANGE", () => {
    const clock = fixedClock(T1);
    // missing id wins even if newParentId === id
    const r1 = reparent(nodes, id("ghost"), id("ghost"), { clock });
    expect(!r1.ok && r1.error.code).toBe("NOT_FOUND");
    // corrupt self-loop: same parent, but a cycle → CYCLE_DETECTED
    const xs = deepFreeze([n("s", "s")]);
    const r2 = reparent(xs, id("s"), id("s"), { clock });
    expect(!r2.ok && r2.error.code).toBe("CYCLE_DETECTED");
  });

  it("keeps extra fields of the entity", () => {
    const xs = deepFreeze([
      { id: id("a"), name: "A", updatedAt: T0, extra: 42 },
      { id: id("b"), name: "B", updatedAt: T0, extra: 7 },
    ]);
    const r = reparent(xs, id("a"), id("b"), { clock: fixedClock(T1) });
    expect(r.ok && r.value).toEqual({
      id: "a",
      parentId: "b",
      name: "A",
      updatedAt: T1,
      extra: 42,
    });
  });
});

describe("works with real Category and Location entities (type compatibility)", () => {
  const ctx = { clock: fixedClock(T0), ids: sequentialIdGenerator("c") };
  const unwrap = <T>(r: { ok: true; value: T } | { ok: false }): T => {
    if (!r.ok) throw new Error("fixture failed");
    return r.value;
  };

  it("Category", () => {
    const food = unwrap(createCategory({ name: "Food" }, ctx));
    const dairy = unwrap(
      createCategory({ name: "Dairy", parentId: food.id }, ctx),
    );
    const cats: readonly Category[] = deepFreeze([food, dairy]);
    const descendants: CategoryId[] = getDescendantIds(cats, food.id);
    expect(descendants).toEqual([dairy.id]);
    const forest: TreeNode<Category>[] = buildTree(cats);
    expect(forest[0]?.children[0]?.node).toBe(dairy);
    const path: Category[] = getPath(cats, dairy.id);
    expect(path).toEqual([food, dairy]);
    expect(wouldCreateCycle(cats, food.id, dairy.id)).toBe(true);
    const moved = reparent(cats, dairy.id, null, { clock: fixedClock(T1) });
    expect(moved.ok).toBe(true);
    if (moved.ok) {
      const c: Category = moved.value;
      expect(c.parentId).toBeUndefined();
      expect(c.updatedAt).toBe(T1);
    }
  });

  it("Location", () => {
    const house = unwrap(createLocation({ name: "House" }, ctx));
    const room = unwrap(createLocation({ name: "Room" }, ctx));
    const locs: readonly Location[] = deepFreeze([house, room]);
    const r = reparent(locs, room.id, house.id, { clock: fixedClock(T1) });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const parent: LocationId | undefined = r.value.parentId;
      expect(parent).toBe(house.id);
    }
    expect(shape(buildTree(locs))).toEqual([house.id, room.id]);
  });
});
