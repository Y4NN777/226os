-- How a member works (ADR-0023). A setup is part of the profile of its author: it is read under the rule of getProfile
-- (active account; profile public, for members to a member, or one's own), unless its author opened it to everybody.
-- Whoever may not open the profile then gets the username alone: with author_hidden, author_id stays in the server.

-- name: ListSetups :many
SELECT s.id, s.title, s.summary, s.professions, s.tools, s.steps, COALESCE(s.lesson, '')::text AS lesson, s.source,
       COALESCE(s.github_url, '')::text AS github_url, s.file_count, s.created_at,
       s.author_id, b.username,
       (CASE WHEN r.profile THEN b.display_name ELSE b.username END)::text AS display_name, (NOT r.profile)::boolean AS author_hidden,
       (CASE WHEN s.author_id = sqlc.narg('viewer_id')::uuid THEN s.visibility ELSE '' END)::text AS own_visibility, -- its author only
       COALESCE(CASE WHEN b.profile_visibility = 'public' AND b.country_visibility = 'public' THEN b.country_code END, '')::text AS country,
       n.agents, n.skills, n.rules, n.hooks, n.mcp, n.commands, s.cover_variant, s.cover_family
FROM setups s
JOIN users u ON u.id = s.author_id AND u.status = 'active'
JOIN bylines b ON b.user_id = s.author_id
CROSS JOIN LATERAL (
  SELECT COALESCE(b.profile_visibility = 'public'
                  OR (sqlc.narg('viewer_id')::uuid IS NOT NULL AND b.profile_visibility = 'members')
                  OR s.author_id = sqlc.narg('viewer_id')::uuid, false) AS profile
) r
CROSS JOIN LATERAL (
  SELECT (count(*) FILTER (WHERE f.kind = 'agents'))::int AS agents, (count(*) FILTER (WHERE f.kind = 'skills'))::int AS skills,
         (count(*) FILTER (WHERE f.kind = 'rules'))::int AS rules, (count(*) FILTER (WHERE f.kind = 'hooks'))::int AS hooks,
         (count(*) FILTER (WHERE f.kind = 'mcp'))::int AS mcp, (count(*) FILTER (WHERE f.kind = 'commands'))::int AS commands
  FROM setup_files f WHERE f.setup_id = s.id
) n
WHERE s.status = 'published'
  AND (r.profile OR s.visibility = 'everyone')
  AND (sqlc.narg('author')::text IS NULL OR b.username = sqlc.narg('author')::text)
  AND (sqlc.narg('repository')::text IS NULL OR s.repository = sqlc.narg('repository')::text)
  AND (sqlc.narg('only_id')::uuid IS NULL OR s.id = sqlc.narg('only_id')::uuid)
  AND (sqlc.narg('after_created')::timestamptz IS NULL
       OR (s.created_at, s.id) < (sqlc.narg('after_created')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY s.created_at DESC, s.id DESC
LIMIT sqlc.arg('row_limit');

-- name: ListSetupFiles :many
-- Only for a setup that ListSetups has just given to the same caller.
SELECT path, kind, content FROM setup_files WHERE setup_id = $1 ORDER BY position LIMIT 300;

-- name: InsertSetup :one
-- The setup and its files in one statement. No row when the member already has max_setups, hidden ones included.
WITH f AS (
  SELECT p.position, p.path, k.kind, c.content
  FROM unnest(sqlc.arg('paths')::text[]) WITH ORDINALITY AS p(path, position)
  JOIN unnest(sqlc.arg('kinds')::text[]) WITH ORDINALITY AS k(kind, position) USING (position)
  JOIN unnest(sqlc.arg('contents')::text[]) WITH ORDINALITY AS c(content, position) USING (position)
), ins AS (
  INSERT INTO setups (author_id, title, summary, professions, tools, steps, lesson, source, github_url, file_count, file_bytes,
                      cover_variant, cover_family, visibility)
  SELECT sqlc.arg('author_id')::uuid, sqlc.arg('title')::text, sqlc.arg('summary')::text, sqlc.arg('professions')::text[],
         sqlc.arg('tools')::text[], sqlc.arg('steps')::text[], NULLIF(sqlc.arg('lesson')::text, ''), sqlc.arg('source')::text,
         NULLIF(sqlc.arg('github_url')::text, ''), (SELECT count(*) FROM f), (SELECT COALESCE(sum(octet_length(f.content)), 0) FROM f),
         sqlc.narg('cover_variant')::smallint, sqlc.narg('cover_family')::text, sqlc.arg('visibility')::text
  WHERE (SELECT count(*) FROM setups m WHERE m.author_id = sqlc.arg('author_id')::uuid) < sqlc.arg('max_setups')::int
  RETURNING id
), stored AS (
  INSERT INTO setup_files (setup_id, position, path, kind, content)
  SELECT ins.id, f.position, f.path, f.kind, f.content FROM ins CROSS JOIN f
)
SELECT id FROM ins;

-- name: LockSetup :one
-- A published setup of its author, locked for the transaction that changes it. No row for anybody else, nor for a hidden
-- one.
SELECT title, summary, professions, tools, steps, COALESCE(lesson, '')::text AS lesson, source, COALESCE(github_url, '')::text AS github_url,
       file_count, cover_variant, cover_family, visibility
FROM setups WHERE id = sqlc.arg('id')::uuid AND author_id = sqlc.arg('author_id')::uuid AND status = 'published'
FOR UPDATE;

-- name: UpdateSetup :exec
-- The whole row as it is after the change; LockSetup has checked who asks.
UPDATE setups SET title = sqlc.arg('title')::text, summary = sqlc.arg('summary')::text, professions = sqlc.arg('professions')::text[],
  tools = sqlc.arg('tools')::text[], steps = sqlc.arg('steps')::text[], lesson = NULLIF(sqlc.arg('lesson')::text, ''),
  source = sqlc.arg('source')::text, github_url = NULLIF(sqlc.arg('github_url')::text, ''),
  file_count = CASE WHEN sqlc.arg('keep_files')::boolean THEN file_count ELSE cardinality(sqlc.arg('contents')::text[]) END,
  file_bytes = CASE WHEN sqlc.arg('keep_files')::boolean THEN file_bytes
    ELSE (SELECT COALESCE(sum(octet_length(c)), 0) FROM unnest(sqlc.arg('contents')::text[]) AS c) END,
  cover_variant = sqlc.narg('cover_variant')::smallint, cover_family = sqlc.narg('cover_family')::text,
  visibility = sqlc.arg('visibility')::text
WHERE id = sqlc.arg('id')::uuid;

-- name: DeleteSetupFiles :exec
-- Before InsertSetupFiles, in its own statement: the two share their keys.
DELETE FROM setup_files WHERE setup_id = sqlc.arg('setup_id')::uuid;

-- name: InsertSetupFiles :exec
INSERT INTO setup_files (setup_id, position, path, kind, content)
SELECT sqlc.arg('setup_id')::uuid, p.position, p.path, k.kind, c.content
FROM unnest(sqlc.arg('paths')::text[]) WITH ORDINALITY AS p(path, position)
JOIN unnest(sqlc.arg('kinds')::text[]) WITH ORDINALITY AS k(kind, position) USING (position)
JOIN unnest(sqlc.arg('contents')::text[]) WITH ORDINALITY AS c(content, position) USING (position);

-- name: DeleteSetup :execrows
-- A member takes back what they published: the row goes, its files with it. A hidden one stays with moderation.
DELETE FROM setups WHERE id = sqlc.arg('id') AND author_id = sqlc.arg('author_id') AND status = 'published';

-- name: ReportSetup :one
-- Same as ReportReading, on a setup the reporter can read. The copy holds the member's words, then the files, up to the
-- limit of content_reports.
WITH live AS (
  SELECT s.id, s.author_id,
         left(concat_ws(E'\n', s.title, s.summary, NULLIF(array_to_string(s.steps, E'\n'), ''), s.lesson, s.github_url,
              (SELECT string_agg(f.path || E'\n' || left(f.content, 4000), E'\n' ORDER BY f.position) FROM setup_files f WHERE f.setup_id = s.id)), 4000) AS quote
  FROM setups s
  JOIN users u ON u.id = s.author_id AND u.status = 'active'
  JOIN bylines b ON b.user_id = s.author_id
  WHERE s.id = sqlc.arg('setup_id')::uuid AND s.status = 'published'
    AND (b.profile_visibility IN ('public','members') OR s.visibility = 'everyone' OR s.author_id = sqlc.arg('reporter_id')::uuid)
), ins AS (
  INSERT INTO content_reports (target_type, target_id, author_id, reporter_id, reason, comment, quote)
  SELECT 'setup', l.id, l.author_id, sqlc.arg('reporter_id')::uuid, sqlc.arg('reason')::text, NULLIF(sqlc.arg('comment')::text, ''), l.quote
  FROM live l WHERE l.author_id <> sqlc.arg('reporter_id')::uuid
  ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING
  RETURNING id
)
SELECT EXISTS (SELECT 1 FROM live)::boolean AS found,
       EXISTS (SELECT 1 FROM live WHERE author_id = sqlc.arg('reporter_id')::uuid)::boolean AS own,
       EXISTS (SELECT 1 FROM ins)::boolean AS created;
