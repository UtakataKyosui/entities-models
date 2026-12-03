---
"@utakatakyosui/btsu": patch
---

`createItem` now rejects `status: "lent"` with `VALIDATION_FAILED`, so a lent item can no longer be created without the open `Loan` that `returnItem` needs. Create the item as `active` and call `lendItem`. `"lent"` is removed from the type of `CreateItemInput.status`. `parseItem` still accepts stored lent items.
