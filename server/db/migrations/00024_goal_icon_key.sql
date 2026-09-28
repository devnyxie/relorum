-- +goose Up

-- Unifies goal icon selection with items': icon used to hold a literal
-- display string (a raw emoji character, e.g. "🎯"); it now holds a
-- catalog key in the exact same "namespace:key" format tracked_items.
-- icon_key uses (see 00021_item_icons.sql and server/iconkey), resolved
-- client-side by the same lib/icon-map.ts's resolveIconByKey both
-- ItemIcon and GoalIcon call through IconTile. custom_icon_id is the same
-- addition tracked_items got for the same reason - a user's own uploaded
-- icon is just as valid a choice for a goal as for an item.
ALTER TABLE "goals" RENAME COLUMN "icon" TO "icon_key";
ALTER TABLE "goals" ADD COLUMN "custom_icon_id" uuid REFERENCES "custom_icons"("id") ON DELETE SET NULL;

-- +goose Down

ALTER TABLE "goals" DROP COLUMN "custom_icon_id";
ALTER TABLE "goals" RENAME COLUMN "icon_key" TO "icon";
