# Saved products (bookmarks)

Applies on top of the order-history release. No migration. No new npm dependencies.

## What people get
- A **bookmark button** on every product card on a business page. Tap to save, tap again to remove.
  The change shows instantly and is put back if the server refuses.
- **Saved** (`/account/saved`): everything they bookmarked, newest first, 12 per page, with the
  current price (sale price and the struck-through old price), the business, and a "View & order"
  link when the product is still available. A **Remove** button on each item.
- Overview has a "Saved products" tile with the count. Sellers reach the same pages under
  **Customer account** in their dashboard menu (renamed from "Orders, following & reviews").
- Logged-out visitors see the bookmark as a sign-up link; nothing is saved without an account.
- Help Center / AI assistant: new FAQ answer "Can I save or bookmark products to look at later?".

## Rules (all enforced on the server)
- Only products that are available, on a **published** business page, and **not your own business's**.
- At most **200** saved products per person (`MAX_SAVED` in `savedProductController.js`).
  Re-saving something already saved always works, even at the cap.
- One bookmark per person per product: a unique database index, so repeats and races cannot duplicate.
- A person only ever sees and changes their own bookmarks. Identity comes only from the login.
- The list is a whitelist: no stock levels, SKUs, image ids, owner ids or bank details.
- A product the seller **hides** stays in the list marked "No longer available". A product the seller
  **deletes** is removed from everyone's saved list (cleanup is best-effort and never blocks the delete;
  any leftover is skipped and tidied the next time the list loads).
- If a business is unpublished, its products show as unavailable and there is no link to the dead page.

## API
`GET /api/saved-products/mine?page=` · `GET /api/saved-products/check?ids=a,b,c` (max 50) ·
`POST /api/saved-products/:productId` · `DELETE /api/saved-products/:productId`
(writes use the existing 60-per-15-minutes `engageLimiter`).

## Not included
Saving does not reserve stock or place an order. No "price dropped" alerts, folders or sharing.

## Tests
- Server **210 / 210** (197 existing + 13 new in `tests/savedproducts.test.js`: refusals, duplicates and
  races, the cap, isolation between accounts, no private-data leak, hidden/deleted/unpublished handling,
  paging, delete cascade, route wiring). `tests/step7.test.js` lists the new route file as deliberately
  open to any logged-in person.
- I broke the code on purpose in three places (own-product rule, account isolation, delete cascade) and
  the suite failed each time, then passed again once restored.
- Help check passes (`npm run kb:check`).
- Client: builds; accessibility linter clean; 0 unnamed buttons/links; 32 behaviour checks in a simulated
  browser (button states, optimistic update and rollback, double-click guard, the Saved page, the real
  storefront with hearts for logged-in / owner / other seller / logged-out, tab bar).

## NOT tested
No real database, browser, phone or screen reader. Please save a product on a phone, find it under
Saved, then delete that product as the seller and confirm it disappears.
