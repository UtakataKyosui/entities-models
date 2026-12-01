// Compile-time checks on inferred types (also run as a trivial vitest suite).
import { describe, expectTypeOf, it } from "vitest";
import type { Category } from "./category.js";
import type { CategoryId, LocationId } from "./ids.js";
import type { Location } from "./location.js";
import type { StockMovement } from "./movement.js";

type TreeEntity<Id extends string> = {
  readonly id: Id;
  readonly parentId?: Id;
  readonly name: string;
};

describe("inferred types", () => {
  it("Category and Location fit the core TreeEntity shape", () => {
    expectTypeOf<Category>().toExtend<TreeEntity<CategoryId>>();
    expectTypeOf<Location>().toExtend<TreeEntity<LocationId>>();
  });
  it("StockMovement is discriminated by type", () => {
    expectTypeOf<StockMovement["type"]>().toEqualTypeOf<
      "quantity_changed" | "moved" | "status_changed"
    >();
  });
});
