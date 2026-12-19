-- Migration: 00023_content_reports
-- Purpose: Let a member report a channel message or a shared reading, and a moderator decide on it without reading anything else (ADR-0021).
-- Tables/indexes: CREATE TABLE content_reports with one row per reporter and item (content_reports_once_uq); content_reports_open_idx for the queue, content_reports_target_idx to close the reports of an item, content_reports_author_idx, content_reports_handled_by_idx and content_reports_texts_idx for the erasure and the removal of old texts. channel_messages.hidden_at: hidden by a moderator. audit_log_target_type_ck also accepts message.
-- Lock risk: a new table; its foreign keys take a short SHARE ROW EXCLUSIVE lock on users. ACCESS EXCLUSIVE on channel_messages for a nullable column without default (no rewrite), and on audit_log while its wider check reads the existing rows, small at P0.
-- Data volume: at most 10 rows per member and per hour.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive. The previous image does not read hidden_at: after a rollback a message hidden by a moderator would show again.
-- Restore plan: forward-only. Restore the pre-migration pg_dump -Fc backup or redeploy the previous image by digest.
-- Owner: Y4NN777
-- Design: docs/decisions/0021-reporting-member-content.md. Forward-only: no Down section.
-- +goose Up
CREATE TABLE content_reports (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  target_type text        NOT NULL,
  target_id   uuid        NOT NULL,                  -- no foreign key: a member may delete a reading that was reported
  author_id   uuid        NOT NULL,                  -- who wrote the item; for the erasure, never shown
  reporter_id uuid        NOT NULL,                  -- never shown to anybody
  reason      text        NOT NULL,
  comment     text,                                  -- the reporter's sentence; removed with the copy
  quote       text,                                  -- the item as it was when reported; removed after a while
  status      text        NOT NULL DEFAULT 'open',   -- upheld: the item was hidden
  handled_by  uuid,
  handled_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT content_reports_author_fk FOREIGN KEY (author_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT content_reports_reporter_fk FOREIGN KEY (reporter_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT content_reports_handled_by_fk FOREIGN KEY (handled_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT content_reports_once_uq UNIQUE (reporter_id, target_type, target_id),
  CONSTRAINT content_reports_own_ck CHECK (reporter_id <> author_id),
  CONSTRAINT content_reports_target_type_ck CHECK (target_type IN ('message','reading')),
  CONSTRAINT content_reports_reason_ck CHECK (reason IN ('spam','harassment','private_data','dangerous','other')),
  CONSTRAINT content_reports_comment_ck CHECK (char_length(comment) BETWEEN 1 AND 500),
  CONSTRAINT content_reports_quote_ck CHECK (char_length(quote) <= 4000),
  CONSTRAINT content_reports_status_ck CHECK (status IN ('open','upheld','dismissed')),
  CONSTRAINT content_reports_handled_ck CHECK ((status = 'open') = (handled_at IS NULL) AND (handled_at IS NULL) = (handled_by IS NULL))
);
CREATE INDEX content_reports_open_idx ON content_reports (created_at, id) WHERE status = 'open';
CREATE INDEX content_reports_target_idx ON content_reports (target_type, target_id);
CREATE INDEX content_reports_author_idx ON content_reports (author_id);
CREATE INDEX content_reports_handled_by_idx ON content_reports (handled_by) WHERE handled_by IS NOT NULL;
CREATE INDEX content_reports_texts_idx ON content_reports (created_at) WHERE quote IS NOT NULL OR comment IS NOT NULL;

-- Apart from removed_at, which says that the author or the project owner took the message away.
ALTER TABLE channel_messages ADD COLUMN hidden_at timestamptz;

-- Wider than before, in one statement: no existing row can fail it and none is ever unchecked.
ALTER TABLE audit_log
  DROP CONSTRAINT audit_log_target_type_ck,
  ADD CONSTRAINT audit_log_target_type_ck CHECK (target_type IS NULL OR target_type IN
    ('user','question','answer','resource','provider','project','contribution_need','application','article','series','lesson','relation','report','session','reading','message'));
