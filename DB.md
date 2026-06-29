A good piece from a chat:
```
users
  id, email, created_at, ...

categories
  id, name, icon              -- flat lookup, UI/filtering only (Hygiene, Kitchen, Skincare ...)

catalog_products              -- shared, public product metadata. ONLY for physical products with a real shared identity across users.
  id, title, brand,
  upc (nullable, unique when present),
  source_url (nullable, unique when present),
  scraped_image_url, scraped_price_hint,
  created_at

catalog_product_stats         -- aggregate, anonymized, computed periodically (cron/batch),
                               -- not a live join — this is the cold-start prediction feature
  catalog_product_id (FK, PK),
  avg_interval_days, sample_size, last_computed_at

tracked_items                 -- the core personal object. everything the user actually owns.
  id, user_id,
  type ENUM(subscription | consumable | durable | obligation | ...),
  category_id (nullable, FK -> categories),
  catalog_product_id (nullable, FK -> catalog_products),  -- ONLY set on confident match
                                                            -- (UPC scan or exact source_url)
  custom_title, custom_image_url,
  contributes_to_stats (bool, default true),   -- the one real user-facing opt-out
  created_at

item_events                   -- source of truth for everything: history, price, intervals
  id, item_id (FK -> tracked_items),
  occurred_at,
  event_type ENUM(purchased | replaced | refilled | renewed),
  price (nullable),
  notes (nullable)
```

**The four rules that hold this together, restated plainly so they're easy to keep enforcing as you build:**

1. **`item_events`, not price tables.** Interval-learning, price history, and "last refilled" all derive from gaps between events. Price is just a field *on* an event, never its own relation.

2. **`catalog_product_id` is set only on high-confidence matches** — UPC scan or exact source URL. Never on fuzzy title matching. Anything without a strong identifier (rent, a hand-me-down pan, a no-name product) just stays `null` forever and lives entirely in `tracked_items`'s custom fields.

3. **`type` is the structural/logic axis** (it decides prediction behavior — learned interval vs. stated interval vs. no interval at all). **`category_id` is cosmetic** (just a filter chip, changes no logic). Don't let category creep into business logic later.

4. **`obligation` type skips the catalog pipeline entirely** — no scrape attempt, no match attempt, by code path, not by coincidence.

This gives you: free price history, free interval learning, opportunistic catalog caching that scales across users without a consent checkbox, a real cold-start feature (`catalog_product_stats`) as a genuine differentiator, and zero structural rework needed if you go multi-tenant (you're already there) or add UPC scanning later (the column's already sitting waiting for it).

One practical next step worth deciding now rather than later: **what enforces "only catalog_product_id on high-confidence match"** — is that a DB constraint (hard to express well in SQL), or purely application-layer discipline (a single `linkToCatalog()` function that's the *only* code path allowed to write that column)? I'd push hard for the latter — name it explicitly, never set that FK inline anywhere else in the codebase.
