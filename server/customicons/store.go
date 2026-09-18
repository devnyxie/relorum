// Package customicons is the user's uploaded icon library - a small
// standalone resource independent of any one tracked item (see
// server/db/migrations/00021_item_icons.sql), following the same
// Service-over-DB shape as server/merchants.
package customicons

import (
	"context"
	"io"
)

// Store is this package's own view of what it needs from durable binary
// storage: put/get/delete a PNG by key. Shaped by customicons' needs, not
// by any particular object-storage SDK's option structs - server/
// objectstore provides the real MinIO-backed adapter satisfying this, and
// tests use a second, in-memory adapter. That's the seam: without it,
// this package would depend directly on MinIO's client type, and
// Upload/ServeImage/Delete could only be exercised through a live MinIO
// container instead of a unit test.
type Store interface {
	Put(ctx context.Context, key string, data []byte, contentType string) error
	Get(ctx context.Context, key string) (io.ReadCloser, error)
	Delete(ctx context.Context, key string) error
}
