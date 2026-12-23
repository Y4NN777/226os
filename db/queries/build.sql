-- Build (S5, US-BUILD-001): projects and contribution needs. Reads only return published projects that
-- are public or owned by the viewer; the owner is always the session subject.

-- name: ProjectURLTaken :one
-- The URL is unique among projects that are not removed (projects_github_url_uq); checked before the
-- GitHub call so a duplicate costs no quota. The insert stays the backstop.
SELECT EXISTS (
  SELECT 1 FROM projects WHERE github_url = sqlc.arg('github_url')::text AND status <> 'removed'
)::boolean;

-- name: InsertProject :one
-- stage, license_spdx and country_code are bounded by projects_stage_ck, projects_license_ck and
-- projects_country_fk; the repository maps a violation to a domain error.
INSERT INTO projects (owner_id, name, summary, description_md, language, github_url, visibility,
                      stage, license_spdx, country_code, cover_variant, cover_family)
VALUES (sqlc.arg('owner_id')::uuid, sqlc.arg('name')::text, sqlc.arg('summary')::text,
        sqlc.narg('description_md')::text, sqlc.arg('language')::text, sqlc.arg('github_url')::text,
        sqlc.arg('visibility')::text, sqlc.arg('stage')::text, sqlc.narg('license_spdx')::text,
        sqlc.narg('country_code')::text, sqlc.narg('cover_variant')::smallint, sqlc.narg('cover_family')::text)
RETURNING id;

-- name: InsertProjectTags :exec
INSERT INTO project_tags (project_id, tag_id)
SELECT sqlc.arg('project_id')::uuid, t.id FROM tags t
WHERE t.slug = ANY (sqlc.arg('slugs')::text[]) AND t.status = 'active'
ON CONFLICT DO NOTHING;

-- name: DeleteProjectTags :exec
-- Technologies are replaced as a set; links to hidden tags are kept (moderator state, issue #116).
DELETE FROM project_tags pt
USING tags t
WHERE pt.project_id = sqlc.arg('project_id')::uuid AND pt.tag_id = t.id AND t.status = 'active';

-- name: LockProjectAccess :one
-- The owner and visibility of a published project, locked for the writing transaction. Removed or
-- missing is no row.
SELECT owner_id, visibility FROM projects
WHERE id = sqlc.arg('id')::uuid AND status = 'published'
FOR UPDATE;

-- name: ProjectAccess :one
SELECT owner_id, visibility FROM projects
WHERE id = sqlc.arg('id')::uuid AND status = 'published';

-- name: UpdateProject :exec
UPDATE projects SET
  description_md = CASE WHEN sqlc.arg('set_description')::boolean THEN sqlc.narg('description_md')::text ELSE description_md END,
  visibility = COALESCE(sqlc.narg('visibility')::text, visibility),
  stage = COALESCE(sqlc.narg('stage')::text, stage),
  license_spdx = CASE WHEN sqlc.arg('set_license')::boolean THEN sqlc.narg('license_spdx')::text ELSE license_spdx END,
  country_code = CASE WHEN sqlc.arg('set_country')::boolean THEN sqlc.narg('country_code')::text ELSE country_code END,
  cover_variant = CASE WHEN sqlc.arg('set_cover')::boolean THEN sqlc.narg('cover_variant')::smallint ELSE cover_variant END,
  cover_family = CASE WHEN sqlc.arg('set_cover')::boolean THEN sqlc.narg('cover_family')::text ELSE cover_family END,
  updated_at = now()
WHERE id = sqlc.arg('id')::uuid;

-- name: GetProject :one
-- description falls back to the summary taken from GitHub when the owner wrote none. owner_hidden: the caller may not
-- open the profile of the owner (the getProfile rule), so the project is shown unsigned. A suspended owner is hidden too:
-- the project stays, it is also the work of its team. Same expression in ListProjects, ListMembers and ListMessages.
SELECT p.id, p.name, COALESCE(p.github_url, '')::text AS github_url,
       left(COALESCE(p.description_md, p.summary), 1000)::text AS description,
       p.language, p.visibility, p.owner_id, pr.username, pr.display_name,
       (ou.status NOT IN ('closing','deleted') AND NOT (ou.status = 'active' AND (pr.profile_visibility = 'public'
          OR (pr.profile_visibility = 'members' AND sqlc.narg('viewer_id')::uuid IS NOT NULL)
          OR p.owner_id IS NOT DISTINCT FROM sqlc.narg('viewer_id')::uuid)))::boolean AS owner_hidden,
       ARRAY(SELECT t.slug FROM project_tags pt JOIN tags t ON t.id = pt.tag_id
             WHERE pt.project_id = p.id AND t.status = 'active' ORDER BY t.slug)::text[] AS technologies,
       (SELECT count(*) FROM contribution_needs n WHERE n.project_id = p.id AND n.status = 'open')::int AS open_needs,
       p.published_at, p.created_at, p.updated_at,
       p.stage, COALESCE(p.license_spdx, '')::text AS license_spdx, COALESCE(p.country_code, '')::text AS country_code,
       p.summary, p.cover_variant, p.cover_family
FROM projects p
JOIN bylines pr ON pr.user_id = p.owner_id
JOIN users ou ON ou.id = p.owner_id
WHERE p.id = sqlc.arg('id')::uuid AND p.status = 'published'
  AND (p.visibility = 'public' OR p.owner_id = sqlc.narg('viewer_id')::uuid);

-- name: ListProjects :many
-- Keyset over (needs_key, time_key, id), all descending (listProjects sort): updated = updated_at,
-- created = created_at, needs = open needs count then updated_at; needs_key is 0 outside the needs order.
-- The sort is bound to the cursor. The open-needs count is one lateral aggregate per row, read by the
-- projection, the order and the keyset alike.
SELECT p.id, p.name, COALESCE(p.github_url, '')::text AS github_url,
       left(COALESCE(p.description_md, p.summary), 1000)::text AS description,
       p.language, p.visibility, p.owner_id, pr.username, pr.display_name,
       (ou.status NOT IN ('closing','deleted') AND NOT (ou.status = 'active' AND (pr.profile_visibility = 'public'
          OR (pr.profile_visibility = 'members' AND sqlc.narg('viewer_id')::uuid IS NOT NULL)
          OR p.owner_id IS NOT DISTINCT FROM sqlc.narg('viewer_id')::uuid)))::boolean AS owner_hidden,
       ARRAY(SELECT t.slug FROM project_tags pt JOIN tags t ON t.id = pt.tag_id
             WHERE pt.project_id = p.id AND t.status = 'active' ORDER BY t.slug)::text[] AS technologies,
       nc.open_needs,
       p.published_at, p.created_at, p.updated_at,
       p.stage, COALESCE(p.license_spdx, '')::text AS license_spdx, COALESCE(p.country_code, '')::text AS country_code,
       p.summary, p.cover_variant, p.cover_family
FROM projects p
JOIN bylines pr ON pr.user_id = p.owner_id
JOIN users ou ON ou.id = p.owner_id
CROSS JOIN LATERAL (
  SELECT count(*)::int AS open_needs FROM contribution_needs n WHERE n.project_id = p.id AND n.status = 'open'
) nc
WHERE p.status = 'published'
  AND (p.visibility = 'public' OR p.owner_id = sqlc.narg('viewer_id')::uuid)
  AND (sqlc.narg('stage')::text IS NULL OR p.stage = sqlc.narg('stage')::text)
  AND (sqlc.narg('country')::text IS NULL OR p.country_code = sqlc.narg('country')::text)
  AND (sqlc.narg('license')::text IS NULL OR p.license_spdx = sqlc.narg('license')::text)
  -- owner: the username resolves only under the getProfile rule (active account; profile_visibility
  -- public, members for a member, or the viewer's own profile), else to NULL, which matches nothing.
  AND (sqlc.narg('owner')::text IS NULL OR p.owner_id = (
       SELECT op.user_id FROM profiles op JOIN users fu ON fu.id = op.user_id AND fu.status = 'active'
       WHERE op.username = sqlc.narg('owner')::text
         AND (op.profile_visibility = 'public'
              OR (sqlc.narg('viewer_id')::uuid IS NOT NULL AND op.profile_visibility = 'members')
              OR op.user_id = sqlc.narg('viewer_id')::uuid)))
  AND (sqlc.narg('q')::text IS NULL
       OR p.search_document @@ websearch_to_tsquery('simple', f_unaccent(sqlc.narg('q')::text)))
  AND (sqlc.narg('technology')::text IS NULL OR EXISTS (
       SELECT 1 FROM project_tags pt JOIN tags t ON t.id = pt.tag_id
       WHERE pt.project_id = p.id AND t.slug = sqlc.narg('technology')::text AND t.status = 'active'))
  AND (sqlc.narg('skill')::text IS NULL OR EXISTS (
       SELECT 1 FROM contribution_needs n
       JOIN need_skills ns ON ns.need_id = n.id
       JOIN tags t ON t.id = ns.tag_id
       WHERE n.project_id = p.id AND n.status = 'open' AND t.slug = sqlc.narg('skill')::text AND t.status = 'active'))
  AND (NOT sqlc.arg('open_needs')::boolean OR EXISTS (
       SELECT 1 FROM contribution_needs n WHERE n.project_id = p.id AND n.status = 'open'))
  -- member: about the caller only; without one it matches nothing.
  AND (NOT sqlc.arg('member')::boolean OR EXISTS (
       SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = sqlc.narg('viewer_id')::uuid))
  AND (sqlc.narg('after_at')::timestamptz IS NULL
       OR (CASE WHEN sqlc.arg('sort')::text = 'needs' THEN nc.open_needs ELSE 0 END,
           CASE WHEN sqlc.arg('sort')::text = 'created' THEN p.created_at ELSE p.updated_at END, p.id)
          < (sqlc.arg('after_needs')::int, sqlc.narg('after_at')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY CASE WHEN sqlc.arg('sort')::text = 'needs' THEN nc.open_needs ELSE 0 END DESC,
         CASE WHEN sqlc.arg('sort')::text = 'created' THEN p.created_at ELSE p.updated_at END DESC,
         p.id DESC
LIMIT sqlc.arg('row_limit');

-- name: CountProjects :one
-- listProjects total: the WHERE of ListProjects without the keyset, so it never counts a row the pages
-- cannot return (another user's private project included). Keep both predicates identical.
SELECT count(*)::int AS total
FROM projects p
JOIN bylines pr ON pr.user_id = p.owner_id
WHERE p.status = 'published'
  AND (p.visibility = 'public' OR p.owner_id = sqlc.narg('viewer_id')::uuid)
  AND (sqlc.narg('stage')::text IS NULL OR p.stage = sqlc.narg('stage')::text)
  AND (sqlc.narg('country')::text IS NULL OR p.country_code = sqlc.narg('country')::text)
  AND (sqlc.narg('license')::text IS NULL OR p.license_spdx = sqlc.narg('license')::text)
  -- owner: the username resolves only under the getProfile rule (active account; profile_visibility
  -- public, members for a member, or the viewer's own profile), else to NULL, which matches nothing.
  AND (sqlc.narg('owner')::text IS NULL OR p.owner_id = (
       SELECT op.user_id FROM profiles op JOIN users fu ON fu.id = op.user_id AND fu.status = 'active'
       WHERE op.username = sqlc.narg('owner')::text
         AND (op.profile_visibility = 'public'
              OR (sqlc.narg('viewer_id')::uuid IS NOT NULL AND op.profile_visibility = 'members')
              OR op.user_id = sqlc.narg('viewer_id')::uuid)))
  AND (sqlc.narg('q')::text IS NULL
       OR p.search_document @@ websearch_to_tsquery('simple', f_unaccent(sqlc.narg('q')::text)))
  AND (sqlc.narg('technology')::text IS NULL OR EXISTS (
       SELECT 1 FROM project_tags pt JOIN tags t ON t.id = pt.tag_id
       WHERE pt.project_id = p.id AND t.slug = sqlc.narg('technology')::text AND t.status = 'active'))
  AND (sqlc.narg('skill')::text IS NULL OR EXISTS (
       SELECT 1 FROM contribution_needs n
       JOIN need_skills ns ON ns.need_id = n.id
       JOIN tags t ON t.id = ns.tag_id
       WHERE n.project_id = p.id AND n.status = 'open' AND t.slug = sqlc.narg('skill')::text AND t.status = 'active'))
  AND (NOT sqlc.arg('open_needs')::boolean OR EXISTS (
       SELECT 1 FROM contribution_needs n WHERE n.project_id = p.id AND n.status = 'open'))
  -- member: about the caller only; without one it matches nothing.
  AND (NOT sqlc.arg('member')::boolean OR EXISTS (
       SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = sqlc.narg('viewer_id')::uuid));

-- name: ProjectRelated :many
-- The visible links of a page of projects, at most 20 per project (a window per project, so one
-- project cannot starve the others): questions and resources that point to it, articles it points to.
SELECT x.project_id::uuid AS project_id, x.kind::text AS kind, x.target_id::uuid AS target_id,
       left(x.title, 200)::text AS title, x.lang::text AS lang
FROM (
  SELECT r.project_id, r.kind, r.target_id, r.title, r.lang,
         row_number() OVER (PARTITION BY r.project_id ORDER BY r.created_at, r.rel_id) AS n
  FROM (
    SELECT cr.tgt_project_id AS project_id, 'question' AS kind, q.id AS target_id, q.title, q.language AS lang,
           cr.created_at, cr.id AS rel_id
    FROM content_relations cr
    JOIN questions q ON q.id = cr.src_question_id AND q.status = 'published'
    WHERE cr.tgt_project_id = ANY (sqlc.arg('project_ids')::uuid[]) AND cr.status = 'active'
    UNION ALL
    SELECT cr.tgt_project_id, 'resource', res.id, res.name, res.summary_language, cr.created_at, cr.id
    FROM content_relations cr
    JOIN resources res ON res.id = cr.src_resource_id AND res.status = 'published'
    JOIN providers pv ON pv.id = res.provider_id AND pv.status = 'published' AND pv.removed_at IS NULL
    WHERE cr.tgt_project_id = ANY (sqlc.arg('project_ids')::uuid[]) AND cr.status = 'active'
    UNION ALL
    SELECT cr.src_project_id, 'article', a.id, a.title, a.language, cr.created_at, cr.id
    FROM content_relations cr
    JOIN learn_articles a ON a.id = cr.tgt_article_id AND a.status = 'published'
    WHERE cr.src_project_id = ANY (sqlc.arg('project_ids')::uuid[]) AND cr.target_type = 'article'
      AND cr.status = 'active'
  ) r
) x
WHERE x.n <= 20
ORDER BY x.project_id, x.n
LIMIT 1020; -- 51 projects (a page plus one) x 20 links

-- The three link writers lock the target (FOR SHARE) and return whether it is usable, so an already
-- existing link (ON CONFLICT DO NOTHING) is not mistaken for a bad target.

-- name: LinkQuestionToProject :one
WITH target AS (
  SELECT q.id FROM questions q WHERE q.id = sqlc.arg('target_id')::uuid AND q.status = 'published' FOR SHARE
), ins AS (
  INSERT INTO content_relations (source_type, src_question_id, target_type, tgt_project_id, created_by)
  SELECT 'question', target.id, 'project', sqlc.arg('project_id')::uuid, sqlc.arg('created_by')::uuid FROM target
  ON CONFLICT DO NOTHING
)
SELECT EXISTS (SELECT 1 FROM target)::boolean;

-- name: LinkResourceToProject :one
WITH target AS (
  SELECT r.id FROM resources r
  JOIN providers p ON p.id = r.provider_id AND p.status = 'published' AND p.removed_at IS NULL
  WHERE r.id = sqlc.arg('target_id')::uuid AND r.status = 'published'
  FOR SHARE OF r
), ins AS (
  INSERT INTO content_relations (source_type, src_resource_id, target_type, tgt_project_id, created_by)
  SELECT 'resource', target.id, 'project', sqlc.arg('project_id')::uuid, sqlc.arg('created_by')::uuid FROM target
  ON CONFLICT DO NOTHING
)
SELECT EXISTS (SELECT 1 FROM target)::boolean;

-- name: LinkProjectToArticleTarget :one
WITH target AS (
  SELECT a.id FROM learn_articles a WHERE a.id = sqlc.arg('target_id')::uuid AND a.status = 'published' FOR SHARE
), ins AS (
  INSERT INTO content_relations (source_type, src_project_id, target_type, tgt_article_id, created_by)
  SELECT 'project', sqlc.arg('project_id')::uuid, 'article', target.id, sqlc.arg('created_by')::uuid FROM target
  ON CONFLICT DO NOTHING
)
SELECT EXISTS (SELECT 1 FROM target)::boolean;

-- A level is only known when a time is: every need written before both were asked holds the column default
-- 'beginner' and no time, so a read gives neither rather than a level nobody chose. The service writes both or none.

-- name: InsertNeed :one
INSERT INTO contribution_needs (project_id, title, description_md, language, created_by, level, time_commitment)
VALUES (sqlc.arg('project_id')::uuid, sqlc.arg('title')::text, sqlc.arg('description_md')::text,
        sqlc.arg('language')::text, sqlc.arg('created_by')::uuid,
        COALESCE(sqlc.narg('level')::text, 'beginner'), sqlc.narg('time_commitment')::text)
RETURNING id, status, created_at;

-- name: InsertNeedSkills :exec
INSERT INTO need_skills (need_id, tag_id)
SELECT sqlc.arg('need_id')::uuid, t.id FROM tags t
WHERE t.slug = ANY (sqlc.arg('slugs')::text[]) AND t.status = 'active'
ON CONFLICT DO NOTHING;

-- name: ListNeeds :many
-- Newest first with a UUID tie-breaker (contribution_needs_project_idx covers the project filter).
-- viewer_application_* is the caller's OWN application to the need (applications_user_need_uq: at most one
-- row, so the join never multiplies a need); no caller or no application gives NULLs, and no other
-- applicant's row can match.
SELECT n.id, n.project_id, n.title, n.description_md, n.language, n.status, n.created_at,
       COALESCE(CASE WHEN n.time_commitment IS NOT NULL THEN n.level END, '')::text AS level,
       COALESCE(n.time_commitment, '')::text AS time_commitment,
       ARRAY(SELECT t.slug FROM need_skills ns JOIN tags t ON t.id = ns.tag_id
             WHERE ns.need_id = n.id AND t.status = 'active' ORDER BY t.slug)::text[] AS skills,
       va.id AS viewer_application_id, va.status AS viewer_application_status
FROM contribution_needs n
LEFT JOIN applications va ON va.contribution_need_id = n.id AND va.user_id = sqlc.narg('viewer_id')::uuid
WHERE n.project_id = sqlc.arg('project_id')::uuid
  AND (sqlc.narg('after_created')::timestamptz IS NULL
       OR (n.created_at, n.id) < (sqlc.narg('after_created')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY n.created_at DESC, n.id DESC
LIMIT sqlc.arg('row_limit');

-- name: ListOpenNeeds :many
-- The open needs of every published public project, newest first with a UUID tie-breaker
-- (contribution_needs_open_idx). A private project is left out for its owner too. The level counts only next to a time,
-- as in ListNeeds; viewer_application_* is the caller's own application, as there.
SELECT n.id, n.project_id, n.title, n.description_md, n.language, n.status, n.created_at,
       COALESCE(CASE WHEN n.time_commitment IS NOT NULL THEN n.level END, '')::text AS level,
       COALESCE(n.time_commitment, '')::text AS time_commitment,
       ARRAY(SELECT t.slug FROM need_skills ns JOIN tags t ON t.id = ns.tag_id
             WHERE ns.need_id = n.id AND t.status = 'active' ORDER BY t.slug)::text[] AS skills,
       va.id AS viewer_application_id, va.status AS viewer_application_status,
       p.name AS project_name, COALESCE(p.country_code, '')::text AS country_code, p.cover_variant, p.cover_family
FROM contribution_needs n
JOIN projects p ON p.id = n.project_id AND p.status = 'published' AND p.visibility = 'public'
LEFT JOIN applications va ON va.contribution_need_id = n.id AND va.user_id = sqlc.narg('viewer_id')::uuid
WHERE n.status = 'open'
  AND (sqlc.narg('country')::text IS NULL OR p.country_code = sqlc.narg('country')::text)
  AND (sqlc.narg('time')::text IS NULL OR n.time_commitment = sqlc.narg('time')::text)
  AND (sqlc.narg('level')::text IS NULL OR (n.level = sqlc.narg('level')::text AND n.time_commitment IS NOT NULL))
  AND (sqlc.narg('skill')::text IS NULL OR EXISTS (
       SELECT 1 FROM need_skills ns JOIN tags t ON t.id = ns.tag_id
       WHERE ns.need_id = n.id AND t.slug = sqlc.narg('skill')::text AND t.status = 'active'))
  AND (sqlc.narg('after_created')::timestamptz IS NULL
       OR (n.created_at, n.id) < (sqlc.narg('after_created')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY n.created_at DESC, n.id DESC
LIMIT sqlc.arg('row_limit');

-- name: LockNeedAccess :one
-- The need, locked for the writing transaction, with its project's owner and visibility. A removed project or a
-- missing need is no row.
SELECT p.owner_id, p.visibility
FROM contribution_needs n
JOIN projects p ON p.id = n.project_id AND p.status = 'published'
WHERE n.id = sqlc.arg('need_id')::uuid
FOR UPDATE OF n;

-- name: SetNeedStatus :one
-- closed_at follows the status (contribution_needs_closed_ck) and keeps the first closing date.
UPDATE contribution_needs n SET
  status = sqlc.arg('status')::text,
  closed_at = CASE WHEN sqlc.arg('status')::text = 'open' THEN NULL ELSE COALESCE(n.closed_at, now()) END,
  updated_at = CASE WHEN n.status = sqlc.arg('status')::text THEN n.updated_at ELSE now() END
WHERE n.id = sqlc.arg('need_id')::uuid
RETURNING n.id, n.project_id, n.title, n.description_md, n.language, n.status, n.created_at,
       COALESCE(CASE WHEN n.time_commitment IS NOT NULL THEN n.level END, '')::text AS level,
       COALESCE(n.time_commitment, '')::text AS time_commitment,
       ARRAY(SELECT t.slug FROM need_skills ns JOIN tags t ON t.id = ns.tag_id
             WHERE ns.need_id = n.id AND t.status = 'active' ORDER BY t.slug)::text[] AS skills;

-- Applications (US-BUILD-001). Transitions are guarded on the locked row (DATABASE_DESIGN 3.5):
-- pending -> accepted | declined | withdrawn; withdrawn -> pending (the applicant re-applies, the row is
-- reopened); accepted and declined are terminal.

-- name: LockNeedForApply :one
-- The need, its project's owner and visibility; the need row is locked so it cannot change under the
-- application. A removed project or a missing need is no row.
SELECT n.status, n.language, p.owner_id, p.visibility
FROM contribution_needs n
JOIN projects p ON p.id = n.project_id AND p.status = 'published'
WHERE n.id = sqlc.arg('need_id')::uuid
FOR SHARE OF n;

-- name: InsertApplication :one
-- No row returned means the (user, need) pair already exists (applications_user_need_uq).
INSERT INTO applications (contribution_need_id, user_id, message, language)
VALUES (sqlc.arg('need_id')::uuid, sqlc.arg('user_id')::uuid, sqlc.arg('message')::text, sqlc.arg('language')::text)
ON CONFLICT (user_id, contribution_need_id) DO NOTHING
RETURNING id;

-- name: LockOwnApplication :one
SELECT id, status FROM applications
WHERE user_id = sqlc.arg('user_id')::uuid AND contribution_need_id = sqlc.arg('need_id')::uuid
FOR UPDATE;

-- name: ReopenApplication :execrows
UPDATE applications SET status = 'pending', withdrawn_at = NULL, message = sqlc.arg('message')::text,
  language = sqlc.arg('language')::text, updated_at = now()
WHERE id = sqlc.arg('id')::uuid AND status = 'withdrawn';

-- name: LockApplicationForDecision :one
-- The applicant, the status and the project owner, read on the locked application row.
SELECT a.user_id, a.status, p.owner_id
FROM applications a
JOIN contribution_needs n ON n.id = a.contribution_need_id
JOIN projects p ON p.id = n.project_id AND p.status = 'published'
WHERE a.id = sqlc.arg('id')::uuid
FOR UPDATE OF a;

-- name: DecideApplication :execrows
UPDATE applications SET
  status = sqlc.arg('status')::text,
  decided_by = CASE WHEN sqlc.arg('status')::text IN ('accepted', 'declined') THEN sqlc.arg('actor_id')::uuid END,
  decided_at = CASE WHEN sqlc.arg('status')::text IN ('accepted', 'declined') THEN now() END,
  withdrawn_at = CASE WHEN sqlc.arg('status')::text = 'withdrawn' THEN now() END,
  updated_at = now()
WHERE id = sqlc.arg('id')::uuid AND status = 'pending';

-- name: GetApplication :one
SELECT a.id, a.contribution_need_id, n.project_id, a.user_id, pr.username, pr.display_name, a.message,
       a.status, a.created_at, a.decided_at
FROM applications a
JOIN contribution_needs n ON n.id = a.contribution_need_id
JOIN bylines pr ON pr.user_id = a.user_id
WHERE a.id = sqlc.arg('id')::uuid;

-- name: ListProjectApplications :many
-- The owner predicate is part of the query (DATABASE_DESIGN section 7), never a post-filter.
SELECT a.id, a.contribution_need_id, n.project_id, a.user_id, pr.username, pr.display_name, a.message,
       a.status, a.created_at, a.decided_at
FROM applications a
JOIN contribution_needs n ON n.id = a.contribution_need_id
JOIN projects p ON p.id = n.project_id
JOIN bylines pr ON pr.user_id = a.user_id
WHERE n.project_id = sqlc.arg('project_id')::uuid AND p.owner_id = sqlc.arg('owner_id')::uuid
  AND (sqlc.narg('status')::text IS NULL OR a.status = sqlc.narg('status')::text)
  AND (sqlc.narg('after_created')::timestamptz IS NULL
       OR (a.created_at, a.id) < (sqlc.narg('after_created')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY a.created_at DESC, a.id DESC
LIMIT sqlc.arg('row_limit');
