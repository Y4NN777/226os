package transport

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	lineID     = "00000000-0000-7000-8000-0000000000f1"
	questionID = "00000000-0000-7000-8000-0000000000a1"
	projectID  = "00000000-0000-7000-8000-0000000000a2"
	channelID  = "00000000-0000-7000-8000-0000000000a3"
	upTo       = `{"up_to":"2026-12-23T09:00:00.123456Z"}`
)

var (
	at   = time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)
	anon = subject.Subject{}
	bob  = subject.Subject{UserID: "00000000-0000-7000-8000-0000000000b2"}
)

type store struct {
	err   error
	muted domain.Muted
	upTo  time.Time
	calls int
}

func (s *store) List(_ context.Context, q domain.Query) ([]domain.Notification, error) {
	s.calls++
	return []domain.Notification{
		{ID: lineID, Kind: domain.Answer, Title: "Une question", Events: 2, At: at, QuestionID: questionID},
		{ID: lineID, Kind: domain.ProjectMessage, Title: "Projet", Events: 1, Read: true, At: at, ProjectID: projectID, ChannelID: channelID},
		{ID: lineID, Kind: domain.Answer, Title: "Une autre", Events: 1, At: at, QuestionID: questionID},
	}[:min(3, q.Limit)], s.err
}

func (s *store) Unread(context.Context, string) (int, error) { s.calls++; return 7, s.err }

func (s *store) Read(context.Context, string, string) error { s.calls++; return s.err }

func (s *store) ReadAll(_ context.Context, _ string, upTo time.Time) error {
	s.calls++
	s.upTo = upTo
	return s.err
}

func (s *store) Muted(context.Context, string) (domain.Muted, error) {
	s.calls++
	return s.muted, s.err
}

func (s *store) Mute(_ context.Context, _ string, changes domain.Muted) error {
	s.calls++
	s.muted = changes
	return s.err
}

type freeLimiter struct{}

func (freeLimiter) Hit(context.Context, string, string, int, time.Duration) (bool, time.Duration, error) {
	return true, 0, nil
}

type call func(*Handler, http.ResponseWriter, *http.Request)

func list(p apigen.ListMyNotificationsParams) call {
	return func(h *Handler, w http.ResponseWriter, r *http.Request) { h.ListMyNotifications(w, r, p) }
}

func send(t *testing.T, st *store, sub subject.Subject, c call, body string) *httptest.ResponseRecorder {
	t.Helper()
	codec, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequestWithContext(subject.With(t.Context(), sub), http.MethodPost, "/", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	c(New(service.New(st, codec, freeLimiter{}), nil), rec, r)
	return rec
}

func TestListOnTheWire(t *testing.T) {
	two := 2
	rec := send(t, &store{}, bob, list(apigen.ListMyNotificationsParams{Limit: &two}), "")
	var page apigen.NotificationPage
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil || rec.Code != http.StatusOK || len(page.Items) != 2 || page.NextCursor == nil {
		t.Fatalf("%d %s %v", rec.Code, rec.Body, err)
	}
	answer, message := page.Items[0], page.Items[1]
	if answer.QuestionId == nil || answer.QuestionId.String() != questionID || answer.ProjectId != nil || answer.Events != 2 || answer.Read ||
		message.ChannelId == nil || message.ProjectId == nil || message.QuestionId != nil || !message.Read || !message.LastAt.Equal(at) {
		t.Fatalf("%+v %+v", answer, message)
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Error("a cache may keep the list")
	}
	if rec := send(t, &store{}, bob, list(apigen.ListMyNotificationsParams{Cursor: page.NextCursor}), ""); rec.Code != http.StatusOK {
		t.Errorf("next page: %d", rec.Code)
	}
	failing := &store{err: errors.New("password in the connection string")}
	if rec := send(t, failing, bob, list(apigen.ListMyNotificationsParams{}), ""); rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "password") {
		t.Errorf("failure: %d %s", rec.Code, rec.Body)
	}
}

func TestCountReadAndChoose(t *testing.T) {
	st := &store{muted: domain.Muted{domain.ProjectMessage: true}}
	if rec := send(t, st, bob, (*Handler).CountMyNotifications, ""); rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != `{"unread":7}` {
		t.Errorf("count: %d %s", rec.Code, rec.Body)
	}
	readOne := func(h *Handler, w http.ResponseWriter, r *http.Request) {
		h.ReadMyNotification(w, r, uuid.MustParse(lineID))
	}
	if rec := send(t, st, bob, readOne, ""); rec.Code != http.StatusNoContent {
		t.Errorf("read: %d", rec.Code)
	}
	if rec := send(t, st, bob, (*Handler).ReadMyNotifications, upTo); rec.Code != http.StatusNoContent || !st.upTo.Equal(at.Add(123456*time.Microsecond)) {
		t.Errorf("read all: %d %v", rec.Code, st.upTo)
	}
	const off = `"followed_need":true,"project_message":false}`
	if rec := send(t, st, bob, (*Handler).GetMyNotificationSettings, ""); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), off) {
		t.Errorf("settings: %d %s", rec.Code, rec.Body)
	}
	if rec := send(t, st, bob, (*Handler).UpdateMyNotificationSettings, `{"answer":false,"followed_need":true}`); rec.Code != http.StatusOK || len(st.muted) != 2 ||
		!st.muted[domain.Answer] || st.muted[domain.FollowedNeed] || !strings.Contains(rec.Body.String(), `{"answer":false,"answer_accepted":true`) {
		t.Errorf("choose: %d %s %v", rec.Code, rec.Body, st.muted)
	}
	for name, c := range map[string]call{"read all": (*Handler).ReadMyNotifications, "choose": (*Handler).UpdateMyNotificationSettings} {
		if rec := send(t, st, bob, c, `{`); rec.Code != http.StatusBadRequest {
			t.Errorf("%s, broken body: %d", name, rec.Code)
		}
	}
}

// Negative authz for GET /api/v1/me/notifications: the caller's own list only.
func TestAuthzListMyNotificationsAnonymous(t *testing.T) {
	st := &store{}
	if rec := send(t, st, anon, list(apigen.ListMyNotificationsParams{}), ""); rec.Code != http.StatusUnauthorized || st.calls != 0 {
		t.Fatalf("%d, %d calls", rec.Code, st.calls)
	}
}

// Negative authz for GET /api/v1/me/notifications/unread: the caller's own number only.
func TestAuthzCountMyNotificationsAnonymous(t *testing.T) {
	st := &store{}
	if rec := send(t, st, anon, (*Handler).CountMyNotifications, ""); rec.Code != http.StatusUnauthorized || st.calls != 0 {
		t.Fatalf("%d, %d calls", rec.Code, st.calls)
	}
}

// Negative authz for POST /api/v1/me/notifications/{notificationId}/read: a line of somebody else is an unknown one.
func TestAuthzReadMyNotificationOfAnother(t *testing.T) {
	readOne := func(h *Handler, w http.ResponseWriter, r *http.Request) {
		h.ReadMyNotification(w, r, uuid.MustParse(lineID))
	}
	st := &store{}
	if rec := send(t, st, anon, readOne, ""); rec.Code != http.StatusUnauthorized || st.calls != 0 {
		t.Fatalf("%d, %d calls", rec.Code, st.calls)
	}
	if rec := send(t, &store{err: domain.ErrNotFound}, bob, readOne, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("somebody else: %d", rec.Code)
	}
}

// Negative authz for POST /api/v1/me/notifications/read: the caller's own lines only.
func TestAuthzReadMyNotificationsAnonymous(t *testing.T) {
	st := &store{}
	if rec := send(t, st, anon, (*Handler).ReadMyNotifications, upTo); rec.Code != http.StatusUnauthorized || st.calls != 0 {
		t.Fatalf("%d, %d calls", rec.Code, st.calls)
	}
}

// Negative authz for GET /api/v1/me/notifications/settings: the caller's own choices only.
func TestAuthzGetMyNotificationSettingsAnonymous(t *testing.T) {
	st := &store{}
	if rec := send(t, st, anon, (*Handler).GetMyNotificationSettings, ""); rec.Code != http.StatusUnauthorized || st.calls != 0 {
		t.Fatalf("%d, %d calls", rec.Code, st.calls)
	}
}

// Negative authz for PATCH /api/v1/me/notifications/settings: the caller's own choices only.
func TestAuthzUpdateMyNotificationSettingsAnonymous(t *testing.T) {
	st := &store{}
	if rec := send(t, st, anon, (*Handler).UpdateMyNotificationSettings, `{"answer":false}`); rec.Code != http.StatusUnauthorized || st.calls != 0 {
		t.Fatalf("%d, %d calls", rec.Code, st.calls)
	}
}
