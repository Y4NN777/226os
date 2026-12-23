package dbgen_test

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

// Contract test for the notifications (issue #410). Behaviour on real PostgreSQL is in
// pgtest/notifications_integration_test.go.
func TestNotificationQueries(t *testing.T) {
	ctx, boom := t.Context(), errors.New("boom")
	id, who := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}, pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	ts := pgtype.Timestamptz{Time: time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC), Valid: true}

	for fragment, run := range map[string]func(*dbgen.Queries) error{
		"ON CONFLICT (user_id, kind, place_id) WHERE read_at IS NULL": func(q *dbgen.Queries) error {
			return q.Notify(ctx, dbgen.NotifyParams{Kind: "answer", PlaceID: id, ActorID: who})
		},
		"last_at <= $2::timestamptz": func(q *dbgen.Queries) error {
			return q.ReadAllNotifications(ctx, dbgen.ReadAllNotificationsParams{UserID: who, UpTo: ts})
		},
		"DELETE FROM notification_mutes": func(q *dbgen.Queries) error {
			return q.SetNotificationMutes(ctx, dbgen.SetNotificationMutesParams{UserID: who})
		},
		"COALESCE(read_at, now())": func(q *dbgen.Queries) error {
			_, err := q.ReadNotification(ctx, dbgen.ReadNotificationParams{ID: id, UserID: who})
			return err
		},
		"interval '90 days'": func(q *dbgen.Queries) error { _, err := q.ForgetNotifications(ctx, ts); return err },
	} {
		db := &fakeDB{}
		if err := run(dbgen.New(db)); err != nil {
			t.Fatal(err)
		}
		assertCall(t, db, fragment, db.calls[0].args)
	}
	failing := dbgen.New(&fakeDB{execErr: boom})
	if _, err := failing.ReadNotification(ctx, dbgen.ReadNotificationParams{}); !errors.Is(err, boom) {
		t.Errorf("ReadNotification: %v", err)
	}
	if _, err := failing.ForgetNotifications(ctx, ts); !errors.Is(err, boom) {
		t.Errorf("ForgetNotifications: %v", err)
	}
	if n, err := dbgen.New(&fakeDB{rowVals: []any{int32(3)}}).CountUnreadNotifications(ctx, who); err != nil || n != 3 {
		t.Fatalf("CountUnreadNotifications = %d, %v", n, err)
	}

	none := pgtype.UUID{}
	rows, err := dbgen.New(&fakeDB{many: [][]any{{id, "answer", ts, false, "Une question", int32(2), id, none, none}}}).ListNotifications(ctx, dbgen.ListNotificationsParams{UserID: who, RowLimit: 21})
	if err != nil || len(rows) != 1 || rows[0].Events != 2 || rows[0].ProjectID.Valid {
		t.Fatalf("ListNotifications = %+v, %v", rows, err)
	}
	if kinds, err := dbgen.New(&fakeDB{many: [][]any{{"answer"}}}).MutedNotifications(ctx, who); err != nil || len(kinds) != 1 {
		t.Fatalf("MutedNotifications = %v, %v", kinds, err)
	}
	for step, db := range map[string]func() *fakeDB{
		"query": func() *fakeDB { return &fakeDB{manyErr: boom} },
		"scan":  func() *fakeDB { return &fakeDB{scanErr: boom, many: [][]any{nil}} },
		"rows":  func() *fakeDB { return &fakeDB{rowsErr: boom} },
	} {
		if _, err := dbgen.New(db()).ListNotifications(ctx, dbgen.ListNotificationsParams{}); err == nil {
			t.Errorf("ListNotifications: expected a %s error", step)
		}
		if _, err := dbgen.New(db()).MutedNotifications(ctx, who); err == nil {
			t.Errorf("MutedNotifications: expected a %s error", step)
		}
	}
}
