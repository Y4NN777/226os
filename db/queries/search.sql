-- Search reads (S2). One bounded, ranked query per group over the stored generated search_document
-- (migrations 00005-00008) and the partial GIN indexes of migration 00010: each query repeats the
-- index predicate (status = 'published', plus visibility = 'public' for projects) so the index is usable.
-- Order is ts_rank DESC then id, a stable UUID tie-breaker. websearch_to_tsquery never raises on
-- user input; the service caps its length first (C4 DECIDED option 1, ADR-0005 point 6).
-- The excerpt is the first 600 characters of the summary or body; the Go side turns it into a plain
-- 300-rune snippet. Answers have no search group, so their GIN index is not queried here.
-- Bounded ranking (#118): the tsquery is built once (input); a query with no positive term (only
-- negations, or nothing left after parsing: querytree is 'T' or empty) would match every row, so it
-- reads none; at most 500 matching rows (candidates) are ranked, so ts_rank never scores every row of
-- a very common term. Above 500 matches the ranked set is the first 500 the index returns.
-- published_at rides along (all four tables have it; learn articles are non-null once published) so the
-- assistant can date a source; it changes neither the predicates, the index use, the order nor the limits.

-- name: SearchQuestions :many
WITH i AS NOT MATERIALIZED (SELECT websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
candidates AS (
  SELECT q.id, q.title, q.body_md AS excerpt_src, q.language, q.published_at, q.search_document
  FROM questions q
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T')
    AND q.status = 'published'
    AND q.search_document @@ i.tsq
    AND (sqlc.narg('country')::text IS NULL OR q.country_code = sqlc.narg('country'))
    AND (sqlc.narg('lang')::text IS NULL OR q.language = sqlc.narg('lang'))
  LIMIT 500
)
SELECT c.id, c.title, left(c.excerpt_src, 600)::text AS excerpt, c.language, c.published_at
FROM candidates c CROSS JOIN i
ORDER BY ts_rank(c.search_document, i.tsq) DESC, c.id
LIMIT sqlc.arg('row_limit');

-- A resource is visible only with a published, not removed provider (same rule as the catalogue).
-- Country is the resource_countries membership; lang is the language of the summary.
-- name: SearchResources :many
WITH i AS NOT MATERIALIZED (SELECT websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
candidates AS (
  SELECT r.id, r.name AS title, r.summary AS excerpt_src, r.summary_language AS language, r.published_at, r.search_document
  FROM resources r
  JOIN providers p ON p.id = r.provider_id AND p.status = 'published' AND p.removed_at IS NULL
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T')
    AND r.status = 'published'
    AND r.search_document @@ i.tsq
    AND (sqlc.narg('country')::text IS NULL OR EXISTS (
          SELECT 1 FROM resource_countries c
          WHERE c.resource_id = r.id AND c.country_code = sqlc.narg('country')))
    AND (sqlc.narg('lang')::text IS NULL OR r.summary_language = sqlc.narg('lang'))
  LIMIT 500
)
SELECT c.id, c.title, left(c.excerpt_src, 600)::text AS excerpt, c.language, c.published_at
FROM candidates c CROSS JOIN i
ORDER BY ts_rank(c.search_document, i.tsq) DESC, c.id
LIMIT sqlc.arg('row_limit');

-- Private projects never appear, even for their owner.
-- name: SearchProjects :many
WITH i AS NOT MATERIALIZED (SELECT websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
candidates AS (
  SELECT p.id, p.name AS title, p.summary AS excerpt_src, p.language, p.published_at, p.search_document
  FROM projects p
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T')
    AND p.status = 'published' AND p.visibility = 'public'
    AND p.search_document @@ i.tsq
    AND (sqlc.narg('country')::text IS NULL OR p.country_code = sqlc.narg('country'))
    AND (sqlc.narg('lang')::text IS NULL OR p.language = sqlc.narg('lang'))
  LIMIT 500
)
SELECT c.id, c.title, left(c.excerpt_src, 600)::text AS excerpt, c.language, c.published_at
FROM candidates c CROSS JOIN i
ORDER BY ts_rank(c.search_document, i.tsq) DESC, c.id
LIMIT sqlc.arg('row_limit');

-- Learn articles have no country column, so the country filter does not apply to this group.
-- Only published articles appear (draft, archived and removed never do).
-- name: SearchLearn :many
WITH i AS NOT MATERIALIZED (SELECT websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
candidates AS (
  SELECT a.id, a.title, COALESCE(NULLIF(a.summary, ''), a.body_md) AS excerpt_src, a.language, a.published_at, a.search_document
  FROM learn_articles a
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T')
    AND a.status = 'published'
    AND a.search_document @@ i.tsq
    AND (sqlc.narg('lang')::text IS NULL OR a.language = sqlc.narg('lang'))
  LIMIT 500
)
SELECT c.id, c.title, left(c.excerpt_src, 600)::text AS excerpt, c.language, c.published_at
FROM candidates c CROSS JOIN i
ORDER BY ts_rank(c.search_document, i.tsq) DESC, c.id
LIMIT sqlc.arg('row_limit');

-- Typo tolerance (SPEC 6, issue #248 item 2). The service runs these only when the full-text query of the
-- group found nothing, for GET /search (never for the assistant's retrieval) and for a query of at least 3
-- characters. A row matches when its title or name holds a word close to the query: pg_trgm word similarity
-- above pg_trgm.word_similarity_threshold (default 0.6), written `f_unaccent(title) %> q` (the commutator of
-- `q <% title`) so the partial trigram GIN index of migration 00010 on f_unaccent(title|name) serves it.
-- Same predicates and filters as the full-text query of the group; at most 500 candidates are ranked by
-- word_similarity DESC, then id. Like full text, a query with no positive term (only negations) reads none.
-- A query that negates anything reads none either (#292): pg_trgm ignores "-", so a fallback would return the
-- titles the caller excluded. PostgreSQL's own parse decides what a negation is: a NOT ('!') in the tsquery text
-- (a lexeme can hold '!' too: the URL rule keeps it, e.g. 'site.com/#!/paiement'; such a query then reads no
-- fallback, which is safe: it loses typo tolerance, never returns an excluded title).

-- name: SimilarQuestions :many
WITH i AS NOT MATERIALIZED (SELECT f_unaccent(sqlc.arg('q')::text) AS q,
  websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
candidates AS (
  SELECT q.id, q.title, q.body_md AS excerpt_src, q.language, q.published_at, f_unaccent(q.title) AS key
  FROM questions q
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T') AND strpos(i.tsq::text, '!') = 0
    AND q.status = 'published'
    AND f_unaccent(q.title) %> i.q
    AND (sqlc.narg('country')::text IS NULL OR q.country_code = sqlc.narg('country'))
    AND (sqlc.narg('lang')::text IS NULL OR q.language = sqlc.narg('lang'))
  LIMIT 500
)
SELECT c.id, c.title, left(c.excerpt_src, 600)::text AS excerpt, c.language, c.published_at
FROM candidates c CROSS JOIN i
ORDER BY word_similarity(i.q, c.key) DESC, c.id
LIMIT sqlc.arg('row_limit');

-- name: SimilarResources :many
WITH i AS NOT MATERIALIZED (SELECT f_unaccent(sqlc.arg('q')::text) AS q,
  websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
candidates AS (
  SELECT r.id, r.name AS title, r.summary AS excerpt_src, r.summary_language AS language, r.published_at, f_unaccent(r.name) AS key
  FROM resources r
  JOIN providers p ON p.id = r.provider_id AND p.status = 'published' AND p.removed_at IS NULL
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T') AND strpos(i.tsq::text, '!') = 0
    AND r.status = 'published'
    AND f_unaccent(r.name) %> i.q
    AND (sqlc.narg('country')::text IS NULL OR EXISTS (
          SELECT 1 FROM resource_countries c
          WHERE c.resource_id = r.id AND c.country_code = sqlc.narg('country')))
    AND (sqlc.narg('lang')::text IS NULL OR r.summary_language = sqlc.narg('lang'))
  LIMIT 500
)
SELECT c.id, c.title, left(c.excerpt_src, 600)::text AS excerpt, c.language, c.published_at
FROM candidates c CROSS JOIN i
ORDER BY word_similarity(i.q, c.key) DESC, c.id
LIMIT sqlc.arg('row_limit');

-- name: SimilarProjects :many
WITH i AS NOT MATERIALIZED (SELECT f_unaccent(sqlc.arg('q')::text) AS q,
  websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
candidates AS (
  SELECT p.id, p.name AS title, p.summary AS excerpt_src, p.language, p.published_at, f_unaccent(p.name) AS key
  FROM projects p
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T') AND strpos(i.tsq::text, '!') = 0
    AND p.status = 'published' AND p.visibility = 'public'
    AND f_unaccent(p.name) %> i.q
    AND (sqlc.narg('country')::text IS NULL OR p.country_code = sqlc.narg('country'))
    AND (sqlc.narg('lang')::text IS NULL OR p.language = sqlc.narg('lang'))
  LIMIT 500
)
SELECT c.id, c.title, left(c.excerpt_src, 600)::text AS excerpt, c.language, c.published_at
FROM candidates c CROSS JOIN i
ORDER BY word_similarity(i.q, c.key) DESC, c.id
LIMIT sqlc.arg('row_limit');

-- name: SimilarLearn :many
WITH i AS NOT MATERIALIZED (SELECT f_unaccent(sqlc.arg('q')::text) AS q,
  websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
candidates AS (
  SELECT a.id, a.title, COALESCE(NULLIF(a.summary, ''), a.body_md) AS excerpt_src, a.language, a.published_at, f_unaccent(a.title) AS key
  FROM learn_articles a
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T') AND strpos(i.tsq::text, '!') = 0
    AND a.status = 'published'
    AND f_unaccent(a.title) %> i.q
    AND (sqlc.narg('lang')::text IS NULL OR a.language = sqlc.narg('lang'))
  LIMIT 500
)
SELECT c.id, c.title, left(c.excerpt_src, 600)::text AS excerpt, c.language, c.published_at
FROM candidates c CROSS JOIN i
ORDER BY word_similarity(i.q, c.key) DESC, c.id
LIMIT sqlc.arg('row_limit');

-- Tag matches. Full text reads titles, summaries and bodies, never the tags, so a question tagged « webhooks »
-- whose text does not say the word was missed. The service appends these rows after the full-text hits of the
-- group, for GET /search only (never for the assistant's retrieval). The whole query must name the tag: word
-- similarity above the pg_trgm default (0.6) lets « webhook » find « webhooks » through tags_slug_trgm_idx, and
-- at most 20 tags are read. Same visibility, filters and negation guard as above; newest first.

-- name: TaggedQuestions :many
WITH i AS NOT MATERIALIZED (SELECT f_unaccent(sqlc.arg('q')::text) AS q,
  websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
near AS (
  SELECT t.id
  FROM tags t
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T') AND strpos(i.tsq::text, '!') = 0
    AND t.status = 'active' AND t.slug %> i.q
  LIMIT 20
)
SELECT q.id, q.title, left(q.body_md, 600)::text AS excerpt, q.language, q.published_at
FROM questions q
WHERE q.status = 'published'
  AND EXISTS (SELECT 1 FROM question_tags x JOIN near ON near.id = x.tag_id WHERE x.question_id = q.id)
  AND (sqlc.narg('country')::text IS NULL OR q.country_code = sqlc.narg('country'))
  AND (sqlc.narg('lang')::text IS NULL OR q.language = sqlc.narg('lang'))
ORDER BY q.published_at DESC NULLS LAST, q.id
LIMIT sqlc.arg('row_limit');

-- name: TaggedResources :many
WITH i AS NOT MATERIALIZED (SELECT f_unaccent(sqlc.arg('q')::text) AS q,
  websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
near AS (
  SELECT t.id
  FROM tags t
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T') AND strpos(i.tsq::text, '!') = 0
    AND t.status = 'active' AND t.slug %> i.q
  LIMIT 20
)
SELECT r.id, r.name AS title, left(r.summary, 600)::text AS excerpt, r.summary_language AS language, r.published_at
FROM resources r
JOIN providers p ON p.id = r.provider_id AND p.status = 'published' AND p.removed_at IS NULL
WHERE r.status = 'published'
  AND EXISTS (SELECT 1 FROM resource_tags x JOIN near ON near.id = x.tag_id WHERE x.resource_id = r.id)
  AND (sqlc.narg('country')::text IS NULL OR EXISTS (
        SELECT 1 FROM resource_countries c
        WHERE c.resource_id = r.id AND c.country_code = sqlc.narg('country')))
  AND (sqlc.narg('lang')::text IS NULL OR r.summary_language = sqlc.narg('lang'))
ORDER BY r.published_at DESC NULLS LAST, r.id
LIMIT sqlc.arg('row_limit');

-- name: TaggedProjects :many
WITH i AS NOT MATERIALIZED (SELECT f_unaccent(sqlc.arg('q')::text) AS q,
  websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
near AS (
  SELECT t.id
  FROM tags t
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T') AND strpos(i.tsq::text, '!') = 0
    AND t.status = 'active' AND t.slug %> i.q
  LIMIT 20
)
SELECT p.id, p.name AS title, left(p.summary, 600)::text AS excerpt, p.language, p.published_at
FROM projects p
WHERE p.status = 'published' AND p.visibility = 'public'
  AND EXISTS (SELECT 1 FROM project_tags x JOIN near ON near.id = x.tag_id WHERE x.project_id = p.id)
  AND (sqlc.narg('country')::text IS NULL OR p.country_code = sqlc.narg('country'))
  AND (sqlc.narg('lang')::text IS NULL OR p.language = sqlc.narg('lang'))
ORDER BY p.published_at DESC NULLS LAST, p.id
LIMIT sqlc.arg('row_limit');

-- name: TaggedLearn :many
WITH i AS NOT MATERIALIZED (SELECT f_unaccent(sqlc.arg('q')::text) AS q,
  websearch_to_tsquery('simple', f_unaccent(sqlc.arg('q')::text)) AS tsq),
near AS (
  SELECT t.id
  FROM tags t
  CROSS JOIN i
  WHERE querytree(i.tsq) NOT IN ('', 'T') AND strpos(i.tsq::text, '!') = 0
    AND t.status = 'active' AND t.slug %> i.q
  LIMIT 20
)
SELECT a.id, a.title, left(COALESCE(NULLIF(a.summary, ''), a.body_md), 600)::text AS excerpt, a.language, a.published_at
FROM learn_articles a
WHERE a.status = 'published'
  AND EXISTS (SELECT 1 FROM learn_article_tags x JOIN near ON near.id = x.tag_id WHERE x.article_id = a.id)
  AND (sqlc.narg('lang')::text IS NULL OR a.language = sqlc.narg('lang'))
ORDER BY a.published_at DESC NULLS LAST, a.id
LIMIT sqlc.arg('row_limit');

-- What the picture of a hit needs. One statement for the whole page of GET /search (at most 80 ids, all groups
-- together), after the hits are chosen: the ranked queries above stay as they are, and so does the assistant.
-- An id belongs to one content only (UUID), so each is looked up by primary key in the four families.

-- name: SearchCards :many
-- The first three active tags, by slug as in the lists. cover_variant is -1 when the author chose no cover.
-- Everything starts from the ids: neither the tags nor the projects are read as a whole.
WITH links AS (
  SELECT x.question_id AS id, x.tag_id FROM question_tags x WHERE x.question_id = ANY (sqlc.arg('ids')::uuid[])
  UNION ALL SELECT x.resource_id, x.tag_id FROM resource_tags x WHERE x.resource_id = ANY (sqlc.arg('ids')::uuid[])
  UNION ALL SELECT x.project_id, x.tag_id FROM project_tags x WHERE x.project_id = ANY (sqlc.arg('ids')::uuid[])
  UNION ALL SELECT x.article_id, x.tag_id FROM learn_article_tags x WHERE x.article_id = ANY (sqlc.arg('ids')::uuid[])
),
named AS (
  SELECT l.id, array_agg(t.slug ORDER BY t.slug) AS slugs
  FROM links l JOIN tags t ON t.id = l.tag_id AND t.status = 'active'
  GROUP BY l.id
),
covers AS (
  SELECT p.id, p.cover_variant, p.cover_family FROM projects p WHERE p.id = ANY (sqlc.arg('ids')::uuid[])
  UNION ALL SELECT a.id, a.cover_variant, a.cover_family FROM learn_articles a WHERE a.id = ANY (sqlc.arg('ids')::uuid[])
)
SELECT i.id::uuid AS id, COALESCE(n.slugs[1:3], '{}')::text[] AS tags,
       COALESCE(c.cover_variant, -1)::smallint AS cover_variant, COALESCE(c.cover_family, '')::text AS cover_family
FROM unnest(sqlc.arg('ids')::uuid[]) AS i(id)
LEFT JOIN named n ON n.id = i.id
LEFT JOIN covers c ON c.id = i.id
LIMIT 80;
