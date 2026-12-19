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

-- name: ReportReading :one
-- Same as ReportMessage. The copy is what the member typed, one part per line.
WITH live AS (
  SELECT r.id, r.member_id, r.title || E'\n' || r.reason || E'\n' || r.url AS quote FROM shared_readings r
  WHERE r.id = sqlc.arg('reading_id')::uuid AND r.status = 'published'
), ins AS (
  INSERT INTO content_reports (target_type, target_id, author_id, reporter_id, reason, comment, quote)
  SELECT 'reading', l.id, l.member_id, sqlc.arg('reporter_id')::uuid, sqlc.arg('reason')::text, NULLIF(sqlc.arg('comment')::text, ''), l.quote
  FROM live l
  ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING
  RETURNING id
)
SELECT EXISTS (SELECT 1 FROM live)::boolean AS found, EXISTS (SELECT 1 FROM ins)::boolean AS created;
