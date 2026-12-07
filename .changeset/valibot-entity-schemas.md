---
"@utakatakyosui/utils-core": minor
"@utakatakyosui/btsu": minor
"@utakatakyosui/huku": minor
"@utakatakyosui/kurashi": minor
"@utakatakyosui/shishutsu": minor
---

Add Valibot versions of the entity schemas under a new `/valibot` entry point in each package (`@utakatakyosui/utils-core/valibot`, `@utakatakyosui/btsu/valibot`, and so on). They accept and reject the same input as the Zod schemas, produce the same output types, and freeze their output. `valibot` is an optional peer dependency, so Zod-only users are unaffected.
