-- Migration: 00021_shared_readings
-- Purpose: Let a member recommend a page published elsewhere, in their own words (ADR-0020 part B, « Lectures partagées »). The address is never opened by the server.
-- Tables/indexes: CREATE TABLE shared_readings (FK to users, url UNIQUE, named checks on every text); shared_readings_page_idx and shared_readings_theme_idx for the lists, shared_readings_member_idx for the daily limit, the export and the erasure. audit_log_target_type_ck also accepts reading, so that a moderator can hide one.
-- Lock risk: a new table; the FK takes a short SHARE ROW EXCLUSIVE lock on users, no row is rewritten. ACCESS EXCLUSIVE on audit_log while its wider check reads the existing rows, small at P0.
-- Data volume: at most 5 rows per member and per day.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive; the previous image never reads this table.
-- Restore plan: forward-only. Restore the pre-migration pg_dump -Fc backup or redeploy the previous image by digest.
-- Owner: Y4NN777
-- Design: docs/decisions/0020-industry-feed.md. Forward-only: no Down section.
-- +goose Up
CREATE TABLE shared_readings (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  member_id  uuid        NOT NULL,
  url        text        NOT NULL,
  title      text        NOT NULL,                     -- typed by the member, never read from the page
  reason     text        NOT NULL,                     -- why it is worth reading, in their words
  language   text        NOT NULL,
  theme      text        NOT NULL,
  status     text        NOT NULL DEFAULT 'published', -- removed: hidden by a moderator
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  CONSTRAINT shared_readings_member_fk FOREIGN KEY (member_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT shared_readings_url_uq UNIQUE (url),
  CONSTRAINT shared_readings_url_ck CHECK (char_length(url) <= 500 AND url ~ '^https://[^[:space:][:cntrl:]]+$'),
  CONSTRAINT shared_readings_title_ck CHECK (char_length(title) BETWEEN 3 AND 150),
  CONSTRAINT shared_readings_reason_ck CHECK (char_length(reason) BETWEEN 20 AND 280),
  CONSTRAINT shared_readings_language_ck CHECK (language IN ('fr','en')),
  CONSTRAINT shared_readings_theme_ck CHECK (theme IN ('africa','ai','data','web','mobile','embedded','blockchain','security','infrastructure','open-source','tools')),
  CONSTRAINT shared_readings_status_ck CHECK (status IN ('published','removed')),
  CONSTRAINT shared_readings_removed_ck CHECK ((status = 'removed') = (removed_at IS NOT NULL))
);
CREATE INDEX shared_readings_page_idx ON shared_readings (created_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX shared_readings_theme_idx ON shared_readings (theme, created_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX shared_readings_member_idx ON shared_readings (member_id, created_at);

-- Wider than before, in one statement: no existing row can fail it and none is ever unchecked.
ALTER TABLE audit_log
  DROP CONSTRAINT audit_log_target_type_ck,
  ADD CONSTRAINT audit_log_target_type_ck CHECK (target_type IS NULL OR target_type IN
    ('user','question','answer','resource','provider','project','contribution_need','application','article','series','lesson','relation','report','session','reading'));
