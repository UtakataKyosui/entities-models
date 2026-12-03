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

/** A label used by garments and how many garments carry it. */
export type GarmentLabelCount = Readonly<{ label: string; count: number }>;

/** Selectable brand and category labels with their garment counts. */
export type GarmentLabelSuggestions = Readonly<{
  brands: readonly GarmentLabelCount[];
  categories: readonly GarmentLabelCount[];
}>;

function countLabels(
  labels: Iterable<string | undefined>,
): readonly GarmentLabelCount[] {
  const counts = new Map<string, number>();
  for (const label of labels) {
    if (label !== undefined) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts, ([label, count]) => ({ label, count })).sort(
    (a, b) =>
      b.count - a.count || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
  );
}

/**
 * Lists the brands and categories used by the given garments as selectable labels.
 *
 * Identical labels form one entry, and `count` equals the length of
 * `filterGarments(garments, { brand: label })` (or `{ category: label }`).
 * Garments without a brand add nothing to `brands`. Entries are sorted by count
 * descending, then by label in ascending UTF-16 code unit order, independent of the
 * input order or locale. An empty input yields empty lists. Pass the garments to
 * suggest from, for example the result of `filterGarments(garments, { disposed: false })`.
 */
export function suggestGarmentLabels(
  garments: readonly Garment[],
): GarmentLabelSuggestions {
  return {
    brands: countLabels(garments.map((garment) => garment.brand)),
    categories: countLabels(garments.map((garment) => garment.category)),
  };
}
