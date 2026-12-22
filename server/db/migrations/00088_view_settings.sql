-- +goose Up

-- How each list page shows its rows, set once per user and kept on every
-- device. The values are the frontend's (lib/view-settings.ts).
ALTER TABLE "users"
  ADD COLUMN "tracked_layout" varchar NOT NULL DEFAULT 'list'
    CONSTRAINT "users_tracked_layout_check" CHECK ("tracked_layout" IN ('list', 'gallery', 'table')),
  ADD COLUMN "tracked_sort" varchar NOT NULL DEFAULT 'predicted'
    CONSTRAINT "users_tracked_sort_check" CHECK ("tracked_sort" IN ('predicted', 'name', 'type', 'price', 'lastLogged', 'added')),
  ADD COLUMN "tracked_sort_desc" boolean NOT NULL DEFAULT false,
  ADD COLUMN "wishlist_layout" varchar NOT NULL DEFAULT 'gallery'
    CONSTRAINT "users_wishlist_layout_check" CHECK ("wishlist_layout" IN ('list', 'gallery'));

-- +goose Down

ALTER TABLE "users"
  DROP COLUMN "tracked_layout",
  DROP COLUMN "tracked_sort",
  DROP COLUMN "tracked_sort_desc",
  DROP COLUMN "wishlist_layout";
