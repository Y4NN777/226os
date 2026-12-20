//go:build integration

package pgtest

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
)

// Local-dev seeds (db/seeds/local-dev/, loaded by `make seed` for APP_ENV=local-dev only, after db/seeds/*.sql):
// fictional members for the Connect directory, never real people. They must load on top of the shared seed, be demo
// accounts with no credentials and no link to a GitHub account, be listable by the directory rule, and never fail on a
// username or an e-mail address that another account already holds.

func localDevSeedBatch(t *testing.T) string {
	t.Helper()
	paths, err := filepath.Glob(filepath.Join(repoRoot(t), "db", "seeds", "local-dev", "*.sql"))
	if err != nil {
		t.Fatal(err)
	}
	if len(paths) == 0 {
		t.Fatal("no local-dev seed files")
	}
	sort.Strings(paths)
	var sb strings.Builder
	for _, p := range paths {
		b, err := os.ReadFile(p)
		if err != nil {
			t.Fatal(err)
		}
		sb.Write(b)
		sb.WriteString("\n")
	}
	return sb.String()
}

func TestLocalDevSeedMembers(t *testing.T) {
	ctx, conn, _ := seededDB(t)
	batch := localDevSeedBatch(t)
	if err := runSeed(ctx, t, conn, batch); err != nil {
		t.Fatalf("local-dev seed: %v", err)
	}
	const block = `u.id::text BETWEEN '01900000-0000-7000-8000-000000000b01' AND '01900000-0000-7000-8000-000000000bff'`
	const members = `SELECT count(*) FROM users u JOIN profiles p ON p.user_id = u.id WHERE ` + block
	n := scalarInt(ctx, t, conn, `SELECT count(*) FROM users u WHERE `+block)
	if n < 40 {
		t.Fatalf("demo members = %d, want at least 40", n)
	}
	// Invented people only: a demo account, a pseudonym that says so, an address that receives nothing, no GitHub login.
	if got := scalarInt(ctx, t, conn, members+` AND u.provenance = 'demo' AND p.username LIKE 'demo-%' AND p.display_name LIKE '% (démo)'
	  AND u.email = p.username || '@demo.tiseo.invalid' AND p.github_username IS NULL AND p.bio IS NULL AND p.intent IS NULL
	  AND NOT EXISTS (SELECT 1 FROM user_credentials c WHERE c.user_id = u.id)`); got != n {
		t.Fatalf("%d of %d members are clearly fictional demo accounts", got, n)
	}
	// Listable by the member directory rule, each with a country, languages and skills.
	if got := scalarInt(ctx, t, conn, members+` AND u.status = 'active' AND p.open_to_collab AND p.profile_visibility = 'public'
	  AND p.open_to_collab_visibility = 'public' AND p.country_visibility = 'public' AND p.country_code IS NOT NULL AND p.languages <> '{}'
	  AND p.skills_visibility = 'public' AND (SELECT count(*) FROM user_skills s WHERE s.user_id = u.id) = 3`); got != n {
		t.Fatalf("%d of %d members are listable with three skills", got, n)
	}
	if got := scalarInt(ctx, t, conn, `SELECT count(DISTINCT p.country_code) FROM users u JOIN profiles p ON p.user_id = u.id WHERE `+block); got < 20 {
		t.Fatalf("members of %d countries, want at least 20", got)
	}
	// Every field of work of the home has people.
	for _, subject := range []string{"ia", "data", "blockchain", "web", "mobile", "embarque", "securite", "infra"} {
		if got := scalarInt(ctx, t, conn, `SELECT count(*) FROM users u JOIN user_skills s ON s.user_id = u.id JOIN tags t ON t.id = s.tag_id
		  WHERE `+block+` AND t.slug = '`+subject+`'`); got < 3 {
			t.Errorf("%d members know %s, want at least 3", got, subject)
		}
	}

	// Idempotent: a second run changes nothing.
	const content = `SELECT md5(string_agg(u::text || p::text, '' ORDER BY u.id)) || (SELECT count(*) FROM user_skills) FROM users u JOIN profiles p ON p.user_id = u.id`
	var before, after string
	if err := conn.QueryRow(ctx, content).Scan(&before); err != nil {
		t.Fatal(err)
	}
	if err := runSeed(ctx, t, conn, batch); err != nil {
		t.Fatalf("second local-dev seed: %v", err)
	}
	if err := conn.QueryRow(ctx, content).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if after != before {
		t.Fatal("a second run changed the seeded members")
	}
}

// An account that already holds one of the seeded usernames, or one of their addresses without a profile (#330 notes
// seed-email-unique-conflict, seed-email-uq-unguarded): that member is skipped, the rest loads, nothing live changes.
func TestLocalDevSeedSkipsTakenUsernameAndEmail(t *testing.T) {
	ctx, conn, _ := seededDB(t)
	for _, s := range []string{
		`INSERT INTO users (id, email) VALUES ('01900000-0000-7000-8000-00000000f001', 'live1@example.org'), ('01900000-0000-7000-8000-00000000f003', 'demo-fonio@demo.tiseo.invalid')`,
		`INSERT INTO profiles (user_id, username, display_name) VALUES ('01900000-0000-7000-8000-00000000f001', 'demo-karite', 'Live one')`,
	} {
		if _, err := conn.Exec(ctx, s); err != nil {
			t.Fatalf("%s: %v", s, err)
		}
	}
	if err := runSeed(ctx, t, conn, localDevSeedBatch(t)); err != nil {
		t.Fatalf("local-dev seed over live accounts: %v", err)
	}
	for _, tc := range []struct {
		name, query string
		want        int
	}{
		{"the live profile is unchanged", `SELECT count(*) FROM profiles WHERE username = 'demo-karite' AND display_name = 'Live one'`, 1},
		{"no user without its profile", `SELECT count(*) FROM users WHERE email = 'demo-karite@demo.tiseo.invalid'`, 0},
		{"the taken address gives no profile", `SELECT count(*) FROM profiles WHERE username = 'demo-fonio'`, 0},
		{"the live accounts get no skill", `SELECT count(*) FROM user_skills WHERE user_id IN ('01900000-0000-7000-8000-00000000f001', '01900000-0000-7000-8000-00000000f003')`, 0},
		{"the rest is loaded", `SELECT count(*) FROM profiles WHERE username = 'demo-harmattan'`, 1},
	} {
		if got := scalarInt(ctx, t, conn, tc.query); got != tc.want {
			t.Errorf("%s: %d, want %d", tc.name, got, tc.want)
		}
	}
}
