-- « À suivre » (ADR-0020): links to posts of a fixed list of feeds. The list lives in the code (industry/domain), so every
-- read is limited to the keys it still holds: a source taken out of the list disappears at once.

-- name: ListIndustryLinks :many
SELECT id, url, title, source, published_at
FROM industry_links
WHERE source = ANY(sqlc.arg('sources')::text[])
  AND published_at >= sqlc.arg('since')
  AND (sqlc.narg('after_published')::timestamptz IS NULL
       OR (published_at, id) < (sqlc.narg('after_published')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY published_at DESC, id DESC
LIMIT sqlc.arg('row_limit');

-- IndustrySourcesWithLinks says which sources have something to show, hence which themes the page offers.
-- name: IndustrySourcesWithLinks :many
SELECT DISTINCT source FROM industry_links
WHERE source = ANY(sqlc.arg('sources')::text[]) AND published_at >= sqlc.arg('since')
LIMIT 100;

-- ClaimIndustrySource marks a source as tried, and answers no row when it was already tried after not_after: the
-- condition is in the statement, so two processes never read the same feed at once.
-- name: ClaimIndustrySource :one
INSERT INTO industry_sources AS s (source, tried_at) VALUES (sqlc.arg('source'), sqlc.arg('tried_at'))
ON CONFLICT (source) DO UPDATE SET tried_at = EXCLUDED.tried_at WHERE s.tried_at <= sqlc.arg('not_after')
RETURNING s.etag, s.last_modified;

-- name: SaveIndustryValidators :exec
UPDATE industry_sources SET etag = $2, last_modified = $3 WHERE source = $1;

-- A post keeps its row when its title or its date is corrected. Another source can never take its address.
-- name: UpsertIndustryLink :exec
INSERT INTO industry_links AS l (url, title, source, published_at) VALUES ($1, $2, $3, $4)
ON CONFLICT (url) DO UPDATE SET title = EXCLUDED.title, published_at = EXCLUDED.published_at WHERE l.source = EXCLUDED.source;

-- DeleteWithdrawnIndustryLinks removes what the feed covers (since its oldest post) and no longer lists.
-- name: DeleteWithdrawnIndustryLinks :exec
DELETE FROM industry_links
WHERE source = sqlc.arg('source') AND published_at >= sqlc.arg('oldest') AND NOT url = ANY(sqlc.arg('kept')::text[]);

-- name: ExpireIndustryLinks :exec
DELETE FROM industry_links WHERE published_at < sqlc.arg('before') OR NOT source = ANY(sqlc.arg('sources')::text[]);
