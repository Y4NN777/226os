package app

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/notifications"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

// The notification operations answer 501 without a handler and reach the handler when it is set.
func TestNotificationRoutesDelegateOnlyWhenWired(t *testing.T) {
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	wired := NewServer(WithNotifications(notifications.NewHandler(&fakePool{}, c, allowLimiter{}, nil)))
	for name, tc := range map[string]struct {
		call func(*Server, http.ResponseWriter, *http.Request)
		want int
	}{
		"listMyNotifications": {func(s *Server, w http.ResponseWriter, r *http.Request) {
			s.ListMyNotifications(w, r, apigen.ListMyNotificationsParams{})
		}, http.StatusUnauthorized},
		"countMyNotifications":      {(*Server).CountMyNotifications, http.StatusUnauthorized},
		"readMyNotification":        {func(s *Server, w http.ResponseWriter, r *http.Request) { s.ReadMyNotification(w, r, uuid.New()) }, http.StatusUnauthorized},
		"getMyNotificationSettings": {(*Server).GetMyNotificationSettings, http.StatusUnauthorized},
		// Without a body, refused before anything else.
		"readMyNotifications":          {(*Server).ReadMyNotifications, http.StatusUnprocessableEntity},
		"updateMyNotificationSettings": {(*Server).UpdateMyNotificationSettings, http.StatusUnprocessableEntity},
	} {
		status := func(s *Server) int {
			rec := httptest.NewRecorder()
			tc.call(s, rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil))
			return rec.Code
		}
		if got := status(NewServer()); got != http.StatusNotImplemented {
			t.Errorf("%s unwired: %d", name, got)
		}
		if got := status(wired); got != tc.want {
			t.Errorf("%s wired: %d", name, got)
		}
	}
}
