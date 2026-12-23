// Package domain holds the collaboration types (ADR-0017): the team of a project, its channels, and
// the single rule that says who may read or write in one.
package domain

import (
	"errors"
	"time"
)

// Audiences of a channel (project_channels_audience_ck): everyone, signed-in members, the team.
const (
	AudiencePublic  = "public"
	AudienceMembers = "members"
	AudienceTeam    = "team"
)

// Kinds of channel (project_channels_kind_ck).
const (
	KindAnnouncements = "announcements"
	KindDiscussion    = "discussion"
	KindNeed          = "need"
	KindCustom        = "custom"
)

// Roles in a team.
const (
	RoleOwner  = "owner"
	RoleMember = "member"
)

const visibilityPublic = "public"

var (
	// ErrNotFound is a project, channel, message or member that is missing or removed.
	ErrNotFound = errors.New("collab: not found")
	// ErrNameTaken is a channel name already used in the project.
	ErrNameTaken = errors.New("collab: channel name taken")
	// ErrAlreadyReported is a message this person has already reported.
	ErrAlreadyReported = errors.New("collab: already reported")
	// ErrTooManyChannels is a project that reached its limit of open channels.
	ErrTooManyChannels = errors.New("collab: too many channels")
)

// Viewer is the caller. An empty UserID is anonymous.
type Viewer struct {
	UserID   string
	Verified bool
}

// ProjectAccess is what a decision needs to know about a project and the caller's place in it.
type ProjectAccess struct {
	OwnerID, Visibility string
	IsMember            bool
}

// Owns reports whether v owns the project.
func (a ProjectAccess) Owns(v Viewer) bool { return v.UserID != "" && v.UserID == a.OwnerID }

// Visible reports whether v may know the project exists. A private project is its owner's alone.
func (a ProjectAccess) Visible(v Viewer) bool { return a.Visibility == visibilityPublic || a.Owns(v) }

// InTeam reports whether v is the owner or a member.
func (a ProjectAccess) InTeam(v Viewer) bool { return a.Owns(v) || (v.UserID != "" && a.IsMember) }

// ChannelAccess is what a decision needs to know about a channel.
type ChannelAccess struct {
	ProjectAccess
	ProjectID, Kind, Audience string
	Archived                  bool
}

// CanRead is the audience rule. An unknown audience is read by the team only.
func (a ChannelAccess) CanRead(v Viewer) bool {
	switch {
	case !a.Visible(v):
		return false
	case a.InTeam(v), a.Audience == AudiencePublic:
		return true
	default:
		return a.Audience == AudienceMembers && v.UserID != ""
	}
}

// CanWrite adds to CanRead a verified account, an open channel and, for announcements, ownership.
func (a ChannelAccess) CanWrite(v Viewer) bool {
	return v.UserID != "" && v.Verified && !a.Archived && a.CanRead(v) &&
		(a.Kind != KindAnnouncements || a.Owns(v))
}

// Channel is one channel as a read returns it. Name is empty for announcements and discussion.
type Channel struct {
	ID, ProjectID, Kind, Name, Audience string
	NeedID, NeedStatus                  string
	CanWrite                            bool
	CreatedAt                           time.Time
	ArchivedAt, LastMessageAt           *time.Time
}

// NewChannel is a validated createProjectChannel.
type NewChannel struct {
	ProjectID, Name, Audience, CreatedBy string
}

// ChannelPatch is a validated updateChannel; nil means unchanged.
type ChannelPatch struct {
	Name, Audience *string
	Archived       *bool
}

// Person is a byline: username and display name only. Private is the project owner for a caller who may not open their
// profile: the other fields are then empty.
type Person struct {
	ID, Username, DisplayName string
	Private                   bool
}

// Message is one message. Role is empty when the author is not in the team, or chose not to be listed
// and the caller is not in it either.
type Message struct {
	ID, ChannelID, Body, Role string
	Author                    Person
	CreatedAt                 time.Time
	// Hidden by a moderator: only its author receives it (ADR-0021).
	Hidden bool
}

// MessageQuery is one page request. Limit is the page size plus one; OnlyID reads one message.
type MessageQuery struct {
	ChannelID, OnlyID, AfterID string
	// ViewerID receives their own hidden messages; empty for an anonymous caller.
	ViewerID     string
	InTeam       bool
	AfterCreated *time.Time
	Limit        int
}

// MessageAccess is a message with its channel.
type MessageAccess struct {
	ChannelAccess
	AuthorID string
	Hidden   bool
}

// NewReport is a validated reportChannelMessage (ADR-0021). Comment may be empty.
type NewReport struct {
	MessageID, ReporterID, Reason, Comment string
}

// Member is one person of a team.
type Member struct {
	Person
	Role, NeedTitle string
	Listed          bool
	JoinedAt        time.Time
}
