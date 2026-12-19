//go:build integration

package pgtest

import (
	"fmt"
	"strings"
	"testing"
)

// The database holds the bounds of a chosen cover on the three kinds of content that have one, and the same families as
// the contract.
func TestCoverConstraints(t *testing.T) {
	conn := migratedDB(t.Context(), t)
	if _, err := conn.Exec(t.Context(), fixtureGraph); err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"projects", "learn_articles", "setups"} {
		var rows, chosen int
		if err := conn.QueryRow(t.Context(), `SELECT count(*), count(cover_variant) + count(cover_family) FROM `+table).Scan(&rows, &chosen); err != nil || rows == 0 || chosen != 0 {
			t.Fatalf("%s: %d rows, %d chosen covers before anybody chose, %v", table, rows, chosen, err)
		}
		for cover, accepted := range map[string]bool{
			"0, NULL": true, "999, NULL": true, "NULL, NULL": true, "-1, NULL": false, "1000, NULL": false,
			"3, 'salmon'": false, "3, ''": false, "NULL, 'data'": false,
		} {
			_, err := conn.Exec(t.Context(), fmt.Sprintf(`UPDATE %s SET (cover_variant, cover_family) = (SELECT v::smallint, f FROM (VALUES (%s)) AS c (v, f))`, table, cover))
			if accepted != (err == nil) || err != nil && !strings.Contains(err.Error(), table+"_cover_ck") {
				t.Errorf("%s (%s): %v", table, cover, err)
			}
		}
		for _, family := range []string{
			"payment", "messaging", "maps", "api", "security", "code", "agents", "field", "data", "blockchain", "devices", "infrastructure",
		} {
			if _, err := conn.Exec(t.Context(), `UPDATE `+table+` SET cover_variant = 3, cover_family = $1`, family); err != nil {
				t.Errorf("%s, %s: %v", table, family, err)
			}
		}
	}
}
