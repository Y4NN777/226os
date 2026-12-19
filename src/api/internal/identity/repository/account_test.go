package repository

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/226os/src/api/internal/identity/domain"
)

func TestAccountStateChanges(t *testing.T) {
	now := time.Now()
	for name, call := range map[string]func(*Repository, string) (bool, error){
		"close":  func(r *Repository, id string) (bool, error) { return r.CloseAccount(t.Context(), id, now, now) },
		"reopen": func(r *Repository, id string) (bool, error) { return r.ReopenAccount(t.Context(), id, now) },
		"erase":  func(r *Repository, id string) (bool, error) { return r.EraseAccount(t.Context(), id, [32]byte{1}, now) },
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := call(New(&fakeDB{steps: []dbStep{{}}}), testUUID.String()); err != nil {
				t.Fatal(err)
			}
			if _, err := call(New(&fakeDB{}), "x"); !errors.Is(err, domain.ErrNotFound) {
				t.Fatalf("bad id: %v", err)
			}
			boom := errors.New("down")
			if _, err := call(New(&fakeDB{steps: []dbStep{{err: boom}}}), testUUID.String()); !errors.Is(err, boom) {
				t.Fatalf("store: %v", err)
			}
		})
	}
}

func TestDueErasures(t *testing.T) {
	ids, err := New(&fakeDB{queryRows: [][]any{{pguuid(), "ann"}}}).DueErasures(t.Context(), time.Now(), 50)
	if err != nil || len(ids) != 1 || ids[0] != (domain.DueErasure{UserID: testUUID.String(), Username: "ann"}) {
		t.Fatalf("%v %v", ids, err)
	}
	boom := errors.New("down")
	if _, err := New(&fakeDB{queryErr: boom}).DueErasures(t.Context(), time.Now(), 50); !errors.Is(err, boom) {
		t.Fatal(err)
	}
}

func TestPurgeUsernameReservations(t *testing.T) {
	if err := New(&fakeDB{steps: []dbStep{{}}}).PurgeUsernameReservations(t.Context(), time.Now()); err != nil {
		t.Fatal(err)
	}
	boom := errors.New("down")
	if err := New(&fakeDB{steps: []dbStep{{err: boom}}}).PurgeUsernameReservations(t.Context(), time.Now()); !errors.Is(err, boom) {
		t.Fatal(err)
	}
}

func TestExportEntries(t *testing.T) {
	row := []any{"question", pguuid(), pgtype.Timestamptz{Time: testTime, Valid: true}, []byte(`{"title":"T"}`)}
	out, err := New(&fakeDB{queryRows: [][]any{row}}).ExportEntries(t.Context(), testUUID.String(), 10)
	if err != nil || len(out) != 1 || out[0].Kind != "question" || out[0].ID != testUUID.String() || string(out[0].Data) != `{"title":"T"}` || !out[0].CreatedAt.Equal(testTime) {
		t.Fatalf("%+v %v", out, err)
	}
	if _, err := New(&fakeDB{}).ExportEntries(t.Context(), "x", 10); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("bad id: %v", err)
	}
	boom := errors.New("down")
	if _, err := New(&fakeDB{queryErr: boom}).ExportEntries(t.Context(), testUUID.String(), 10); !errors.Is(err, boom) {
		t.Fatal(err)
	}
}
