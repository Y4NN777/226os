// Package service implements the identity use cases: sign-up, sign-in,
// sign-out, session state, CSRF tokens, e-mail verification and password
// reset (ADR-0003). It owns every policy decision; transport only encodes
// results.
//
// Anti-enumeration: sign-up, reset request and sign-in return generic
// responses. Sign-in still pays one Argon2id on the unknown-email path
// (password.VerifyDummy) so timing does not reveal account existence.
package service

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"log/slog"
	"net/netip"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/identity/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/identity/password"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/byline"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/mailer"
)

// Session and token lifetimes. A session expires after idleTTL without
// activity or at absoluteTTL after sign-in, whichever comes first; lastSeenEvery
// throttles how often activity is written back.
const (
	idleTTL       = 2 * time.Hour
	absoluteTTL   = 7 * 24 * time.Hour
	verifyTTL     = 24 * time.Hour
	resetTTL      = 30 * time.Minute
	lastSeenEvery = 5 * time.Minute

	// Rate limits (ADR-0003), fixed windows.
	signInAccountLimit = 5
	signInIPLimit      = 20
	signInWindow       = 15 * time.Minute
	signUpIPLimit      = 5
	signUpWindow       = time.Hour
	resetAccountLimit  = 3
	resetIPLimit       = 10
	resetWindow        = time.Hour
	confirmIPLimit     = 10
	confirmWindow      = time.Hour
	verifyIPLimit      = 10
	verifyWindow       = time.Hour
	resendAccountLimit = 3
	resendIPLimit      = 10
	resendWindow       = time.Hour
)

// Store is the persistence port. The repository implements it over sqlc;
// tests use fakes. Every method takes the request context.
type Store interface {
	CreateAccount(ctx context.Context, in NewAccount) (domain.Account, error)
	AccountByEmail(ctx context.Context, email string) (domain.Account, error)
	AccountByID(ctx context.Context, id string) (domain.Account, error)

	CreateSession(ctx context.Context, s domain.Session) (string, error)
	SessionByTokenHash(ctx context.Context, hash [32]byte) (domain.Session, error)
	RevokeSession(ctx context.Context, id, reason string, now time.Time) error
	TouchSession(ctx context.Context, id string, lastSeenAt, idleExpiresAt time.Time) error

	// CreateEmailVerification stores a new code and burns every earlier open code of the account in one
	// atomic write. Two resends at the same instant can both leave their code open (#291, bounded by the
	// account limit, both mailed to the account's own address).
	CreateEmailVerification(ctx context.Context, userID, email string, hash [32]byte, expiresAt time.Time) error
	VerifyEmail(ctx context.Context, hash [32]byte, now time.Time) error

	CreatePasswordReset(ctx context.Context, userID string, hash [32]byte, expiresAt time.Time) error
	// ResetPassword consumes the token, stores the new PHC hash and revokes
	// every session of the account in one atomic write.
	ResetPassword(ctx context.Context, hash [32]byte, phc string, now time.Time) error

	// Hit records one attempt in a fixed-window bucket and reports whether it
	// is allowed plus the retry delay when it is not. key is already hashed.
	Hit(ctx context.Context, scope string, key [32]byte, limit int, window time.Duration, now time.Time) (bool, time.Duration, error)

	// GiveBack atomically releases one hit from the bucket window that contains
	// now (never below zero). now must be the instant the matching Hit used.
	GiveBack(ctx context.Context, scope string, key [32]byte, window time.Duration, now time.Time) error

	// ---------- profiles ----------

	// ProfileByUserID returns the caller's own profile row plus skill slugs.
	ProfileByUserID(ctx context.Context, userID string) (domain.Profile, error)
	// ProfileByUsername returns the profile joined with the account status and
	// join date the public visibility decision needs.
	ProfileByUsername(ctx context.Context, username string) (domain.ProfileRecord, error)
	// ResolveSkillSlugs maps skill slugs to active tag ids; the count may be
	// smaller than the input when a slug is unknown or the tag is hidden.
	ResolveSkillSlugs(ctx context.Context, slugs []string) ([]string, error)
	// UpdateProfile applies a resolved merge patch atomically: profile columns
	// and the skill set commit or roll back together in one transaction.
	UpdateProfile(ctx context.Context, userID string, w domain.ProfileWrite) error
	// ListProfiles returns one keyset page of the people directory (E5),
	// already filtered by visibility for the audience in q: only listable
	// profiles, only the fields the audience may see, filters matching
	// visible fields only. q.Limit rows at most.
	ListProfiles(ctx context.Context, q domain.DirectoryQuery) ([]domain.DirectoryEntry, error)
}

// NewAccount is the sign-up write model. Password is the PHC hash. UsernameHash finds a reservation of the name.
type NewAccount struct {
	Email, Username, DisplayName, PasswordHash, UIlang string
	UsernameHash                                       [32]byte
}

// SignUpInput is the validated sign-up request.
type SignUpInput struct {
	Email, Password, Username, DisplayName, UIlang, IP string
}

// SignInInput is the validated sign-in request. IP is the trusted client
// address; CurrentSessionID is the session the request's cookie resolved to,
// if any — sign-in rotates exactly that session away (ADR-0003), never the
// account's other sessions.
type SignInInput struct {
	Email, Password, IP, CurrentSessionID string
}

// Service is the identity use-case boundary.
type Service struct {
	store Store
	mail  mailer.Mailer
	// Purpose keys derived from the shared secret (the same secret signs
	// pagination cursors), so no purpose ever uses the secret itself.
	bucketKeyKey []byte                         // HMAC key for rate-limit bucket keys
	csrfKey      []byte                         // HMAC key for CSRF tokens
	usernameHash func(username string) [32]byte // reservation of an erased username
	now          func() time.Time
	cursors      Cursors          // signs the people-directory cursors (WithCursors)
	baseURL      string           // public origin for mail links; empty means bare codes only
	demoProfiles bool             // list demo seed accounts in the people directory (local-dev only)
	accounts     Accounts         // account deletion and export (ADR-0019); nil answers 503
	deletion     bool             // new deletion requests are open
	github       GitHubDevelopers // committers.top external entries and profile ranks (ADR-0016); nil lists none
	// spawn runs work off the request path (a goroutine in production; tests
	// run it inline to stay deterministic).
	spawn func(func())
}

// New returns an identity service. hmacKey is the shared secret, at least 32
// bytes (config.Load enforces it); the purpose keys are derived from it. mail may be nil: verification and reset
// mails are then skipped (local-dev without SMTP relies on this).
func New(store Store, mail mailer.Mailer, hmacKey []byte, opts ...Option) *Service {
	svc := &Service{
		store: store, mail: mail, now: time.Now, spawn: func(f func()) { go f() },
		bucketKeyKey: subkey(hmacKey, "rate-limit-bucket"),
		csrfKey:      subkey(hmacKey, "csrf"),
		usernameHash: UsernameHasher(hmacKey),
	}
	for _, o := range opts {
		o(svc)
	}
	return svc
}

// Option customises a Service.
type Option func(*Service)

// WithBackground sets how work that must leave the request path (mails, reset
// tokens) is run. The default starts a goroutine; a test over a single
// database connection passes an inline runner.
func WithBackground(run func(func())) Option { return func(s *Service) { s.spawn = run } }

// WithCursors sets the codec that signs and verifies the people-directory
// page cursors. ListProfiles needs it; the composition root passes the shared
// platform codec.
func WithCursors(c Cursors) Option { return func(s *Service) { s.cursors = c } }

// WithBaseURL sets the public origin (no trailing slash) that verification and reset mails link to. Empty
// keeps the mails to the bare code. config.Load validates the value; nothing here logs it.
func WithBaseURL(origin string) Option { return func(s *Service) { s.baseURL = origin } }

// WithDemoProfiles lets the people directory list demo seed accounts
// (users.provenance = 'demo'). Off by default: staging-test and
// production-live never pass it, the composition root enables it in local-dev.
func WithDemoProfiles(on bool) Option { return func(s *Service) { s.demoProfiles = on } }

// GitHubDevelopers reads the committers.top snapshot (ADR-0016); *repository.Repository implements it.
type GitHubDevelopers interface {
	// ListExternal returns one keyset page of external entries for the audience in q, already without
	// opted-out logins and without logins a listable member shows with a github field visible to it.
	ListExternal(ctx context.Context, q domain.ExternalQuery) ([]domain.GitHubDeveloper, error)
	// GitHubRank is a login's best rank; domain.ErrNotFound when it has none or opted out.
	GitHubRank(ctx context.Context, login string) (domain.Ranking, error)
}

// WithGitHubDevelopers lists external GitHub developers in the directory and ranks on profiles.
func WithGitHubDevelopers(g GitHubDevelopers) Option { return func(s *Service) { s.github = g } }

// subkey is HKDF-Expand (RFC 5869, SHA-256, one 32-byte block) of the shared
// secret for one purpose: HMAC(secret, info || 0x01). The secret is already
// high-entropy (at least 32 bytes), so the extract step is not needed.
func subkey(secret []byte, purpose string) []byte {
	m := hmac.New(sha256.New, secret)
	m.Write([]byte("tiseo/identity/" + purpose))
	m.Write([]byte{1})
	return m.Sum(nil)
}

// SessionCookie is what transport needs to set the session cookie.
type SessionCookie struct {
	Name    string
	Value   string // plaintext token, returned once, never stored
	CSRF    string // synchronizer token derived from the session
	MaxAge  int
	Expires time.Time
}

// SessionView is the authenticated caller plus the material transport needs:
// the session id (rotation, sign-out), the stored token hash (CSRF binding)
// and the absolute expiry for the cookie Max-Age.
type SessionView struct {
	Account   domain.Account
	SessionID string
	TokenHash [32]byte
	CSRF      string
	Expires   time.Time
}

// ---------- helpers ----------

func normalizeEmail(email string) string { return strings.ToLower(strings.TrimSpace(email)) }

// randRead is crypto/rand.Read behind a variable so tests can exercise the
// entropy-failure branches.
var randRead = rand.Read

// verifyDummy is password.VerifyDummy behind a variable so tests can observe
// the timing-equalization work on enumeration paths.
var verifyDummy = password.VerifyDummy

// hashPassword is password.Hash behind a variable so tests can inject the
// entropy-failure branch.
var hashPassword = password.Hash

func randToken() (string, [32]byte, error) {
	b := make([]byte, 32)
	if _, err := randRead(b); err != nil {
		return "", [32]byte{}, err
	}
	return base64.RawURLEncoding.EncodeToString(b), sha256.Sum256(b), nil
}

func hashToken(plain string) ([32]byte, error) {
	b, err := base64.RawURLEncoding.DecodeString(plain)
	if err != nil || len(b) != 32 {
		return [32]byte{}, errors.New("bad token encoding")
	}
	return sha256.Sum256(b), nil
}

// bucketKey is the HMAC the rate-limit table stores instead of the raw IP or
// e-mail (ADR-0003: "keyed by an HMAC of the IP or the normalized email").
func (s *Service) bucketKey(scope, value string) [32]byte {
	m := hmac.New(sha256.New, s.bucketKeyKey)
	m.Write([]byte(scope + "|" + value))
	var out [32]byte
	copy(out[:], m.Sum(nil))
	return out
}

// allow records one hit and maps an exhausted bucket to 429 RATE_LIMITED.
func (s *Service) allow(ctx context.Context, scope, value string, limit int, window time.Duration) error {
	ok, retry, err := s.store.Hit(ctx, scope, s.bucketKey(scope, value), limit, window, s.now())
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err) // fail closed per ADR-0003
	}
	if !ok {
		return apperr.New(apperr.CodeRateLimited, "Too many requests.").WithRetryAfter(retry)
	}
	return nil
}

// clientIP reduces the address to the rate-limit identity. Only the
// Traefik-trusted X-Forwarded-For entry may be used; transport passes the
// resolved value, this keeps the /24-or-/48 prefix rule local.
func ipKey(ip string) string {
	a, err := netip.ParseAddr(strings.TrimSpace(ip))
	if err != nil {
		return "unknown"
	}
	if a.Is4() {
		b := a.As4()
		return netip.AddrFrom4([4]byte{b[0], b[1], b[2], 0}).String() + "/24"
	}
	// Everything ParseAddr returns that is not Is4 is IPv6 (BitLen 128), so
	// Prefix(48) cannot fail.
	p, _ := a.Prefix(48)
	return p.String()
}

// csrfToken derives the synchronizer token from stored secret material, so
// the plaintext is never persisted: for a session it is HMAC(token_hash) and
// for the anonymous pre-session flow it is HMAC(pre-session secret). The
// derived value rotates with the session, as ADR-0003 requires.
func (s *Service) csrfToken(secret [32]byte) string {
	m := hmac.New(sha256.New, s.csrfKey)
	m.Write(secret[:])
	m.Write([]byte("|tiseo-csrf"))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

// sessionSecrets builds the cookie + CSRF material for a fresh session.
func (s *Service) sessionSecrets() (SessionCookie, domain.Session, error) {
	plain, tokenHash, err := randToken()
	if err != nil {
		return SessionCookie{}, domain.Session{}, err
	}
	csrf := s.csrfToken(tokenHash)
	csrfHash := sha256.Sum256([]byte(csrf))
	now := s.now()
	sess := domain.Session{
		TokenHash: tokenHash, CSRFHash: csrfHash,
		CreatedAt: now, LastSeenAt: now, AuthenticatedAt: now,
		IdleExpiresAt: now.Add(idleTTL), AbsoluteExpiresAt: now.Add(absoluteTTL),
	}
	return SessionCookie{
		Value: plain, CSRF: csrf, MaxAge: int(absoluteTTL.Seconds()), Expires: now.Add(absoluteTTL),
	}, sess, nil
}

// ---------- sign-up ----------

// SignUp creates the account and queues the verification mail. It returns nil
// on every non-error path, including "email already registered": the caller
// always answers 202 Accepted (no enumeration).
func (s *Service) SignUp(ctx context.Context, in SignUpInput) error {
	if err := s.allow(ctx, "signup:ip", ipKey(in.IP), signUpIPLimit, signUpWindow); err != nil {
		return err
	}
	email := normalizeEmail(in.Email)
	// Policy check before the lookup: an invalid password must get the same
	// 422 whether or not the e-mail is registered, or the response leaks
	// account existence.
	if !password.Valid(in.Password) {
		return apperr.New(apperr.CodeValidation, "password does not meet the policy.").
			WithViolations(apperr.Violation{Field: "/password", Code: "invalid_value"})
	}
	// PostgreSQL text holds neither NUL nor invalid UTF-8: refuse them here (422, same answer whether or not the e-mail
	// is registered, before any hash or write) instead of a 22021 constraint failure mapped to 500.
	if !validText(in.DisplayName) {
		return apperr.New(apperr.CodeValidation, "display_name must be valid text.").
			WithViolations(apperr.Violation{Field: "/display_name", Code: "invalid_value"})
	}
	// deleted-... is what the site shows and stores for an erased account (ADR-0019), and private-account what it shows
	// for a project owner with a hidden profile: nobody may sign with them.
	if strings.HasPrefix(in.Username, "deleted-") || in.Username == byline.PrivateUsername {
		return apperr.New(apperr.CodeValidation, "username is reserved.").
			WithViolations(apperr.Violation{Field: "/username", Code: "invalid_value"})
	}
	if _, err := s.store.AccountByEmail(ctx, email); err == nil {
		// Pay the same Argon2id cost as a new account so the response time
		// does not reveal that the e-mail is already registered.
		verifyDummy(in.Password)
		return nil
	} else if !errors.Is(err, domain.ErrNotFound) {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	phc, err := hashPassword(in.Password)
	if err != nil {
		// Valid() already passed, so this is an entropy failure, not policy.
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	display := strings.TrimSpace(in.DisplayName)
	if display == "" {
		display = in.Username
	}
	acct, err := s.store.CreateAccount(ctx, NewAccount{
		Email: email, Username: in.Username, DisplayName: display,
		PasswordHash: phc, UIlang: in.UIlang, UsernameHash: s.usernameHash(in.Username),
	})
	if err != nil {
		if errors.Is(err, domain.ErrEmailTaken) || errors.Is(err, domain.ErrUsernameTaken) {
			return nil // race with an existing account: still generic 202
		}
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	s.sendVerification(ctx, acct)
	return nil
}

// sendVerification issues a 24 h single-use token and mails the link. A
// failure is logged; it never changes the response.
func (s *Service) sendVerification(ctx context.Context, acct domain.Account) {
	if s.mail == nil {
		return
	}
	plain, hash, err := randToken()
	if err != nil {
		return
	}
	if err := s.store.CreateEmailVerification(ctx, acct.ID, acct.Email, hash, s.now().Add(verifyTTL)); err != nil {
		slog.WarnContext(ctx, "identity verification token write failed", requestID(ctx), slog.String("error", err.Error()))
		return
	}
	s.sendMail(ctx, "identity verification mail failed", s.verificationMail(acct.Email, plain))
}

// verificationMail is the verification mail of a sign-up or a resend.
func (s *Service) verificationMail(to, plain string) mailer.Message {
	return mailer.Message{
		To: []string{to}, Subject: "Verify your Tiseo e-mail",
		Text: s.mailBody("Confirm your e-mail address:", "/verifier-email", plain, "24 hours"),
	}
}

// mailBody is the text of a verification or reset mail. Without a base URL it is the intro, the bare code and
// the lifetime. With one, the code travels in the URL fragment (never sent to a server, so not in an access
// log or a Referer) and stays on its own line as a fallback. The body is never logged.
func (s *Service) mailBody(intro, page, code, lifetime string) string {
	if s.baseURL == "" {
		return intro + "\n\n" + code + "\n\nThis link expires in " + lifetime + "."
	}
	return intro + "\n\n" + s.baseURL + page + "#token=" + code +
		"\n\nOr paste this code:\n" + code + "\n\nThis link expires in " + lifetime + "."
}

// mailTimeout bounds a detached send: the request path must not wait on SMTP.
const mailTimeout = 30 * time.Second

// sendMail delivers off the request path so silent and known-account
// responses stay in the same time envelope (no SMTP-timing oracle). failed is
// the warning of a lost mail.
func (s *Service) sendMail(ctx context.Context, failed string, m mailer.Message) {
	s.spawn(func() {
		c, cancel := context.WithTimeout(context.WithoutCancel(ctx), mailTimeout)
		defer cancel()
		s.deliver(c, failed, m)
	})
}

// deliver sends m and reports whether it left. The caller of the API never
// learns of a lost mail, so an operator must (#374): the warning says why,
// never to whom.
func (s *Service) deliver(ctx context.Context, failed string, m mailer.Message) bool {
	err := s.mail.Send(ctx, m)
	if err != nil {
		slog.WarnContext(ctx, failed, requestID(ctx), slog.String("reason", mailer.Reason(err)))
	}
	return err == nil
}

// requestID links a log line to the access log of the request.
func requestID(ctx context.Context) slog.Attr {
	return slog.String("request_id", httpx.RequestID(ctx))
}

// ---------- sign-in ----------

// SignInResult is the outcome transport encodes: cookie material plus the
// account. On failure it is the generic invalid-credentials error.
type SignInResult struct {
	Cookie  SessionCookie
	Account domain.Account
}

// SignIn authenticates and rotates the session. Every failure path returns
// the same ErrInvalidCredentials problem; rate limiting is checked first.
func (s *Service) SignIn(ctx context.Context, in SignInInput) (SignInResult, error) {
	acct, release, err := s.authenticate(ctx, in)
	if err != nil {
		return SignInResult{}, err
	}
	// Only the right password reaches this line. It never cancels a deletion by itself (ADR-0019).
	if acct.Status == domain.StatusClosing {
		release()
		return SignInResult{}, apperr.New(apperr.CodeAccountClosing, "This account is waiting for its deletion. Cancel the deletion to keep it.")
	}
	cookie, sess, err := s.sessionSecrets()
	if err != nil {
		return SignInResult{}, apperr.Wrap(apperr.CodeInternal, err)
	}
	sess.UserID = acct.ID
	sess.ID = uuid.NewString()
	if _, err := s.store.CreateSession(ctx, sess); err != nil {
		return SignInResult{}, apperr.Wrap(apperr.CodeInternal, err)
	}
	// Rotation: only the session this request carried is revoked.
	if in.CurrentSessionID != "" {
		if err := s.store.RevokeSession(ctx, in.CurrentSessionID, "rotated", s.now()); err != nil {
			return SignInResult{}, apperr.Wrap(apperr.CodeInternal, err)
		}
	}
	release()
	cookie.Name = "" // transport picks the profile-specific name
	return SignInResult{Cookie: cookie, Account: acct}, nil
}

// ---------- session ----------

// ResolveSession turns a cookie plaintext into the live session view. It
// returns ErrUnauthenticated for missing, unknown, expired or revoked tokens
// alike, and for an account that is no longer active. It refreshes last_seen_at
// (and the idle deadline) at most every five minutes.
func (s *Service) ResolveSession(ctx context.Context, plain string) (SessionView, error) {
	if plain == "" {
		return SessionView{}, unauthenticated()
	}
	hash, err := hashToken(plain)
	if err != nil {
		return SessionView{}, unauthenticated()
	}
	sess, err := s.store.SessionByTokenHash(ctx, hash)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return SessionView{}, unauthenticated()
		}
		return SessionView{}, apperr.Wrap(apperr.CodeInternal, err)
	}
	now := s.now()
	if !sess.Active(now) {
		return SessionView{}, unauthenticated()
	}
	if now.Sub(sess.LastSeenAt) >= lastSeenEvery {
		// Cap the refreshed idle expiry at the absolute expiry: beyond the
		// session's last two hours an uncapped value would violate
		// sessions_expiry_ck and the touch would silently fail forever.
		idle := now.Add(idleTTL)
		if idle.After(sess.AbsoluteExpiresAt) {
			idle = sess.AbsoluteExpiresAt
		}
		_ = s.store.TouchSession(ctx, sess.ID, now, idle)
	}
	acct, err := s.store.AccountByID(ctx, sess.UserID)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return SessionView{}, unauthenticated()
		}
		return SessionView{}, apperr.Wrap(apperr.CodeInternal, err)
	}
	if acct.Status != "active" {
		return SessionView{}, unauthenticated()
	}
	return SessionView{
		Account: acct, SessionID: sess.ID, TokenHash: sess.TokenHash,
		CSRF: s.csrfToken(sess.TokenHash), Expires: sess.AbsoluteExpiresAt,
	}, nil
}

// SignOut revokes the caller's session. Anonymous or invalid sessions are a
// no-op success so sign-out never leaks session state.
func (s *Service) SignOut(ctx context.Context, plain string) error {
	if plain == "" {
		return nil
	}
	hash, err := hashToken(plain)
	if err != nil {
		return nil
	}
	sess, err := s.store.SessionByTokenHash(ctx, hash)
	if err != nil {
		// Only a missing session is the silent no-op; a store failure must
		// surface so the client retries instead of keeping a live session.
		if errors.Is(err, domain.ErrNotFound) {
			return nil
		}
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	if err := s.store.RevokeSession(ctx, sess.ID, "logout", s.now()); err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	return nil
}

// ---------- CSRF ----------

// AnonymousCSRF issues the pre-session CSRF flow: a random secret that
// transport stores in the host-only pre-session cookie; the synchronizer
// token returned to the client is derived from it.
func (s *Service) AnonymousCSRF() (secret, token string, err error) {
	b := make([]byte, 32)
	if _, err := randRead(b); err != nil {
		return "", "", err
	}
	secret = base64.RawURLEncoding.EncodeToString(b)
	return secret, s.csrfToken(sha256.Sum256(b)), nil
}

// PreSessionCSRF derives the synchronizer token for an existing pre-session
// secret cookie, so GET /auth/csrf and GET /auth/session can answer without
// rotating the secret on every call. ok is false for a malformed secret.
func (s *Service) PreSessionCSRF(secret string) (token string, ok bool) {
	b, err := base64.RawURLEncoding.DecodeString(secret)
	if err != nil || len(b) != 32 {
		return "", false
	}
	return s.csrfToken(sha256.Sum256(b)), true
}

// CheckCSRF verifies the X-CSRF-Token header against session-bound or
// pre-session material. sessionHash is the stored session token hash (nil for
// anonymous calls, which use the pre-session secret instead).
func (s *Service) CheckCSRF(sessionHash *[32]byte, preSessionSecret, header string) bool {
	if header == "" {
		return false
	}
	var want string
	if sessionHash != nil {
		want = s.csrfToken(*sessionHash)
	} else if preSessionSecret != "" {
		b, err := base64.RawURLEncoding.DecodeString(preSessionSecret)
		if err != nil || len(b) != 32 {
			return false
		}
		want = s.csrfToken(sha256.Sum256(b))
	} else {
		return false
	}
	return hmac.Equal([]byte(want), []byte(header))
}

// ---------- e-mail verification ----------

// VerifyEmail consumes a 24 h single-use token and marks the account
// verified. Unknown, expired or replayed tokens all return INVALID_TOKEN.
func (s *Service) VerifyEmail(ctx context.Context, plain string, clientIP ...string) error {
	ip := ""
	if len(clientIP) > 0 {
		ip = clientIP[0]
	}
	if err := s.allow(ctx, "verify:ip", ipKey(ip), verifyIPLimit, verifyWindow); err != nil {
		return err
	}
	hash, err := hashToken(plain)
	if err != nil {
		return invalidToken()
	}
	if err := s.store.VerifyEmail(ctx, hash, s.now()); err != nil {
		if errors.Is(err, domain.ErrTokenInvalid) {
			return invalidToken()
		}
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	return nil
}

// ResendEmailVerification always succeeds silently: it mails a new 24 h code, which invalidates every earlier
// one, when the account exists, is active and still waits for verification, and does nothing otherwise. Both
// limits are hit and the token is drawn before the lookup, so neither a 429 nor a 500 tells accounts apart;
// the token write and the mail leave the request path together, like the reset request.
func (s *Service) ResendEmailVerification(ctx context.Context, email, ip string) error {
	if err := s.allow(ctx, "resend:ip", ipKey(ip), resendIPLimit, resendWindow); err != nil {
		return err
	}
	normalized := normalizeEmail(email)
	if err := s.allow(ctx, "resend:account", normalized, resendAccountLimit, resendWindow); err != nil {
		return err
	}
	plain, hash, err := randToken()
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	acct, err := s.store.AccountByEmail(ctx, normalized)
	if err != nil || acct.Status != "active" || acct.EmailVerified || s.mail == nil {
		return nil // unknown, inactive, already verified, lookup failure or no mailer: same silent 202
	}
	expires, msg := s.now().Add(verifyTTL), s.verificationMail(acct.Email, plain)
	s.spawn(func() {
		c, cancel := context.WithTimeout(context.WithoutCancel(ctx), mailTimeout)
		defer cancel()
		if err := s.store.CreateEmailVerification(c, acct.ID, acct.Email, hash, expires); err != nil {
			slog.WarnContext(c, "identity verification resend token write failed", requestID(c), slog.String("error", err.Error()))
			return
		}
		// The earlier codes are already burned, so a lost mail is worth a warning (#291).
		s.deliver(c, "identity verification resend mail failed", msg)
	})
	return nil
}

// ---------- password reset ----------

// RequestPasswordReset always succeeds silently: it mails a 30 min single-use
// token when the account exists and is active, and does nothing otherwise.
func (s *Service) RequestPasswordReset(ctx context.Context, email, ip string) error {
	if err := s.allow(ctx, "reset:ip", ipKey(ip), resetIPLimit, resetWindow); err != nil {
		return err
	}
	normalized := normalizeEmail(email)
	if err := s.allow(ctx, "reset:account", normalized, resetAccountLimit, resetWindow); err != nil {
		return err // hit before the lookup so 429 does not reveal account existence
	}
	acct, err := s.store.AccountByEmail(ctx, normalized)
	// A closing account may reset its password: without it, somebody who forgot it could not cancel the deletion.
	if err != nil || (acct.Status != domain.StatusActive && acct.Status != domain.StatusClosing) || s.mail == nil {
		// Unknown, inactive, lookup failure or no mailer: same silent 202. Written off the request path, like the rest.
		level, result := slog.LevelInfo, "ignored"
		if err != nil && !errors.Is(err, domain.ErrNotFound) {
			level, result = slog.LevelWarn, "failed"
		}
		s.spawn(func() { logReset(context.WithoutCancel(ctx), level, result) })
		return nil
	}
	plain, hash, err := randToken()
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	// The token write and the mail leave the request path together: the known
	// and the unknown account then do the same synchronous work (two bucket
	// hits and one lookup), so neither the response time nor a store error
	// tells them apart. A failed write simply sends no mail; the person asks again.
	expires, msg := s.now().Add(resetTTL), mailer.Message{
		To: []string{acct.Email}, Subject: "Reset your Tiseo password",
		Text: s.mailBody("Reset your password:", "/reinitialiser", plain, "30 minutes"),
	}
	s.spawn(func() {
		c, cancel := context.WithTimeout(context.WithoutCancel(ctx), mailTimeout)
		defer cancel()
		if err := s.store.CreatePasswordReset(c, acct.ID, hash, expires); err != nil {
			// Invisible to the caller by design; visible to operators (no email, no token).
			slog.WarnContext(c, "identity password reset token write failed", requestID(c), slog.String("error", err.Error()))
			logReset(c, slog.LevelWarn, "failed")
			return
		}
		if !s.deliver(c, "identity password reset mail failed", msg) {
			logReset(c, slog.LevelWarn, "failed")
			return
		}
		logReset(c, slog.LevelInfo, "issued")
	})
	return nil
}

// logReset says what became of a reset request. It names no address and no
// account: with the request id, it tells an ignored request from a failure.
func logReset(ctx context.Context, level slog.Level, result string) {
	slog.LogAttrs(ctx, level, "identity password reset requested", requestID(ctx), slog.String("result", result))
}

// ConfirmPasswordReset validates and hashes the new password first — a weak
// password must not burn the single-use token — then consumes the token and
// applies hash + session revocation in one atomic store call.
func (s *Service) ConfirmPasswordReset(ctx context.Context, plain, newPassword, ip string) error {
	// Anonymous endpoint that pays one Argon2id per call: bound it per IP
	// before any token or password work.
	if err := s.allow(ctx, "confirm:ip", ipKey(ip), confirmIPLimit, confirmWindow); err != nil {
		return err
	}
	hash, err := hashToken(plain)
	if err != nil {
		return invalidToken()
	}
	if !password.Valid(newPassword) {
		return apperr.New(apperr.CodeValidation, "password does not meet the policy.").
			WithViolations(apperr.Violation{Field: "/new_password", Code: "invalid_value"})
	}
	phc, err := hashPassword(newPassword)
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	if err := s.store.ResetPassword(ctx, hash, phc, s.now()); err != nil {
		if errors.Is(err, domain.ErrTokenInvalid) {
			return invalidToken()
		}
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	return nil
}

// ---------- error mapping ----------

func unauthenticated() error {
	return apperr.New(apperr.CodeUnauthenticated, "Authentication required.")
}

func invalidCredentials() error {
	return apperr.New(apperr.CodeInvalidCredentials, "Invalid e-mail or password.")
}

func invalidToken() error {
	return apperr.New(apperr.CodeInvalidToken, "The token is invalid or expired.")
}

func notFound() error {
	return apperr.New(apperr.CodeNotFound, "Not found.")
}
