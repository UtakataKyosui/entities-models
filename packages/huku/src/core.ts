import type { Garment } from "./garment.js";

export {
  createInMemoryRepository,
  getOrError,
  persist,
  type Repository,
} from "@utakatakyosui/utils-core";

export type GarmentFilter = Readonly<
  Partial<Pick<Garment, "category" | "brand" | "size" | "color">> & {
    /** `false` keeps only active garments, `true` only disposed ones; omit to keep both. */
    disposed?: boolean;
  }
>;

/**
 * Filters by exact labels, combining all supplied criteria. Keeps input order.
 * Set `disposed: false` to keep only garments without a disposal record.
 */
export function filterGarments(
  garments: readonly Garment[],
  filter: GarmentFilter = {},
): Garment[] {
  return garments.filter(
    (garment) =>
      (filter.category === undefined || garment.category === filter.category) &&
      (filter.brand === undefined || garment.brand === filter.brand) &&
      (filter.size === undefined || garment.size === filter.size) &&
      (filter.color === undefined || garment.color === filter.color) &&
      (filter.disposed === undefined ||
        (garment.disposal !== undefined) === filter.disposed),
  );
}
