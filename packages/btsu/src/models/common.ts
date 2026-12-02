import { z } from "zod";

export {
  type Attributes,
  AttributesSchema,
  type AttributeValue,
  AttributeValueSchema,
  CurrencyCodeSchema,
  type IsoDate,
  IsoDateSchema,
  type Money,
  MoneySchema,
  type Timestamp,
  TimestampSchema,
} from "@utakatakyosui/utils-core";

/** Internal: entity names, trimmed, 1..200 chars. */
export const NameSchema = z.string().trim().min(1).max(200);
/** Internal: free text (description, notes, reason), ≤ 2000 chars. */
export const FreeTextSchema = z.string().max(2000);
