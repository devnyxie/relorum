package expenses

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
)

// Starting while a run is going rejoins it instead of starting a second
// one, and a restart fails whatever was left running.
func TestRecategorizeRuns_RejoinAndInterrupt(t *testing.T) {
	db := updateTxTestDB(t)
	userID, _ := updateTxFixture(t, db)
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	var runningID uuid.UUID
	if err := db.QueryRow(`INSERT INTO recategorize_runs (user_id) VALUES ($1) RETURNING id`, userID).Scan(&runningID); err != nil {
		t.Fatalf("inserting running run: %v", err)
	}

	c, rec := newPatchContext(t, userID, uuid.Nil, ``)
	if err := svc.StartRecategorize(c); err != nil {
		t.Fatalf("StartRecategorize: %v", err)
	}
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (rejoined), body = %s", rec.Code, rec.Body.String())
	}
	var run recategorizeRun
	if err := json.Unmarshal(rec.Body.Bytes(), &run); err != nil {
		t.Fatalf("decoding run: %v", err)
	}
	if run.ID != runningID {
		t.Errorf("run id = %v, want the running one %v", run.ID, runningID)
	}

	if err := svc.FailInterruptedRecategorizeRuns(); err != nil {
		t.Fatalf("FailInterruptedRecategorizeRuns: %v", err)
	}
	var status string
	if err := db.QueryRow(`SELECT status FROM recategorize_runs WHERE id=$1`, runningID).Scan(&status); err != nil {
		t.Fatalf("reading run: %v", err)
	}
	if status != "failed" {
		t.Errorf("status = %q, want failed after a restart", status)
	}
}
