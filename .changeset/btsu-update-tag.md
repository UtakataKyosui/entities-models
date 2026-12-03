---
"@utakatakyosui/btsu": minor
---

Add `updateTag` and `TagPatch` to `@utakatakyosui/btsu/models`. An existing tag can be renamed and recolored while keeping its `id` and `createdAt`; `color: null` removes the color, and `updatedAt` comes from the injected clock. Invalid names or colors return `VALIDATION_FAILED` and leave the original tag unchanged.
