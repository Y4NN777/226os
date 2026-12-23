-- Following a project or a person (issue #410). A follow is private to the follower: no query here answers who follows.
-- A project is followed when its page opens for the caller (GetProject), a person when their profile does (getProfile).

-- name: FollowProject :one
-- No row when the caller cannot open the project; own is true, and nothing is stored, when it is theirs.
WITH live AS (
  SELECT p.id, p.owner_id FROM projects p
  WHERE p.id = sqlc.arg('project_id')::uuid AND p.status = 'published'
    AND (p.visibility = 'public' OR p.owner_id = sqlc.arg('follower_id')::uuid)
), ins AS (
  INSERT INTO follows (follower_id, project_id)
  SELECT sqlc.arg('follower_id')::uuid, l.id FROM live l WHERE l.owner_id <> sqlc.arg('follower_id')::uuid
  ON CONFLICT DO NOTHING
)
SELECT (l.owner_id = sqlc.arg('follower_id')::uuid)::boolean AS own FROM live l;

-- name: FollowPerson :one
-- Same as FollowProject, under the rule of a profile for a member. Demo accounts exist in local-dev only.
WITH live AS (
  SELECT p.user_id FROM profiles p JOIN users u ON u.id = p.user_id
  WHERE p.username = sqlc.arg('username')::text AND u.status = 'active'
    AND (sqlc.arg('include_demo')::boolean OR u.provenance <> 'demo')
    AND (p.profile_visibility IN ('public','members') OR p.user_id = sqlc.arg('follower_id')::uuid)
), ins AS (
  INSERT INTO follows (follower_id, person_id)
  SELECT sqlc.arg('follower_id')::uuid, l.user_id FROM live l WHERE l.user_id <> sqlc.arg('follower_id')::uuid
  ON CONFLICT DO NOTHING
)
SELECT (l.user_id = sqlc.arg('follower_id')::uuid)::boolean AS own FROM live l;

-- name: UnfollowProject :exec
DELETE FROM follows WHERE follower_id = sqlc.arg('follower_id')::uuid AND project_id = sqlc.arg('project_id')::uuid;

-- name: UnfollowPerson :exec
DELETE FROM follows f USING profiles p
WHERE f.follower_id = sqlc.arg('follower_id')::uuid AND f.person_id = p.user_id AND p.username = sqlc.arg('username')::text;

-- name: ProjectFollowState :one
-- followers counts the accounts in use only. No row when the caller cannot open the project.
SELECT EXISTS (SELECT 1 FROM follows f WHERE f.project_id = p.id AND f.follower_id = sqlc.arg('follower_id')::uuid)::boolean AS following,
       (SELECT count(*) FROM follows f JOIN users u ON u.id = f.follower_id AND u.status = 'active' WHERE f.project_id = p.id)::int AS followers
FROM projects p
WHERE p.id = sqlc.arg('project_id')::uuid AND p.status = 'published'
  AND (p.visibility = 'public' OR p.owner_id = sqlc.arg('follower_id')::uuid);

-- name: PersonFollowState :one
SELECT EXISTS (SELECT 1 FROM follows f WHERE f.person_id = p.user_id AND f.follower_id = sqlc.arg('follower_id')::uuid)::boolean AS following
FROM profiles p JOIN users u ON u.id = p.user_id
WHERE p.username = sqlc.arg('username')::text AND u.status = 'active'
  AND (sqlc.arg('include_demo')::boolean OR u.provenance <> 'demo')
  AND (p.profile_visibility IN ('public','members') OR p.user_id = sqlc.arg('follower_id')::uuid);

-- name: ListFollows :many
-- What a member follows, latest first. A project or a person they can no longer open is left out; the row stays, so it
-- comes back with the page. kind is NULL for both.
SELECT f.id, f.created_at, (f.project_id IS NOT NULL)::boolean AS is_project,
       COALESCE(p.id, f.id)::uuid AS project_id, COALESCE(p.name, '')::text AS name, COALESCE(p.summary, '')::text AS summary,
       COALESCE(w.user_id, f.id)::uuid AS person_id, COALESCE(w.username, '')::text AS username, COALESCE(w.display_name, '')::text AS display_name
FROM follows f
LEFT JOIN projects p ON p.id = f.project_id AND p.status = 'published' AND p.visibility = 'public'
LEFT JOIN (
  SELECT pr.user_id, pr.username, pr.display_name FROM profiles pr JOIN users u ON u.id = pr.user_id
  WHERE u.status = 'active' AND pr.profile_visibility IN ('public','members')
    AND (sqlc.arg('include_demo')::boolean OR u.provenance <> 'demo')
) w ON w.user_id = f.person_id
WHERE f.follower_id = sqlc.arg('follower_id')::uuid
  AND (p.id IS NOT NULL OR w.user_id IS NOT NULL)
  AND (sqlc.narg('kind')::text IS NULL OR (f.project_id IS NOT NULL) = (sqlc.narg('kind')::text = 'project'))
  AND (sqlc.narg('after_created')::timestamptz IS NULL
       OR (f.created_at, f.id) < (sqlc.narg('after_created')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY f.created_at DESC, f.id DESC
LIMIT sqlc.arg('row_limit');
