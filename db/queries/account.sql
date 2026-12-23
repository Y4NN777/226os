-- Closing, erasing and exporting an account (ADR-0019). An account is active, then closing until erase_after, then
-- deleted. Every statement names the state it starts from, so a repeat or a race changes nothing.

-- name: CloseAccount :execrows
-- Starts the delay and ends every session of the account in one statement. No row means it was not active any more.
WITH closed AS (
  UPDATE users SET status = 'closing', erase_after = sqlc.arg('erase_after')::timestamptz, updated_at = sqlc.arg('now')::timestamptz
  WHERE users.id = sqlc.arg('id')::uuid AND users.status = 'active'
  RETURNING id
), ended AS (
  UPDATE sessions s SET revoked_at = sqlc.arg('now')::timestamptz, revoked_reason = 'security_event'
  FROM closed WHERE s.user_id = closed.id AND s.revoked_at IS NULL
)
SELECT id FROM closed;

-- name: ReopenAccount :execrows
UPDATE users SET status = 'active', erase_after = NULL, updated_at = sqlc.arg('now')::timestamptz
WHERE id = sqlc.arg('id')::uuid AND status = 'closing';

-- name: DueErasures :many
-- The username comes along so that the caller can hash it for EraseAccount: the key never reaches the database.
SELECT u.id, p.username FROM users u JOIN profiles p ON p.user_id = u.id
WHERE u.status = 'closing' AND u.erase_after <= sqlc.arg('now')::timestamptz
ORDER BY u.erase_after, u.id
LIMIT sqlc.arg('row_limit');

-- name: EraseAccount :execrows
-- The whole erasure in one statement: it happens completely or not at all. It only acts on an account that is closing
-- and due, so a second run, or a cancellation that came first, erases nothing. Published texts stay (the bylines view
-- shows no name); what nobody else could read is emptied. A setup is part of the profile: it goes with it, whatever its
-- state. A project stays when it is public and somebody else joined it, applied to it or wrote in it; otherwise it is
-- removed with its texts.
WITH target AS (
  SELECT u.id, p.github_username, p.github_visibility FROM users u JOIN profiles p ON p.user_id = u.id
  WHERE u.id = sqlc.arg('id')::uuid AND u.status = 'closing' AND u.erase_after <= sqlc.arg('now')::timestamptz
  FOR UPDATE OF u
), credentials AS (
  DELETE FROM user_credentials x USING target t WHERE x.user_id = t.id
), open_sessions AS (
  DELETE FROM sessions x USING target t WHERE x.user_id = t.id
), verifications AS (
  DELETE FROM email_verifications x USING target t WHERE x.user_id = t.id
), resets AS (
  DELETE FROM password_resets x USING target t WHERE x.user_id = t.id
), replies AS (
  DELETE FROM idempotency_keys x USING target t WHERE x.user_id = t.id
), skills AS (
  DELETE FROM user_skills x USING target t WHERE x.user_id = t.id
), teams AS (
  DELETE FROM project_members x USING target t WHERE x.user_id = t.id
), maintained AS (
  DELETE FROM project_maintainers x USING target t WHERE x.user_id = t.id
), sent AS (
  UPDATE applications x SET message = '-', updated_at = sqlc.arg('now')::timestamptz,
    status = CASE WHEN x.status = 'pending' THEN 'withdrawn' ELSE x.status END,
    withdrawn_at = CASE WHEN x.status = 'pending' THEN sqlc.arg('now')::timestamptz ELSE x.withdrawn_at END
  FROM target t WHERE x.user_id = t.id
), reports AS (
  UPDATE error_reports x SET message = NULL FROM target t WHERE x.reporter_id = t.id
), content_reports_texts AS (
  UPDATE content_reports x SET comment = CASE WHEN x.reporter_id = t.id THEN NULL ELSE x.comment END,
    quote = CASE WHEN x.author_id = t.id THEN NULL ELSE x.quote END
  FROM target t WHERE x.reporter_id = t.id OR x.author_id = t.id
), hidden_readings AS (
  DELETE FROM shared_readings x USING target t WHERE x.member_id = t.id AND x.status = 'removed'
), ways_of_working AS (
  DELETE FROM setups x USING target t WHERE x.author_id = t.id
), unpublished AS (
  UPDATE learn_articles x SET title = '-', summary = NULL, body_md = '-', cover_variant = NULL, cover_family = NULL, status = 'removed',
    removed_at = sqlc.arg('now')::timestamptz, updated_at = sqlc.arg('now')::timestamptz
  FROM target t WHERE x.author_id = t.id AND (x.status IN ('draft','archived') OR (x.status = 'removed' AND x.published_at IS NULL))
), dropped AS (
  UPDATE projects x SET name = '-', summary = '-', description_md = NULL, github_url = NULL, stage = 'idea',
    license_spdx = NULL, country_code = NULL, cover_variant = NULL, cover_family = NULL, status = 'removed',
    removed_at = COALESCE(x.removed_at, sqlc.arg('now')::timestamptz), updated_at = sqlc.arg('now')::timestamptz
  FROM target t
  WHERE x.owner_id = t.id
    AND (x.visibility = 'private' OR x.status = 'removed' OR NOT (
      EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = x.id)
      OR EXISTS (SELECT 1 FROM contribution_needs n JOIN applications a ON a.contribution_need_id = n.id WHERE n.project_id = x.id)
      OR EXISTS (SELECT 1 FROM project_channels c JOIN channel_messages m ON m.channel_id = c.id
                 WHERE c.project_id = x.id AND m.author_id <> t.id)))
  RETURNING x.id
), follows_gone AS (
  -- What they followed, who followed them, and the follows of the projects that go with them.
  DELETE FROM follows x USING target t
  WHERE x.follower_id = t.id OR x.person_id = t.id OR x.project_id IN (SELECT id FROM dropped)
), notifications_gone AS (
  DELETE FROM notifications x USING target t WHERE x.user_id = t.id
), mutes_gone AS (
  DELETE FROM notification_mutes x USING target t WHERE x.user_id = t.id
), needs AS (
  UPDATE contribution_needs x SET
    title = CASE WHEN x.project_id IN (SELECT id FROM dropped) THEN '-' ELSE x.title END,
    description_md = CASE WHEN x.project_id IN (SELECT id FROM dropped) THEN '-' ELSE x.description_md END,
    status = CASE WHEN x.status IN ('open','paused') THEN 'closed' ELSE x.status END,
    closed_at = COALESCE(x.closed_at, sqlc.arg('now')::timestamptz), updated_at = sqlc.arg('now')::timestamptz
  FROM projects p, target t WHERE p.id = x.project_id AND p.owner_id = t.id
), hidden_channels AS (
  UPDATE project_channels x SET name = '-' || left(x.id::text, 36)
  FROM dropped d WHERE x.project_id = d.id AND x.kind = 'custom'
), hidden_messages AS (
  UPDATE channel_messages x SET body_md = NULL, removed_at = COALESCE(x.removed_at, sqlc.arg('now')::timestamptz),
    removed_by = COALESCE(x.removed_by, x.author_id)
  FROM target t
  WHERE x.author_id = t.id AND (x.hidden_at IS NOT NULL
    OR x.channel_id IN (SELECT c.id FROM project_channels c JOIN dropped d ON d.id = c.project_id))
), no_return AS (
  INSERT INTO github_developer_optouts (login)
  SELECT lower(t.github_username) FROM target t
  WHERE t.github_username IS NOT NULL AND t.github_visibility = 'public'
  ON CONFLICT DO NOTHING
), reserved AS (
  INSERT INTO username_reservations (name_hash, expires_at)
  SELECT sqlc.arg('username_hash')::bytea, sqlc.arg('now')::timestamptz + interval '1 year' FROM target
  ON CONFLICT (name_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at
), person AS (
  UPDATE profiles x SET
    username = 'deleted-' || left(replace(gen_random_uuid()::text, '-', ''), 8), display_name = 'Membre supprimé',
    intent = NULL, country_code = NULL, languages = '{}', github_username = NULL, portfolio_url = NULL, bio = NULL,
    bio_language = NULL, open_to_collab = false, profile_visibility = 'private', updated_at = sqlc.arg('now')::timestamptz
  FROM target t WHERE x.user_id = t.id
), trace AS (
  INSERT INTO audit_log (actor_role, action, target_type, target_id)
  SELECT 'system', 'account.erased', 'user', t.id FROM target t
)
UPDATE users x SET email = 'deleted-' || x.id::text || '@invalid', email_verified_at = NULL, role = 'member',
  status = 'deleted', erase_after = NULL, deleted_at = sqlc.arg('now')::timestamptz, updated_at = sqlc.arg('now')::timestamptz
FROM target t WHERE x.id = t.id;

-- name: UsernameReserved :one
-- An expired reservation never blocks, whether or not it has been removed yet.
SELECT EXISTS (
  SELECT 1 FROM username_reservations WHERE name_hash = sqlc.arg('name_hash')::bytea AND expires_at > now()
)::boolean;

-- name: PurgeUsernameReservations :exec
DELETE FROM username_reservations WHERE expires_at <= sqlc.arg('now')::timestamptz;

-- name: ExportEntries :many
-- What the member gave and wrote, oldest first, each with its own fields as JSON. Ids of other people's things are kept
-- (they are public addresses), never a name, a text or an id of another person.
SELECT e.kind::text AS kind, e.id::uuid AS id, e.created_at::timestamptz AS created_at, e.data::jsonb AS data
FROM (
  SELECT 'question' AS kind, q.id, q.created_at, jsonb_build_object('title', q.title, 'body', q.body_md, 'lang', q.language,
         'snippet', q.snippet, 'snippet_language', q.snippet_language, 'environment', q.environment, 'country', q.country_code,
         'status', q.status, 'tags', ARRAY(SELECT t.slug FROM question_tags qt JOIN tags t ON t.id = qt.tag_id WHERE qt.question_id = q.id ORDER BY t.slug)) AS data
  FROM questions q WHERE q.author_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'answer', a.id, a.created_at, jsonb_build_object('question_id', a.question_id, 'body', a.body_md, 'lang', a.language, 'status', a.status)
  FROM answers a WHERE a.author_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'vote', v.target_id, v.created_at, jsonb_build_object('target_type', v.target_type, 'value', v.value)
  FROM votes v WHERE v.user_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'article', l.id, l.created_at, jsonb_build_object('type', l.kind, 'title', l.title, 'summary', l.summary, 'body', l.body_md,
         'lang', l.language, 'level', l.level, 'topic', l.topic_code, 'status', l.status, 'published_at', l.published_at,
         'cover', CASE WHEN l.cover_variant IS NOT NULL
           THEN jsonb_strip_nulls(jsonb_build_object('variant', l.cover_variant, 'family', l.cover_family)) END)
  FROM learn_articles l WHERE l.author_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'series', s.id, s.created_at, jsonb_build_object('title', s.title, 'summary', s.summary, 'lang', s.language, 'level', s.level, 'status', s.status)
  FROM training_series s WHERE s.author_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'project', p.id, p.created_at, jsonb_build_object('name', p.name, 'summary', p.summary, 'description', p.description_md,
         'lang', p.language, 'github_url', p.github_url, 'license', p.license_spdx, 'stage', p.stage, 'country', p.country_code,
         'visibility', p.visibility, 'status', p.status, 'cover', CASE WHEN p.cover_variant IS NOT NULL
           THEN jsonb_strip_nulls(jsonb_build_object('variant', p.cover_variant, 'family', p.cover_family)) END,
         'technologies', ARRAY(SELECT t.slug FROM project_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.project_id = p.id ORDER BY t.slug))
  FROM projects p WHERE p.owner_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'contribution_need', n.id, n.created_at, jsonb_build_object('project_id', n.project_id, 'title', n.title, 'description', n.description_md,
         'lang', n.language, 'status', n.status,
         'skills', ARRAY(SELECT t.slug FROM need_skills ns JOIN tags t ON t.id = ns.tag_id WHERE ns.need_id = n.id ORDER BY t.slug))
  FROM contribution_needs n WHERE n.created_by = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'application', a.id, a.created_at, jsonb_build_object('need_id', a.contribution_need_id, 'message', a.message, 'status', a.status)
  FROM applications a WHERE a.user_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'membership', m.project_id, m.joined_at, jsonb_build_object('listed', m.listed)
  FROM project_members m WHERE m.user_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'message', m.id, m.created_at, jsonb_build_object('channel_id', m.channel_id, 'body', m.body_md, 'hidden_by_moderation', m.hidden_at IS NOT NULL)
  FROM channel_messages m WHERE m.author_id = sqlc.arg('id')::uuid AND m.body_md IS NOT NULL
  UNION ALL
  SELECT 'reading', s.id, s.created_at, jsonb_build_object('url', s.url, 'title', s.title, 'reason', s.reason, 'lang', s.language,
         'theme', s.theme, 'status', s.status)
  FROM shared_readings s WHERE s.member_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'setup', s.id, s.created_at, jsonb_build_object('title', s.title, 'summary', s.summary, 'professions', s.professions, 'tools', s.tools,
         'steps', s.steps, 'lesson', s.lesson, 'source', s.source, 'github_url', s.github_url, 'visibility', s.visibility, 'status', s.status, 'cover', CASE WHEN s.cover_variant IS NOT NULL
           THEN jsonb_strip_nulls(jsonb_build_object('variant', s.cover_variant, 'family', s.cover_family)) END,
         'files', ARRAY(SELECT jsonb_build_object('path', f.path, 'content', f.content) FROM setup_files f WHERE f.setup_id = s.id ORDER BY f.position))
  FROM setups s WHERE s.author_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'error_report', r.id, r.created_at, jsonb_build_object('resource_id', r.resource_id, 'reason', r.kind, 'message', r.message, 'status', r.status)
  FROM error_reports r WHERE r.reporter_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'content_report', r.id, r.created_at, jsonb_build_object('target_type', r.target_type, 'target_id', r.target_id, 'reason', r.reason,
         'comment', r.comment, 'status', r.status)
  FROM content_reports r WHERE r.reporter_id = sqlc.arg('id')::uuid
  UNION ALL
  -- A followed person is not named, nor is their id given: the file is about the member alone (ADR-0019, point 14).
  SELECT 'follow', f.id, f.created_at, jsonb_strip_nulls(jsonb_build_object('target_type', CASE WHEN f.project_id IS NULL THEN 'person' ELSE 'project' END,
         'project_id', f.project_id))
  FROM follows f WHERE f.follower_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'notification', n.id, n.first_at, jsonb_build_object('about', n.kind, 'place_id', n.place_id, 'last_at', n.last_at, 'read_at', n.read_at)
  FROM notifications n WHERE n.user_id = sqlc.arg('id')::uuid
  UNION ALL
  SELECT 'notification_setting', x.id, x.created_at, jsonb_build_object('about', x.kind, 'on', false)
  FROM notification_mutes x WHERE x.user_id = sqlc.arg('id')::uuid
) e
ORDER BY e.created_at, e.kind, e.id
LIMIT sqlc.arg('row_limit');
