package mailer

import (
	"errors"
	"fmt"
	"testing"
)

func TestReason(t *testing.T) {
	for want, err := range map[string]error{
		"smtp auth: reply 535: mailer: permanent failure": fmt.Errorf("smtp auth: reply 535: %w", ErrPermanent),
		"mailer: temporary failure":                       ErrTemporary,
		"mailer: not configured":                          ErrNotConfigured,
		"mailer: invalid message":                         ErrInvalidMessage,
		"*errors.errorString":                             errors.New("no route to ann@example.com"),
	} {
		if got := Reason(err); got != want {
			t.Errorf("%q, want %q", got, want)
		}
	}
}
