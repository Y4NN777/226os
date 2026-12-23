-- Notifications in the site (issue #410, ADR-0024). They hold no text and no name: visible_notifications reads the title
-- and the number from the content, for what the person can still open.

-- name: Notify :exec
-- The one rule of who is told about what. Runs in the transaction of the event, so its now() is the created_at of what
-- it is about. Never the person who acted, nor who turned the kind off, nor an account not in use. An unread row of the
-- same place moves up instead of a second one. The order is the same for everybody, so that two messages sent at once
-- to one team wait for each other instead of deadlocking.
WITH told AS (
  SELECT q.author_id AS user_id FROM questions q
  WHERE sqlc.arg('kind')::text = 'answer' AND q.id = sqlc.arg('place_id')::uuid
  UNION
  SELECT a.author_id FROM answers a
  WHERE sqlc.arg('kind')::text = 'answer_accepted' AND a.id = sqlc.arg('place_id')::uuid
  UNION
  SELECT p.owner_id FROM contribution_needs c JOIN projects p ON p.id = c.project_id
  WHERE sqlc.arg('kind')::text = 'application_received' AND c.id = sqlc.arg('place_id')::uuid
  UNION
  SELECT a.user_id FROM applications a
  WHERE sqlc.arg('kind')::text = 'application_accepted' AND a.id = sqlc.arg('place_id')::uuid
  UNION
  SELECT p.owner_id FROM project_channels h JOIN projects p ON p.id = h.project_id
  WHERE sqlc.arg('kind')::text = 'project_message' AND h.id = sqlc.arg('place_id')::uuid
  UNION
  SELECT m.user_id FROM project_channels h JOIN projects p ON p.id = h.project_id AND p.visibility = 'public'
       JOIN project_members m ON m.project_id = p.id
  WHERE sqlc.arg('kind')::text = 'project_message' AND h.id = sqlc.arg('place_id')::uuid
  UNION
  SELECT f.follower_id FROM follows f JOIN projects p ON p.id = f.project_id AND p.visibility = 'public'
  WHERE sqlc.arg('kind')::text = 'followed_need' AND f.project_id = sqlc.arg('place_id')::uuid
)
INSERT INTO notifications AS n (user_id, kind, place_id)
SELECT t.user_id, sqlc.arg('kind')::text, sqlc.arg('place_id')::uuid
FROM told t JOIN users u ON u.id = t.user_id AND u.status = 'active'
WHERE t.user_id <> sqlc.arg('actor_id')::uuid
  AND NOT EXISTS (SELECT 1 FROM notification_mutes x WHERE x.user_id = t.user_id AND x.kind = sqlc.arg('kind')::text)
ORDER BY t.user_id
ON CONFLICT (user_id, kind, place_id) WHERE read_at IS NULL
DO UPDATE SET first_at = LEAST(n.first_at, EXCLUDED.first_at), last_at = GREATEST(n.last_at, EXCLUDED.last_at);

-- name: ListNotifications :many
-- Latest first. question_id, project_id and channel_id say where the line leads.
SELECT v.id::uuid AS id, v.kind::text AS kind, v.last_at::timestamptz AS last_at, (v.read_at IS NOT NULL)::boolean AS is_read,
       v.title::text AS title, v.events::int AS events, v.question_id, v.project_id, v.channel_id
FROM visible_notifications v
WHERE v.user_id = sqlc.arg('user_id')::uuid
  AND (sqlc.narg('after_at')::timestamptz IS NULL
       OR (v.last_at, v.id) < (sqlc.narg('after_at')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY v.last_at DESC, v.id DESC
LIMIT sqlc.arg('row_limit');

-- name: CountUnreadNotifications :one
-- Lines, not events. It stops at 100, which the page writes "99+".
SELECT count(*)::int FROM (
  SELECT 1 FROM visible_notifications v WHERE v.user_id = sqlc.arg('user_id')::uuid AND v.read_at IS NULL LIMIT 100
) x;

-- name: ReadNotification :execrows
-- No row when it is not the caller's. Reading it twice changes nothing.
UPDATE notifications SET read_at = COALESCE(read_at, now())
WHERE id = sqlc.arg('id')::uuid AND user_id = sqlc.arg('user_id')::uuid;

-- name: ReadAllNotifications :exec
-- Up to the latest line the caller has seen: what came meanwhile stays unread.
UPDATE notifications SET read_at = now()
WHERE user_id = sqlc.arg('user_id')::uuid AND read_at IS NULL AND last_at <= sqlc.arg('up_to')::timestamptz;

-- name: MutedNotifications :many
SELECT kind FROM notification_mutes WHERE user_id = sqlc.arg('user_id')::uuid ORDER BY kind LIMIT 20;

-- name: SetNotificationMutes :exec
-- Turns kinds off and on in one statement. What was already there stays.
WITH heard AS (
  DELETE FROM notification_mutes m
  WHERE m.user_id = sqlc.arg('user_id')::uuid AND m.kind = ANY (sqlc.arg('turned_on')::text[])
)
INSERT INTO notification_mutes (user_id, kind)
SELECT sqlc.arg('user_id')::uuid, k FROM unnest(sqlc.arg('turned_off')::text[]) AS k
ON CONFLICT DO NOTHING;

-- name: ForgetNotifications :execrows
-- 30 days after reading, 90 days when nobody read it (ADR-0024). An erased account keeps its users row, so no cascade
-- runs: what an image that does not know these tables left behind goes here, settings included.
WITH erased AS (
  SELECT id FROM users WHERE status = 'deleted'
), mutes_gone AS (
  DELETE FROM notification_mutes WHERE user_id IN (SELECT id FROM erased)
)
DELETE FROM notifications
WHERE read_at < sqlc.arg('now')::timestamptz - interval '30 days'
   OR (read_at IS NULL AND last_at < sqlc.arg('now')::timestamptz - interval '90 days')
   OR user_id IN (SELECT id FROM erased);
