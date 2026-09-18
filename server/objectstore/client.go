// Package objectstore is the MinIO-backed adapter satisfying
// customicons.Store - infra-level, mirroring server/bank's "external
// client, gracefully optional" shape rather than business logic.
package objectstore

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"os"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

// MinioStore adapts a *minio.Client to customicons.Store, with the bucket
// name baked in at construction so callers never see bucket names or
// MinIO's PutObjectOptions/GetObjectOptions/RemoveObjectOptions shapes.
type MinioStore struct {
	client *minio.Client
	bucket string
}

// NewMinioStoreFromEnv reads MINIO_HOST/MINIO_PORT/MINIO_ROOT_USER/
// MINIO_ROOT_PASSWORD/MINIO_USE_SSL (matching the vars in
// server/.env.example and docker-compose.yml's minio service), builds the
// S3-compatible client, and ensures bucket exists. Missing vars return an
// error rather than panicking - wired in main.go exactly like
// bank.NewEnableBankingClientFromEnv/oauth.NewGoogleClientFromEnv: logged
// and left disabled, rest of the app boots fine, only the icon-upload
// endpoints degrade (503) until MinIO is configured. Because MinIO speaks
// the standard S3 API, pointing this at a real cloud bucket later (S3, R2,
// etc.) is a change to these env vars, not to this function's callers.
func NewMinioStoreFromEnv(bucket string) (*MinioStore, error) {
	host := os.Getenv("MINIO_HOST")
	port := os.Getenv("MINIO_PORT")
	user := os.Getenv("MINIO_ROOT_USER")
	pass := os.Getenv("MINIO_ROOT_PASSWORD")
	if host == "" || port == "" || user == "" || pass == "" {
		return nil, fmt.Errorf("MinIO env vars not fully set (MINIO_HOST/MINIO_PORT/MINIO_ROOT_USER/MINIO_ROOT_PASSWORD)")
	}

	client, err := minio.New(host+":"+port, &minio.Options{
		Creds:  credentials.NewStaticV4(user, pass, ""),
		Secure: os.Getenv("MINIO_USE_SSL") == "true",
	})
	if err != nil {
		return nil, err
	}

	ctx := context.Background()
	exists, err := client.BucketExists(ctx, bucket)
	if err != nil {
		return nil, fmt.Errorf("checking MinIO bucket %q: %w", bucket, err)
	}
	if !exists {
		if err := client.MakeBucket(ctx, bucket, minio.MakeBucketOptions{}); err != nil {
			return nil, fmt.Errorf("creating MinIO bucket %q: %w", bucket, err)
		}
	}

	return &MinioStore{client: client, bucket: bucket}, nil
}

func (s *MinioStore) Put(ctx context.Context, key string, data []byte, contentType string) error {
	_, err := s.client.PutObject(ctx, s.bucket, key, bytes.NewReader(data), int64(len(data)), minio.PutObjectOptions{ContentType: contentType})
	return err
}

func (s *MinioStore) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	return s.client.GetObject(ctx, s.bucket, key, minio.GetObjectOptions{})
}

func (s *MinioStore) Delete(ctx context.Context, key string) error {
	return s.client.RemoveObject(ctx, s.bucket, key, minio.RemoveObjectOptions{})
}
