---

name: document-entity-schemas
description: Document or update the schema integration guidance for btsu and huku entities, including public TSDoc, OpenAPI schemas, and Drizzle row mapping.
---

# Document entity schema integration

- Read the package's public exports, Zod schema, parser, factory and update code, and relevant tests. Derive field names, constraints and normalization from those definitions. Check shared validators in `packages/btsu/src/models` for timestamp and ID rules.
- Add TSDoc at the public schema, model type, and boundary functions as appropriate. Link related exports with `{@link ...}`. Cover required and optional fields, normalization, and the parser result. Record what happens to omitted keys, `undefined`, and `null` for each operation.
- Update the package's existing integration documentation. Use the root `README.md` for btsu and `packages/huku/README.md` for huku. If the work changes a published package's documentation, add a Changeset for that package per `CONTRIBUTING.md`.
- For an OpenAPI contract that exposes the model directly, derive the response's properties and `required` array from the parsed shape. Describe ID values as strings and document stricter timestamp constraints alongside `format: date-time`. Derive creation and update bodies from their own inputs. Check the OpenAPI version before expressing nullability and describe any normalization that JSON Schema cannot express. Map existing API payloads at the application boundary.
- For Drizzle, describe how the app maps its existing row shape to the entity parser and how it maps validated entities back to table columns. Include column aliases, date conversion for the configured column mode, and omission of optional keys for SQL `NULL` where applicable. Document how a write explicitly clears a nullable column. When covering a repository, check its contract in `packages/btsu/src/core/repository.ts`.
- Verify the documented constraints against the model and its tests. If you include a YAML example, check the fragment against the targeted OpenAPI version and exercise representative valid and invalid values where tooling is available.
