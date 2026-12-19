package service

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/identity/domain"
	"github.com/Y4NN777/226os/src/api/internal/identity/password"
	"github.com/Y4NN777/226os/src/api/internal/platform/apperr"
	"github.com/Y4NN777/226os/src/api/internal/platform/mailer"
)

// Deleting an account and downloading its data (ADR-0019).

const (
	// ClosingDelay is how long a member can change their mind before the erasure.
	ClosingDelay = 14 * 24 * time.Hour

	deletionLimit  = 5
	deletionWindow = 15 * time.Minute
	exportLimit    = 3
	exportWindow   = time.Hour
	maxExport      = 10000 // AccountExport.entries maxItems
)

// Accounts is the persistence port of these operations; *repository.Repository implements it.
type Accounts interface {
	// CloseAccount starts the delay and ends every session; false when the account is not active any more.
	CloseAccount(ctx context.Context, userID string, eraseAfter, now time.Time) (bool, error)
	// ReopenAccount cancels the deletion; false when the account is not closing.
	ReopenAccount(ctx context.Context, userID string, now time.Time) (bool, error)
	// ExportEntries returns at most limit entries, oldest first.
	ExportEntries(ctx context.Context, userID string, limit int) ([]domain.ExportEntry, error)
}

// WithAccounts enables the account operations over store. deletion opens new deletion requests; it must be true only
// where the erasure job runs, so that no erasure is promised and then never done.
func WithAccounts(store Accounts, deletion bool) Option {
	return func(s *Service) { s.accounts, s.deletion = store, deletion }
}

// UsernameHasher returns the keyed hash under which the username of an erased account stays reserved for a year. Sign-up
// and the erasure job must use the same secret. The username is hashed as it is stored: the contract and
// profiles_username_ck only allow one spelling, in lower case.
func UsernameHasher(secret []byte) func(username string) [32]byte {
	key := subkey(secret, "username-reservation")
	return func(username string) (out [32]byte) {
		m := hmac.New(sha256.New, key)
		m.Write([]byte(username))
		copy(out[:], m.Sum(nil))
		return out
	}
}

// deletionOpen reports whether new deletion requests are taken (ACCOUNT_DELETION).
func (s *Service) deletionOpen() bool { return s.accounts != nil && s.deletion }

// RequestDeletion closes the caller's account after checking their password again, and returns the date of the
// erasure. Every session has ended when it returns.
func (s *Service) RequestDeletion(ctx context.Context, acct domain.Account, plain string) (time.Time, error) {
	if !s.deletionOpen() {
		return time.Time{}, apperr.New(apperr.CodeServiceUnavailable, "Account deletion is not available yet.")
	}
	// A bucket of its own: wrong passwords here never use up the tries of a sign-in.
	if err := s.allow(ctx, "deletion:user", acct.ID, deletionLimit, deletionWindow); err != nil {
		return time.Time{}, err
	}
	if ok, err := password.Verify(plain, acct.PasswordHash); err != nil || !ok {
		return time.Time{}, apperr.New(apperr.CodeValidation, "The password is not correct.").
			WithViolations(apperr.Violation{Field: "/password", Code: "invalid_value"})
	}
	now := s.now().UTC()
	eraseAfter := now.Add(ClosingDelay).Truncate(time.Second)
	closed, err := s.accounts.CloseAccount(ctx, acct.ID, eraseAfter, now)
	if err != nil {
		return time.Time{}, apperr.Wrap(apperr.CodeInternal, err)
	}
	if !closed {
		return time.Time{}, unauthenticated()
	}
	s.sendAccountMail(ctx, mailer.Message{
		To: []string{acct.Email}, Subject: "Open Stack : suppression de votre compte / your account deletion",
		Text: fmt.Sprintf("Vous avez demandé la suppression de votre compte Open Stack. Il n'est plus visible.\n"+
			"Il sera effacé définitivement à partir du %[1]s (UTC).\n"+
			"Pour le garder, connectez-vous avant cette date avec votre mot de passe et choisissez d'annuler.\n"+
			"Ce n'était pas vous ? Annulez, puis changez votre mot de passe.\n\n"+
			"You asked us to delete your Open Stack account. It is no longer visible.\n"+
			"It will be erased for good from %[1]s (UTC).\n"+
			"To keep it, sign in with your password before that date and choose to cancel.\n"+
			"Was it not you? Cancel, then change your password.", eraseAfter.Format("2006-01-02 15:04")),
	})
	return eraseAfter, nil
}

// CancelDeletion makes a closing account active again. Every other case, an active account included, gets the answer of
// a wrong password. It opens no session.
func (s *Service) CancelDeletion(ctx context.Context, in SignInInput) error {
	if s.accounts == nil {
		return apperr.New(apperr.CodeServiceUnavailable, "Account deletion is not available yet.")
	}
	acct, release, err := s.authenticate(ctx, in)
	if err != nil {
		return err
	}
	if acct.Status != domain.StatusClosing {
		return invalidCredentials()
	}
	reopened, err := s.accounts.ReopenAccount(ctx, acct.ID, s.now().UTC())
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	if !reopened { // erased, or cancelled from another window, in the meantime
		return invalidCredentials()
	}
	release()
	s.sendAccountMail(ctx, mailer.Message{
		To: []string{acct.Email}, Subject: "Open Stack : votre compte est conservé / your account is kept",
		Text: "La suppression de votre compte Open Stack est annulée. Rien n'a été effacé.\n" +
			"Ce n'était pas vous ? Changez votre mot de passe.\n\n" +
			"The deletion of your Open Stack account is cancelled. Nothing was erased.\n" +
			"Was it not you? Change your password.",
	})
	return nil
}

// sendAccountMail mails off the request path. A lost mail is worth a warning, with the error type only: a mailer error
// can carry the address.
func (s *Service) sendAccountMail(ctx context.Context, m mailer.Message) {
	if s.mail == nil {
		return
	}
	s.spawn(func() {
		c, cancel := context.WithTimeout(context.WithoutCancel(ctx), mailTimeout)
		defer cancel()
		if err := s.mail.Send(c, m); err != nil {
			slog.WarnContext(c, "identity account mail failed", slog.String("error_type", fmt.Sprintf("%T", err)))
		}
	})
}

// Export is everything the caller gave and wrote.
type Export struct {
	ExportedAt time.Time
	Account    domain.Account
	Profile    domain.Profile
	Entries    []domain.ExportEntry
	Complete   bool // false when there is more than the list can hold
}

// ExportMyData reads the caller's own data.
func (s *Service) ExportMyData(ctx context.Context, acct domain.Account) (Export, error) {
	if s.accounts == nil {
		return Export{}, apperr.New(apperr.CodeServiceUnavailable, "The download is not available yet.")
	}
	if err := s.allow(ctx, "export:user", acct.ID, exportLimit, exportWindow); err != nil {
		return Export{}, err
	}
	view, err := s.GetMe(ctx, acct)
	if err != nil {
		return Export{}, err
	}
	entries, err := s.accounts.ExportEntries(ctx, acct.ID, maxExport+1)
	if err != nil {
		return Export{}, apperr.Wrap(apperr.CodeInternal, err)
	}
	complete := len(entries) <= maxExport
	if !complete {
		entries = entries[:maxExport]
	}
	return Export{ExportedAt: s.now().UTC(), Account: view.Account, Profile: view.Profile, Entries: entries, Complete: complete}, nil
}

// authenticate checks an e-mail and a password under the sign-in limits. It returns an active or a closing account, and
// release, which gives the up-front hit back and must be called once the operation succeeded, so only failures count.
//
// ADR-0003: 5 failures per account per window. The attempt is counted UP FRONT by one atomic Hit, before the lookup
// and the password check, so N concurrent attempts cannot all read "below the limit" (issue #97). It is counted the
// same way for a known and an unknown e-mail (no 429-vs-401 oracle) and a store error fails closed.
func (s *Service) authenticate(ctx context.Context, in SignInInput) (domain.Account, func(), error) {
	fail := func(err error) (domain.Account, func(), error) { return domain.Account{}, nil, err }
	if err := s.allow(ctx, "signin:ip", ipKey(in.IP), signInIPLimit, signInWindow); err != nil {
		return fail(err)
	}
	email := normalizeEmail(in.Email)
	hitAt := s.now()
	key := s.bucketKey("signin:account", email)
	ok, retry, err := s.store.Hit(ctx, "signin:account", key, signInAccountLimit, signInWindow, hitAt)
	if err != nil {
		return fail(apperr.Wrap(apperr.CodeInternal, err)) // fail closed per ADR-0003
	}
	if !ok {
		return fail(apperr.New(apperr.CodeRateLimited, "Too many requests.").WithRetryAfter(retry))
	}
	acct, err := s.store.AccountByEmail(ctx, email)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			verifyDummy(in.Password)
			return fail(invalidCredentials())
		}
		return fail(apperr.Wrap(apperr.CodeInternal, err))
	}
	if acct.Status != domain.StatusActive && acct.Status != domain.StatusClosing {
		verifyDummy(in.Password)
		return fail(invalidCredentials())
	}
	if ok, err := password.Verify(in.Password, acct.PasswordHash); err != nil || !ok {
		return fail(invalidCredentials())
	}
	return acct, func() {
		// A give-back error must not fail an operation that succeeded; the hit then stays counted (the strict side)
		// until the window ends. The log carries neither the e-mail nor the bucket key.
		if err := s.store.GiveBack(ctx, "signin:account", key, signInWindow, hitAt); err != nil {
			slog.WarnContext(ctx, "identity sign-in rate limit give back failed", slog.String("error", err.Error()))
		}
	}, nil
}
