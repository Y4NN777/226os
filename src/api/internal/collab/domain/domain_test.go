package domain

import "testing"

var (
	anonymous = Viewer{}
	outsider  = Viewer{UserID: "bob", Verified: true}
	owner     = Viewer{UserID: "alice", Verified: true}
)

func access(visibility, audience, kind string, member, archived bool) ChannelAccess {
	return ChannelAccess{
		ProjectAccess: ProjectAccess{OwnerID: "alice", Visibility: visibility, IsMember: member},
		Audience:      audience, Kind: kind, Archived: archived,
	}
}

// Who reads what: the whole matrix of ADR-0017.
func TestCanRead(t *testing.T) {
	tests := []struct {
		visibility, audience string
		member               bool
		viewer               Viewer
		want                 bool
	}{
		{"public", AudiencePublic, false, anonymous, true},
		{"public", AudienceMembers, false, anonymous, false},
		{"public", AudienceTeam, false, anonymous, false},
		{"public", AudiencePublic, false, outsider, true},
		{"public", AudienceMembers, false, outsider, true},
		{"public", AudienceTeam, false, outsider, false},
		{"public", AudienceTeam, true, outsider, true},
		{"public", AudienceTeam, false, owner, true},
		{"public", "later", false, outsider, false},
		{"public", "later", true, outsider, true},
		{"public", AudienceTeam, true, anonymous, false},
		{"private", AudiencePublic, false, anonymous, false},
		{"private", AudiencePublic, true, outsider, false},
		{"private", AudienceTeam, false, owner, true},
	}
	for _, tc := range tests {
		if got := access(tc.visibility, tc.audience, KindDiscussion, tc.member, false).CanRead(tc.viewer); got != tc.want {
			t.Errorf("%s project, %s channel, member %t, viewer %q: read %t, want %t", tc.visibility, tc.audience, tc.member, tc.viewer.UserID, got, tc.want)
		}
	}
}

func TestCanWrite(t *testing.T) {
	tests := []struct {
		name   string
		access ChannelAccess
		viewer Viewer
		want   bool
	}{
		{"anonymous on a public channel", access("public", AudiencePublic, KindDiscussion, false, false), anonymous, false},
		{"unverified", access("public", AudienceMembers, KindDiscussion, false, false), Viewer{UserID: "bob"}, false},
		{"member account", access("public", AudienceMembers, KindDiscussion, false, false), outsider, true},
		{"outside a team channel", access("public", AudienceTeam, KindCustom, false, false), outsider, false},
		{"announcements by the team", access("public", AudiencePublic, KindAnnouncements, true, false), outsider, false},
		{"announcements by the owner", access("public", AudiencePublic, KindAnnouncements, false, false), owner, true},
		{"archived", access("public", AudienceMembers, KindCustom, false, true), owner, false},
	}
	for _, tc := range tests {
		if got := tc.access.CanWrite(tc.viewer); got != tc.want {
			t.Errorf("%s: write %t, want %t", tc.name, got, tc.want)
		}
	}
}
