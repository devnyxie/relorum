package payments

import (
	"github.com/devnyxie/relorum/merchants"
	"github.com/google/uuid"
)

// SyncMerchantCatalog projects merchants.EligibleMerchantPatterns() (the
// PR-reviewed pattern list, filtered to patterns identifying one specific
// real merchant) into the merchants table, and backfills merchant_id for
// any pre-existing payment_series row that predates this catalog. Called
// once at boot (see server/main.go), un-gated every time - unlike a
// "load once if empty" seed, this must reflect merchants/seed.go's current
// contents after every deploy, and it's cheap at this table's size (~40
// rows). The merchants table itself is never written anywhere else; this
// is its sole writer.
//
// Idempotent and safe to run concurrently with live traffic: the upsert
// only ever updates a merchant row's own descriptive columns, and the
// backfill only ever sets a currently-NULL merchant_id, never overwrites
// one - so a slow sync racing a fresh AttachTransactionToSeries insert
// can't clobber it either way.
func (s *Service) SyncMerchantCatalog() error {
	eligible := merchants.EligibleMerchantPatterns() // priority/length-sorted (see LoadMerchantPatterns)

	seen := make(map[string]bool, len(eligible))
	cache := make(map[string]uuid.UUID, len(eligible))
	for _, p := range eligible {
		// A duplicate Pattern string across two seed entries shouldn't
		// happen, but isn't statically prevented - keep whichever sorts
		// first (highest priority, then longest), matching which one
		// matchPattern itself would actually match against real text.
		if seen[p.Pattern] {
			continue
		}
		seen[p.Pattern] = true

		var id uuid.UUID
		err := s.DB.QueryRow(
			`INSERT INTO merchants (pattern, clean_name, default_category, is_generic)
			 VALUES ($1,$2,$3,$4)
			 ON CONFLICT (pattern) DO UPDATE SET
			   clean_name=$2, default_category=$3, is_generic=$4, updated_at=now()
			 RETURNING id`,
			p.Pattern, p.CleanName.String, p.Category, p.Generic,
		).Scan(&id)
		if err != nil {
			return err
		}
		cache[p.Pattern] = id
	}

	for pattern, id := range cache {
		if _, err := s.DB.Exec(
			`UPDATE payment_series SET merchant_id=$1 WHERE fingerprint=$2 AND merchant_id IS NULL`,
			id, pattern,
		); err != nil {
			return err
		}
	}

	s.merchantByPattern = cache
	return nil
}

// GetOrCreateMerchantByFSQPlace is merchants' second writer, alongside
// SyncMerchantCatalog above - same upsert shape, but for a merchant
// discovered dynamically through the FSQ Places fallback
// (fsq.Service.CategorizeWithFallback) rather than a PR-reviewed seed.go
// pattern. Called lazily per-resolution (there's no fixed list to sync
// from at boot: an FSQ-sourced merchant is whatever place a user's
// transactions actually resolve to) - idempotent via the fsq_place_id
// unique constraint, so calling it again for the same place on every
// future categorization is safe and just refreshes clean_name/category.
func (s *Service) GetOrCreateMerchantByFSQPlace(fsqPlaceID, cleanName, category string) (uuid.UUID, error) {
	var id uuid.UUID
	err := s.DB.QueryRow(
		`INSERT INTO merchants (fsq_place_id, clean_name, default_category, is_generic)
		 VALUES ($1,$2,$3,false)
		 ON CONFLICT (fsq_place_id) DO UPDATE SET
		   clean_name=$2, default_category=$3, updated_at=now()
		 RETURNING id`,
		fsqPlaceID, cleanName, category,
	).Scan(&id)
	return id, err
}
