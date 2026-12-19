-- « Lectures partagées » (ADR-0020 part B): pages that members recommend. The byline comes from the bylines view, so an
-- account that is closing or deleted shows no name; the country follows the same rule as for an article.

-- name: ListSharedReadings :many
SELECT r.id, r.url, r.title, r.reason, r.language, r.theme, r.created_at,
       r.member_id, b.username, b.display_name,
       COALESCE(CASE WHEN b.profile_visibility = 'public' AND b.country_visibility = 'public' THEN b.country_code END, '')::text AS country
FROM shared_readings r
JOIN bylines b ON b.user_id = r.member_id
WHERE r.status = 'published'
  AND (sqlc.narg('theme')::text IS NULL OR r.theme = sqlc.narg('theme'))
  AND (sqlc.narg('only_id')::uuid IS NULL OR r.id = sqlc.narg('only_id'))
  AND (sqlc.narg('after_created')::timestamptz IS NULL
       OR (r.created_at, r.id) < (sqlc.narg('after_created')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY r.created_at DESC, r.id DESC
LIMIT sqlc.arg('row_limit');

-- name: CountRecentReadings :one
-- What a member shared since a date, hidden ones included.
SELECT count(*)::int FROM shared_readings WHERE member_id = sqlc.arg('member_id') AND created_at >= sqlc.arg('since');

-- name: InsertSharedReading :one
-- No row when the address is already there, whoever shared it: the first one stays.
INSERT INTO shared_readings (member_id, url, title, reason, language, theme)
VALUES (sqlc.arg('member_id'), sqlc.arg('url'), sqlc.arg('title'), sqlc.arg('reason'), sqlc.arg('language'), sqlc.arg('theme'))
ON CONFLICT (url) DO NOTHING
RETURNING id;

-- name: SharedReadingMember :one
-- Who shared a published reading. A hidden one answers no row, even to its author: it exists for moderators only.
SELECT member_id FROM shared_readings WHERE id = $1 AND status = 'published';

-- name: DeleteSharedReading :execrows
-- A member takes back what they shared: the row goes, its texts with it. A hidden one stays with moderation.
DELETE FROM shared_readings WHERE id = sqlc.arg('id') AND member_id = sqlc.arg('member_id') AND status = 'published';
