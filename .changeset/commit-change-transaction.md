---
"entities-models": minor
---

Add an optional `transaction` to `InventoryStore` so `commitChange` can roll back partial writes; `createInMemoryStore` implements it with a snapshot.
