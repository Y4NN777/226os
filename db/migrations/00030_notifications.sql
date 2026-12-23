-- Migration: 00030_notifications
-- Purpose: Tell a member, inside the site, what happened where they take part (issue #410, ADR-0024).
-- Tables/indexes: CREATE TABLE notifications (one unread row per person, kind and place: notifications_unread_uq; notifications_list_idx for the list) and notification_mutes (a kind turned off); CREATE VIEW visible_notifications, the one rule of what still shows.
-- Lock risk: new tables; the FKs take a short SHARE ROW EXCLUSIVE lock on users, no row is rewritten.
-- Data volume: empty at first; at most one unread row per person and place, deleted 30 days after reading, 90 days otherwise.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive; the previous image never reads or writes these tables. An account it erases keeps its rows, which hold no text and no name, until this image is back: its hourly job deletes them. These two tables do not ask for account deletion to be off.
-- Restore plan: forward-only. Restore the pre-migration pg_dump -Fc backup or redeploy the previous image by digest.
-- Owner: mibienpanjoe
-- Design: docs/decisions/0024-notifications-in-the-site.md. Forward-only: no Down section.
-- +goose Up
CREATE TABLE notifications (
  id       uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id  uuid        NOT NULL,
  kind     text        NOT NULL,
  place_id uuid        NOT NULL,                     -- a question, answer, need, application, channel or project: no FK
  first_at timestamptz NOT NULL DEFAULT now(),
  last_at  timestamptz NOT NULL DEFAULT now(),
  read_at  timestamptz,
  CONSTRAINT notifications_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT notifications_kind_ck CHECK (kind IN ('answer','answer_accepted','application_received','application_accepted','project_message','followed_need')),
  CONSTRAINT notifications_span_ck CHECK (first_at <= last_at)
);
CREATE UNIQUE INDEX notifications_unread_uq ON notifications (user_id, kind, place_id) WHERE read_at IS NULL;
CREATE INDEX notifications_list_idx ON notifications (user_id, last_at DESC, id DESC);

CREATE TABLE notification_mutes (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id    uuid        NOT NULL,
  kind       text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_mutes_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT notification_mutes_once_uq UNIQUE (user_id, kind),
  CONSTRAINT notification_mutes_kind_ck CHECK (kind IN ('answer','answer_accepted','application_received','application_accepted','project_message','followed_need'))
);

-- What a notification is worth now: its title and its number are read from the content, under the read rules of today.
-- A row whose content is gone, hidden or closed to the person is not here.
CREATE VIEW visible_notifications AS
SELECT n.id, n.user_id, n.kind, n.last_at, n.read_at, s.title, s.question_id, s.project_id, s.channel_id, s.events
FROM notifications n
CROSS JOIN LATERAL (
  SELECT q.title, q.id AS question_id, NULL::uuid AS project_id, NULL::uuid AS channel_id,
         (SELECT count(*) FROM answers a WHERE a.question_id = q.id AND a.status = 'published' AND a.author_id <> n.user_id
            AND a.created_at BETWEEN n.first_at AND n.last_at) AS events
  FROM questions q
  WHERE n.kind = 'answer' AND q.id = n.place_id AND q.status = 'published' AND q.author_id = n.user_id
  UNION ALL
  SELECT q.title, q.id, NULL, NULL, 1
  FROM answers a JOIN questions q ON q.id = a.question_id AND q.status = 'published' AND q.accepted_answer_id = a.id
  WHERE n.kind = 'answer_accepted' AND a.id = n.place_id AND a.status = 'published' AND a.author_id = n.user_id
  UNION ALL
  -- An application reopened after a withdrawal keeps its created_at: updated_at is when it was last sent.
  SELECT c.title, NULL, p.id, NULL,
         (SELECT count(*) FROM applications a WHERE a.contribution_need_id = c.id AND a.status = 'pending'
            AND a.updated_at BETWEEN n.first_at AND n.last_at)
  FROM contribution_needs c JOIN projects p ON p.id = c.project_id AND p.status = 'published' AND p.owner_id = n.user_id
  WHERE n.kind = 'application_received' AND c.id = n.place_id
  UNION ALL
  SELECT c.title, NULL, p.id, NULL, 1
  FROM applications a JOIN contribution_needs c ON c.id = a.contribution_need_id
       JOIN projects p ON p.id = c.project_id AND p.status = 'published' AND p.visibility = 'public'
  WHERE n.kind = 'application_accepted' AND a.id = n.place_id AND a.status = 'accepted' AND a.user_id = n.user_id
  UNION ALL
  SELECT p.name, NULL, p.id, h.id,
         (SELECT count(*) FROM channel_messages m WHERE m.channel_id = h.id AND m.removed_at IS NULL AND m.hidden_at IS NULL
            AND m.author_id <> n.user_id AND m.created_at BETWEEN n.first_at AND n.last_at)
  FROM project_channels h JOIN projects p ON p.id = h.project_id AND p.status = 'published'
  WHERE n.kind = 'project_message' AND h.id = n.place_id
    AND (p.owner_id = n.user_id OR (p.visibility = 'public'
         AND EXISTS (SELECT 1 FROM project_members t WHERE t.project_id = p.id AND t.user_id = n.user_id)))
  UNION ALL
  SELECT p.name, NULL, p.id, NULL,
         (SELECT count(*) FROM contribution_needs c WHERE c.project_id = p.id AND c.status = 'open'
            AND c.created_at BETWEEN n.first_at AND n.last_at)
  FROM projects p
  WHERE n.kind = 'followed_need' AND p.id = n.place_id AND p.status = 'published' AND p.visibility = 'public'
    AND EXISTS (SELECT 1 FROM follows f WHERE f.project_id = p.id AND f.follower_id = n.user_id)
) s
WHERE s.events > 0;
