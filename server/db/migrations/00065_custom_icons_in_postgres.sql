-- +goose Up

-- Icons are small re-encoded PNGs (see server/customicons): they live with
-- the rest of the data, so one database backup covers everything. Rows from
-- before this hold no image until `relorum import-minio-icons` copies it.
ALTER TABLE "custom_icons" ADD COLUMN "png" bytea CHECK (octet_length("png") <= 1048576);

-- +goose Down

ALTER TABLE "custom_icons" DROP COLUMN "png";
