-- Collaboration (ADR-0017): the team of a project, its channels and their messages. Reads never return a
-- project that is not published; who may read or write is decided by domain.ChannelAccess on the row
-- ChannelAccess returns, and ListChannels applies the same audience rule in SQL.

-- name: CollabProject :one
-- What the caller is to the project. No caller gives is_member false.
SELECT p.owner_id, p.visibility,
       EXISTS (SELECT 1 FROM project_members m
               WHERE m.project_id = p.id AND m.user_id = sqlc.narg('viewer_id')::uuid)::boolean AS is_member
FROM projects p
WHERE p.id = sqlc.arg('project_id')::uuid AND p.status = 'published';

-- name: EnsureChannels :exec
-- The default channels of a project and one per need. Idempotent: it fills what a project or a need
-- created without them is missing.
WITH p AS (
  SELECT id, owner_id FROM projects WHERE id = sqlc.arg('project_id')::uuid
), defaults AS (
  INSERT INTO project_channels (project_id, kind, audience, created_by)
  SELECT p.id, k.kind, k.audience, p.owner_id
  FROM p CROSS JOIN (VALUES ('announcements', 'public'), ('discussion', 'members')) AS k (kind, audience)
  ON CONFLICT DO NOTHING
)
INSERT INTO project_channels (project_id, kind, need_id, audience, created_by)
SELECT n.project_id, 'need', n.id, 'members', n.created_by
FROM contribution_needs n JOIN p ON p.id = n.project_id
ON CONFLICT DO NOTHING;

-- name: ListChannels :many
-- Only the channels the caller may read: public for everyone, members once signed in, team for the team
-- and the owner. Announcements, discussion, the owner's channels, then one per need.
SELECT c.id, c.project_id, c.kind, COALESCE(c.name, n.title, '')::text AS name, c.need_id,
       COALESCE(n.status, '')::text AS need_status, c.audience, c.created_at, c.archived_at,
       (SELECT max(m.created_at) FROM channel_messages m
        WHERE m.channel_id = c.id AND m.removed_at IS NULL AND m.hidden_at IS NULL)::timestamptz AS last_message_at
FROM project_channels c
LEFT JOIN contribution_needs n ON n.id = c.need_id
WHERE c.project_id = sqlc.arg('project_id')::uuid
  AND (c.audience = 'public'
       OR (c.audience = 'members' AND sqlc.arg('signed_in')::boolean)
       OR sqlc.arg('in_team')::boolean)
ORDER BY array_position(ARRAY['announcements','discussion','custom','need'], c.kind), c.created_at, c.id
LIMIT 200;

-- name: ChannelAccess :one
SELECT c.project_id, c.kind, c.audience, (c.archived_at IS NOT NULL)::boolean AS archived,
       p.owner_id, p.visibility,
       EXISTS (SELECT 1 FROM project_members m
               WHERE m.project_id = p.id AND m.user_id = sqlc.narg('viewer_id')::uuid)::boolean AS is_member
FROM project_channels c
JOIN projects p ON p.id = c.project_id AND p.status = 'published'
WHERE c.id = sqlc.arg('channel_id')::uuid;

-- name: GetChannel :one
SELECT c.id, c.project_id, c.kind, COALESCE(c.name, n.title, '')::text AS name, c.need_id,
       COALESCE(n.status, '')::text AS need_status, c.audience, c.created_at, c.archived_at,
       (SELECT max(m.created_at) FROM channel_messages m
        WHERE m.channel_id = c.id AND m.removed_at IS NULL AND m.hidden_at IS NULL)::timestamptz AS last_message_at
FROM project_channels c
LEFT JOIN contribution_needs n ON n.id = c.need_id
WHERE c.id = sqlc.arg('channel_id')::uuid;

-- name: InsertChannel :one
-- No row returned means the project already has 20 open channels of its own.
INSERT INTO project_channels (project_id, kind, name, audience, created_by)
SELECT sqlc.arg('project_id')::uuid, 'custom', sqlc.arg('name')::text, sqlc.arg('audience')::text, sqlc.arg('created_by')::uuid
WHERE (SELECT count(*) FROM project_channels c
       WHERE c.project_id = sqlc.arg('project_id')::uuid AND c.kind = 'custom' AND c.archived_at IS NULL) < 20
RETURNING id;

-- name: UpdateChannel :exec
-- Only a channel of the owner's own (custom) has a stored name and can be archived.
UPDATE project_channels SET
  audience = COALESCE(sqlc.narg('audience')::text, audience),
  name = CASE WHEN kind = 'custom' THEN COALESCE(sqlc.narg('name')::text, name) ELSE name END,
  archived_at = CASE WHEN kind <> 'custom' OR sqlc.narg('archived')::boolean IS NULL THEN archived_at
                     WHEN sqlc.narg('archived')::boolean THEN COALESCE(archived_at, now()) END
WHERE id = sqlc.arg('channel_id')::uuid;

-- name: ListMessages :many
-- Newest first (channel_messages_page_idx). author_role names the team only to the team itself, or when
-- the member chose to be listed. A message hidden by a moderator is returned to its author only, and says so.
-- author_hidden: written by the project owner, whose profile the caller may not open (GetProject, owner_hidden).
SELECT m.id, m.channel_id, m.author_id, pr.username, pr.display_name, m.body_md::text AS body_md, m.created_at,
       (m.hidden_at IS NOT NULL)::boolean AS hidden,
       (CASE WHEN m.author_id = p.owner_id THEN 'owner'
             WHEN pm.user_id IS NOT NULL AND (pm.listed OR sqlc.arg('in_team')::boolean) THEN 'member'
             ELSE '' END)::text AS author_role,
       (m.author_id = p.owner_id AND (ou.status NOT IN ('closing','deleted') AND NOT (ou.status = 'active' AND (pr.profile_visibility = 'public'
          OR (pr.profile_visibility = 'members' AND sqlc.narg('viewer_id')::uuid IS NOT NULL)
          OR m.author_id IS NOT DISTINCT FROM sqlc.narg('viewer_id')::uuid))))::boolean AS author_hidden
FROM channel_messages m
JOIN project_channels c ON c.id = m.channel_id
JOIN projects p ON p.id = c.project_id
JOIN bylines pr ON pr.user_id = m.author_id
JOIN users ou ON ou.id = m.author_id
LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = m.author_id
WHERE m.channel_id = sqlc.arg('channel_id')::uuid AND m.removed_at IS NULL
  AND (m.hidden_at IS NULL OR m.author_id = sqlc.narg('viewer_id')::uuid)
  AND (sqlc.narg('only_id')::uuid IS NULL OR m.id = sqlc.narg('only_id')::uuid)
  AND (sqlc.narg('after_created')::timestamptz IS NULL
       OR (m.created_at, m.id) < (sqlc.narg('after_created')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY m.created_at DESC, m.id DESC
LIMIT sqlc.arg('row_limit');

-- name: InsertMessage :one
INSERT INTO channel_messages (channel_id, author_id, body_md)
VALUES (sqlc.arg('channel_id')::uuid, sqlc.arg('author_id')::uuid, sqlc.arg('body_md')::text)
RETURNING id;

-- name: LockMessage :one
SELECT m.channel_id, m.author_id, (m.hidden_at IS NOT NULL)::boolean AS hidden FROM channel_messages m
WHERE m.id = sqlc.arg('message_id')::uuid AND m.removed_at IS NULL
FOR UPDATE;

-- name: GetMessageRef :one
-- Where a message is and who wrote it, to decide whether the caller may report it. A hidden one answers no row.
SELECT m.channel_id, m.author_id FROM channel_messages m
WHERE m.id = sqlc.arg('message_id')::uuid AND m.removed_at IS NULL AND m.hidden_at IS NULL;

-- name: ReportMessage :one
-- Keeps a copy of the text (ADR-0021). found is false when the message went away meanwhile; found without created means
-- that this person had already reported it.
WITH live AS (
  SELECT m.id, m.author_id, m.body_md FROM channel_messages m
  WHERE m.id = sqlc.arg('message_id')::uuid AND m.removed_at IS NULL AND m.hidden_at IS NULL
), ins AS (
  INSERT INTO content_reports (target_type, target_id, author_id, reporter_id, reason, comment, quote)
  SELECT 'message', l.id, l.author_id, sqlc.arg('reporter_id')::uuid, sqlc.arg('reason')::text, NULLIF(sqlc.arg('comment')::text, ''), l.body_md
  FROM live l
  ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING
  RETURNING id
)
SELECT EXISTS (SELECT 1 FROM live)::boolean AS found, EXISTS (SELECT 1 FROM ins)::boolean AS created;

-- name: RemoveMessage :exec
-- An author who removes their message erases its text. A text the owner removes is kept, unseen, for a
-- later moderation decision.
UPDATE channel_messages SET removed_at = now(), removed_by = sqlc.arg('actor_id')::uuid,
  body_md = CASE WHEN author_id = sqlc.arg('actor_id')::uuid THEN NULL ELSE body_md END
WHERE id = sqlc.arg('message_id')::uuid;

-- name: ListMembers :many
-- The one rule of who is seen in a team (ADR-0017), for the members operation and for the faces on a project card. The
-- owner first. A member who chose not to be listed is returned to the team only, one who is leaving to nobody. With
-- open_profiles_only, a member is also left out when the caller may not open their profile. At most per_project rows
-- for each project; visible_members counts every member the caller may see, never the others. owner_hidden: the row is
-- the owner, whose profile the caller may not open (GetProject).
SELECT x.project_id::uuid AS project_id, x.user_id::uuid AS user_id, pr.username, pr.display_name, x.role::text AS role,
       x.listed::boolean AS listed, x.joined_at::timestamptz AS joined_at, x.need_title::text AS need_title,
       x.visible_members::int AS visible_members,
       (x.role = 'owner' AND (ou.status NOT IN ('closing','deleted') AND NOT (ou.status = 'active' AND (pr.profile_visibility = 'public'
          OR (pr.profile_visibility = 'members' AND sqlc.narg('viewer_id')::uuid IS NOT NULL)
          OR x.user_id IS NOT DISTINCT FROM sqlc.narg('viewer_id')::uuid))))::boolean AS owner_hidden
FROM (
  SELECT y.*, row_number() OVER (PARTITION BY y.project_id ORDER BY (y.role = 'owner') DESC, y.joined_at, y.user_id) AS n,
         count(*) FILTER (WHERE y.role = 'member') OVER (PARTITION BY y.project_id) AS visible_members
  FROM (
    SELECT p.id AS project_id, p.owner_id AS user_id, 'owner' AS role, true AS listed, p.created_at AS joined_at, '' AS need_title
    FROM projects p WHERE p.id = ANY (sqlc.arg('project_ids')::uuid[])
    UNION ALL
    SELECT m.project_id, m.user_id, 'member', m.listed, m.joined_at, COALESCE(n.title, '')
    FROM project_members m JOIN users mu ON mu.id = m.user_id AND mu.status NOT IN ('closing','deleted')
         JOIN profiles mp ON mp.user_id = m.user_id
         LEFT JOIN contribution_needs n ON n.id = m.need_id
    WHERE m.project_id = ANY (sqlc.arg('project_ids')::uuid[]) AND (m.listed OR sqlc.arg('in_team')::boolean)
      AND (NOT sqlc.arg('open_profiles_only')::boolean OR mp.profile_visibility = 'public'
           OR (mp.profile_visibility = 'members' AND sqlc.narg('viewer_id')::uuid IS NOT NULL)
           OR m.user_id = sqlc.narg('viewer_id')::uuid)
  ) y
) x
JOIN bylines pr ON pr.user_id = x.user_id
JOIN users ou ON ou.id = x.user_id
WHERE x.n <= sqlc.arg('per_project')::int
ORDER BY x.project_id, x.n
LIMIT 204; -- one project of 200 people, or a page of 51 cards of 4

-- name: JoinProject :exec
-- Called in the transaction that accepts an application. Someone accepted again keeps their choice.
INSERT INTO project_members (project_id, user_id, need_id)
SELECT n.project_id, a.user_id, n.id
FROM applications a JOIN contribution_needs n ON n.id = a.contribution_need_id
WHERE a.id = sqlc.arg('application_id')::uuid
ON CONFLICT (project_id, user_id) DO NOTHING;

-- name: SetMemberListed :execrows
UPDATE project_members SET listed = sqlc.arg('listed')::boolean
WHERE project_id = sqlc.arg('project_id')::uuid AND user_id = sqlc.arg('user_id')::uuid;

-- name: RemoveMember :execrows
DELETE FROM project_members m
WHERE m.project_id = sqlc.arg('project_id')::uuid
  AND m.user_id = (SELECT pr.user_id FROM profiles pr WHERE pr.username = sqlc.arg('username')::text);

-- name: MemberUsername :one
SELECT username FROM profiles WHERE user_id = sqlc.arg('user_id')::uuid;
