-- Moderator writes. Callers execute the state change and audit insert through the same transaction.

-- name: ModerationItemIsOwn :one
-- A moderator never decides on what they wrote themselves (ADR-0021), whether or not somebody reported it.
SELECT (EXISTS (SELECT 1 FROM questions x WHERE x.id = sqlc.arg('id')::uuid AND x.author_id = sqlc.arg('actor_id')::uuid)
  OR EXISTS (SELECT 1 FROM answers x WHERE x.id = sqlc.arg('id')::uuid AND x.author_id = sqlc.arg('actor_id')::uuid)
  OR EXISTS (SELECT 1 FROM learn_articles x WHERE x.id = sqlc.arg('id')::uuid AND x.author_id = sqlc.arg('actor_id')::uuid)
  OR EXISTS (SELECT 1 FROM projects x WHERE x.id = sqlc.arg('id')::uuid AND x.owner_id = sqlc.arg('actor_id')::uuid)
  OR EXISTS (SELECT 1 FROM shared_readings x WHERE x.id = sqlc.arg('id')::uuid AND x.member_id = sqlc.arg('actor_id')::uuid)
  OR EXISTS (SELECT 1 FROM setups x WHERE x.id = sqlc.arg('id')::uuid AND x.author_id = sqlc.arg('actor_id')::uuid)
  OR EXISTS (SELECT 1 FROM channel_messages x WHERE x.id = sqlc.arg('id')::uuid AND x.author_id = sqlc.arg('actor_id')::uuid))::boolean AS own;

-- name: LockModerationQuestion :one
SELECT status FROM questions WHERE id = $1 FOR UPDATE;
-- name: HideModerationQuestion :exec
UPDATE questions SET status = 'removed', removed_at = now(), updated_at = now() WHERE id = $1;
-- name: RestoreModerationQuestion :exec
UPDATE questions SET status = 'published', removed_at = NULL, updated_at = now() WHERE id = $1;

-- name: LockModerationAnswer :one
SELECT status FROM answers WHERE id = $1 FOR UPDATE;
-- name: LockModerationAnswerQuestion :one
-- Match the accept path's question-before-answer lock order to prevent a deadlock.
SELECT q.id
FROM questions AS q
JOIN answers AS a ON a.question_id = q.id
WHERE a.id = $1
FOR UPDATE OF q;
-- name: HideModerationAnswer :exec
WITH hidden AS (
  UPDATE answers SET status = 'removed', removed_at = now(), updated_at = now()
  WHERE answers.id = $1
  RETURNING question_id
)
UPDATE questions AS q
SET answer_count = GREATEST(q.answer_count - 1, 0),
    accepted_answer_id = CASE WHEN q.accepted_answer_id = $1 THEN NULL ELSE q.accepted_answer_id END,
    updated_at = now()
FROM hidden
WHERE q.id = hidden.question_id;
-- name: RestoreModerationAnswer :exec
WITH restored AS (
  UPDATE answers SET status = 'published', removed_at = NULL, updated_at = now()
  WHERE answers.id = $1
  RETURNING question_id
)
UPDATE questions AS q
SET answer_count = q.answer_count + 1, updated_at = now()
FROM restored
WHERE q.id = restored.question_id;

-- name: LockModerationResource :one
SELECT status FROM resources WHERE id = $1 FOR UPDATE;
-- name: HideModerationResource :exec
UPDATE resources SET status = 'removed', removed_at = now(), updated_at = now() WHERE id = $1;
-- name: RestoreModerationResource :exec
UPDATE resources SET status = 'published', removed_at = NULL, updated_at = now() WHERE id = $1;

-- name: LockModerationProject :one
-- Emptied with the account of its owner: nobody restores it.
SELECT (CASE WHEN p.status = 'removed' AND u.status = 'deleted' THEN 'withdrawn' ELSE p.status END)::text AS status
FROM projects p JOIN users u ON u.id = p.owner_id WHERE p.id = $1 FOR UPDATE OF p;
-- name: HideModerationProject :exec
UPDATE projects SET status = 'removed', removed_at = now(), updated_at = now() WHERE id = $1;
-- name: RestoreModerationProject :exec
UPDATE projects SET status = 'published', removed_at = NULL, updated_at = now() WHERE id = $1;

-- name: LockModerationArticle :one
-- Removed without a publication date: taken back by its author, or emptied with the account. Nobody restores it.
SELECT (CASE WHEN status = 'removed' AND published_at IS NULL THEN 'withdrawn' ELSE status END)::text AS status
FROM learn_articles WHERE id = $1 FOR UPDATE;
-- name: HideModerationArticle :exec
UPDATE learn_articles SET status = 'removed', removed_at = now(), updated_at = now() WHERE id = $1;
-- name: RestoreModerationArticle :exec
UPDATE learn_articles SET status = 'published', removed_at = NULL, updated_at = now() WHERE id = $1;

-- name: LockModerationRelation :one
SELECT status FROM content_relations WHERE id = $1 FOR UPDATE;
-- name: HideModerationRelation :exec
UPDATE content_relations SET status = 'hidden' WHERE id = $1;
-- name: RestoreModerationRelation :exec
UPDATE content_relations SET status = 'active' WHERE id = $1;

-- name: LockModerationReading :one
SELECT status FROM shared_readings WHERE id = $1 FOR UPDATE;
-- name: HideModerationReading :exec
UPDATE shared_readings SET status = 'removed', removed_at = now() WHERE id = $1;
-- name: RestoreModerationReading :exec
UPDATE shared_readings SET status = 'published', removed_at = NULL WHERE id = $1;

-- name: LockModerationSetup :one
SELECT status FROM setups WHERE id = $1 FOR UPDATE;
-- name: HideModerationSetup :exec
UPDATE setups SET status = 'removed', removed_at = now() WHERE id = $1;
-- name: RestoreModerationSetup :exec
UPDATE setups SET status = 'published', removed_at = NULL WHERE id = $1;

-- name: LockModerationMessage :one
-- removed by its author or by the project owner is neither published nor hidden: a moderator cannot bring it back.
SELECT (CASE WHEN m.removed_at IS NOT NULL THEN 'gone' WHEN m.hidden_at IS NOT NULL THEN 'removed' ELSE 'published' END)::text AS status
FROM channel_messages m WHERE m.id = $1 FOR UPDATE;
-- name: HideModerationMessage :exec
UPDATE channel_messages SET hidden_at = now() WHERE id = $1;
-- name: RestoreModerationMessage :exec
UPDATE channel_messages SET hidden_at = NULL WHERE id = $1;

-- name: ReportContent :one
-- Same as ReportReading, on a question, an answer, an article or a project the reporter can read. The copy is whole: the
-- longest article fits in content_reports.
WITH live AS (
  SELECT q.id, q.author_id, concat_ws(E'\n', q.title, q.body_md, q.snippet) AS quote
  FROM questions q
  WHERE sqlc.arg('kind')::text = 'question' AND q.id = sqlc.arg('target_id')::uuid AND q.status = 'published'
  UNION ALL
  SELECT a.id, a.author_id, concat_ws(E'\n', a.body_md,
         (SELECT string_agg(concat_ws(' ', c.title, c.url), E'\n' ORDER BY c.created_at, c.id) FROM answer_sources c WHERE c.answer_id = a.id))
  FROM answers a JOIN questions q ON q.id = a.question_id AND q.status = 'published'
  WHERE sqlc.arg('kind')::text = 'answer' AND a.id = sqlc.arg('target_id')::uuid AND a.status = 'published'
  UNION ALL
  SELECT l.id, l.author_id, concat_ws(E'\n', l.title, l.summary, l.body_md)
  FROM learn_articles l
  WHERE sqlc.arg('kind')::text = 'article' AND l.id = sqlc.arg('target_id')::uuid AND l.status = 'published'
  UNION ALL
  SELECT p.id, p.owner_id, concat_ws(E'\n', p.name, p.summary, p.description_md, p.github_url)
  FROM projects p
  WHERE sqlc.arg('kind')::text = 'project' AND p.id = sqlc.arg('target_id')::uuid AND p.status = 'published'
    AND (p.visibility = 'public' OR p.owner_id = sqlc.arg('reporter_id')::uuid)
), ins AS (
  INSERT INTO content_reports (target_type, target_id, author_id, reporter_id, reason, comment, quote)
  SELECT sqlc.arg('kind')::text, l.id, l.author_id, sqlc.arg('reporter_id')::uuid, sqlc.arg('reason')::text,
         NULLIF(sqlc.arg('comment')::text, ''), left(l.quote, 60000)
  FROM live l WHERE l.author_id <> sqlc.arg('reporter_id')::uuid
  ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING
  RETURNING id
)
SELECT EXISTS (SELECT 1 FROM live)::boolean AS found,
       EXISTS (SELECT 1 FROM live WHERE author_id = sqlc.arg('reporter_id')::uuid)::boolean AS own,
       EXISTS (SELECT 1 FROM ins)::boolean AS created;

-- name: ListOpenContentReports :many
-- The queue (ADR-0021): the items with an open report, oldest first, and up to 20 reports of each. The text is the copy,
-- or the item itself once the copy is gone, as long as the moderator could open it like anybody. Nothing here names a
-- person, a channel or the project of a message. A moderator never sees a report about their own item. Withdrawn by its
-- author or emptied with the account, an item is gone.
WITH items AS (
  SELECT c.target_type, c.target_id, min(c.created_at) AS first_at, count(*)::int AS total
  FROM content_reports c
  WHERE c.status = 'open' AND c.author_id <> sqlc.arg('moderator_id')::uuid
  GROUP BY c.target_type, c.target_id
  ORDER BY first_at, c.target_id
  LIMIT sqlc.arg('row_limit')
), numbered AS (
  SELECT c.id, c.target_type, c.target_id, c.reason, c.comment, c.quote, c.created_at, i.first_at, i.total,
         row_number() OVER (PARTITION BY c.target_type, c.target_id ORDER BY c.created_at, c.id) AS n
  FROM items i JOIN content_reports c ON c.target_type = i.target_type AND c.target_id = i.target_id AND c.status = 'open'
)
SELECT x.id, x.target_type, x.target_id, x.reason, COALESCE(x.comment, '')::text AS comment, x.created_at, x.total,
       COALESCE(x.quote, m.body_md, s.title || E'\n' || s.reason || E'\n' || s.url,
                w.title || E'\n' || concat_ws(E'\n', w.summary, NULLIF(array_to_string(w.steps, E'\n'), ''), w.lesson, w.github_url), o.body, '')::text AS body,
       (CASE WHEN m.removed_at IS NULL AND m.hidden_at IS NULL AND m.id IS NOT NULL OR s.status = 'published' OR w.status = 'published'
               OR o.status = 'published' THEN 'visible'
             WHEN m.removed_at IS NULL AND m.hidden_at IS NOT NULL OR s.status = 'removed' OR w.status = 'removed'
               OR o.status = 'removed' THEN 'hidden'
             ELSE 'gone' END)::text AS state
FROM numbered x
LEFT JOIN channel_messages m ON x.target_type = 'message' AND m.id = x.target_id
LEFT JOIN shared_readings s ON x.target_type = 'reading' AND s.id = x.target_id
LEFT JOIN setups w ON x.target_type = 'setup' AND w.id = x.target_id
LEFT JOIN LATERAL (
  SELECT q.status, CASE WHEN q.status = 'published' THEN concat_ws(E'\n', q.title, q.body_md, q.snippet) END AS body
  FROM questions q WHERE x.target_type = 'question' AND q.id = x.target_id
  UNION ALL
  SELECT a.status, CASE WHEN a.status = 'published' AND q.status = 'published' THEN a.body_md END
  FROM answers a JOIN questions q ON q.id = a.question_id WHERE x.target_type = 'answer' AND a.id = x.target_id
  UNION ALL
  SELECT CASE WHEN l.status = 'removed' AND l.published_at IS NULL THEN 'withdrawn' ELSE l.status END,
         CASE WHEN l.status = 'published' THEN concat_ws(E'\n', l.title, l.summary, l.body_md) END
  FROM learn_articles l WHERE x.target_type = 'article' AND l.id = x.target_id
  UNION ALL
  SELECT CASE WHEN p.status = 'removed' AND u.status = 'deleted' THEN 'withdrawn' ELSE p.status END,
         CASE WHEN p.status = 'published' AND p.visibility = 'public' THEN concat_ws(E'\n', p.name, p.summary, p.description_md, p.github_url) END
  FROM projects p JOIN users u ON u.id = p.owner_id WHERE x.target_type = 'project' AND p.id = x.target_id
) o ON true
WHERE x.n <= 20
ORDER BY x.first_at, x.target_id, x.n;

-- name: GetContentReport :one
SELECT target_type, target_id, author_id, status FROM content_reports WHERE id = $1;

-- name: CloseContentReports :execrows
-- One decision closes every open report of the item.
UPDATE content_reports SET status = sqlc.arg('status')::text, handled_by = sqlc.arg('actor_id')::uuid, handled_at = now()
WHERE target_type = sqlc.arg('target_type')::text AND target_id = sqlc.arg('target_id')::uuid AND status = 'open';

-- name: ForgetReportTexts :execrows
-- The copy and the reporter's sentence go 90 days after the report, or 30 days after the decision.
UPDATE content_reports SET quote = NULL, comment = NULL
WHERE (quote IS NOT NULL OR comment IS NOT NULL)
  AND (created_at <= sqlc.arg('now')::timestamptz - interval '90 days' OR handled_at <= sqlc.arg('now')::timestamptz - interval '30 days');

-- name: LockModerationErrorReport :one
SELECT id, resource_id, kind, status, created_at FROM error_reports WHERE id = $1 FOR UPDATE;

-- name: ResolveModerationErrorReport :one
UPDATE error_reports
SET status = sqlc.arg('status'), handled_by = sqlc.arg('actor_id'), handled_at = now()
WHERE id = sqlc.arg('id')
RETURNING id, resource_id, kind, status, created_at;

-- name: InsertModerationAudit :exec
INSERT INTO audit_log (actor_id, actor_role, action, target_type, target_id, reason, request_id)
VALUES (sqlc.arg('actor_id'), 'moderator', sqlc.arg('action'), sqlc.arg('target_type'),
        sqlc.arg('target_id'), NULLIF(sqlc.arg('reason')::text, ''), NULLIF(sqlc.arg('request_id')::text, ''));
