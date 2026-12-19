-- Migration: 00025_setups
-- Purpose: Let a member publish how they work: agents, skills, rules and steps, with the text files they choose or the address of a public repository (ADR-0023). Nothing is opened, installed or run by the server.
-- Tables/indexes: CREATE TABLE setups (FK to users, named checks that mirror the contract, repository generated from the address) and setup_files (FK to setups, one row per text file). setups_page_idx, setups_repository_idx for the lists, setups_author_idx for a profile, the export and the erasure. content_reports_target_type_ck and audit_log_target_type_ck also accept setup.
-- Lock risk: new tables; the FK takes a short SHARE ROW EXCLUSIVE lock on users, no row is rewritten. ACCESS EXCLUSIVE on content_reports and audit_log while their wider checks read the existing rows, small at P0.
-- Data volume: at most 10 setups per member, each with at most 300 files and 2 MB.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive; the previous image never reads these tables. Its erasure does not delete setups: keep account deletion off while it runs after a rollback.
-- Restore plan: forward-only. Restore the pre-migration pg_dump -Fc backup or redeploy the previous image by digest.
-- Owner: Y4NN777
-- Design: docs/decisions/0023-how-a-member-works.md. Forward-only: no Down section.
-- +goose Up
CREATE TABLE setups (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  author_id   uuid        NOT NULL,
  title       text        NOT NULL,
  summary     text        NOT NULL,
  professions text[]      NOT NULL,
  tools       text[]      NOT NULL,
  steps       text[]      NOT NULL DEFAULT '{}',
  lesson      text,                                     -- what broke, in the member's words
  source      text        NOT NULL,
  github_url  text,                                     -- shown as a link, never opened by the server
  repository  text        GENERATED ALWAYS AS (lower(substring(github_url FROM '^https://github\.com/([^/]+/[^/]+)'))) STORED,
  file_count  integer     NOT NULL,
  file_bytes  integer     NOT NULL,
  status      text        NOT NULL DEFAULT 'published', -- removed: hidden by a moderator
  created_at  timestamptz NOT NULL DEFAULT now(),
  removed_at  timestamptz,
  CONSTRAINT setups_author_fk FOREIGN KEY (author_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT setups_title_ck CHECK (char_length(title) BETWEEN 12 AND 90),
  CONSTRAINT setups_summary_ck CHECK (char_length(summary) BETWEEN 15 AND 180),
  CONSTRAINT setups_professions_ck CHECK (cardinality(professions) BETWEEN 1 AND 3
    AND professions <@ ARRAY['ai','data','blockchain','web','mobile','embedded','security','infrastructure']),
  -- One item per line: the count and the length of each are checked together, and an item never holds a line break.
  CONSTRAINT setups_tools_ck CHECK (array_position(tools, NULL) IS NULL
    AND array_to_string(tools, E'\n') ~ E'^[^\n]{1,40}(\n[^\n]{1,40}){0,3}$'),
  CONSTRAINT setups_steps_ck CHECK (array_position(steps, NULL) IS NULL
    AND (cardinality(steps) = 0 OR array_to_string(steps, E'\n') ~ E'^[^\n]{1,200}(\n[^\n]{1,200}){0,7}$')),
  CONSTRAINT setups_lesson_ck CHECK (char_length(lesson) BETWEEN 1 AND 200),
  CONSTRAINT setups_github_url_ck CHECK (char_length(github_url) <= 500
    AND github_url ~ '^https://github\.com/[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}(/tree(/[A-Za-z0-9._-]+)+)?$'),
  CONSTRAINT setups_source_ck CHECK (CASE source
    WHEN 'github' THEN github_url IS NOT NULL AND file_count = 0
    WHEN 'files' THEN file_count BETWEEN 1 AND 300
    WHEN 'text' THEN file_count = 1 OR (file_count = 0 AND cardinality(steps) >= 2)
    ELSE false END),
  CONSTRAINT setups_file_bytes_ck CHECK (file_bytes BETWEEN 0 AND 2000000),
  CONSTRAINT setups_status_ck CHECK (status IN ('published','removed')),
  CONSTRAINT setups_removed_ck CHECK ((status = 'removed') = (removed_at IS NOT NULL))
);
CREATE INDEX setups_page_idx ON setups (created_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX setups_repository_idx ON setups (repository, created_at DESC, id DESC) WHERE status = 'published' AND repository IS NOT NULL;
CREATE INDEX setups_author_idx ON setups (author_id, created_at DESC, id DESC);

CREATE TABLE setup_files (
  setup_id uuid    NOT NULL,
  position integer NOT NULL,                            -- the order the member gave
  path     text    NOT NULL,
  kind     text    NOT NULL,                            -- computed by the server from the path
  content  text    NOT NULL,                            -- inert text
  CONSTRAINT setup_files_pk PRIMARY KEY (setup_id, position),
  CONSTRAINT setup_files_setup_fk FOREIGN KEY (setup_id) REFERENCES setups (id) ON DELETE CASCADE,
  CONSTRAINT setup_files_path_uq UNIQUE (setup_id, path),
  CONSTRAINT setup_files_position_ck CHECK (position BETWEEN 1 AND 300),
  CONSTRAINT setup_files_path_ck CHECK (char_length(path) BETWEEN 1 AND 240
    AND path !~ '(^|/)\.{0,2}(/|$)' AND path !~ '[[:cntrl:]\\]'),
  CONSTRAINT setup_files_kind_ck CHECK (kind IN ('agents','skills','rules','hooks','mcp','commands','other')),
  CONSTRAINT setup_files_content_ck CHECK (octet_length(content) <= 200000)
);

-- Wider than before, in one statement each: no existing row can fail them and none is ever unchecked.
ALTER TABLE content_reports
  DROP CONSTRAINT content_reports_target_type_ck,
  ADD CONSTRAINT content_reports_target_type_ck CHECK (target_type IN ('message','reading','setup'));
ALTER TABLE audit_log
  DROP CONSTRAINT audit_log_target_type_ck,
  ADD CONSTRAINT audit_log_target_type_ck CHECK (target_type IS NULL OR target_type IN
    ('user','question','answer','resource','provider','project','contribution_need','application','article','series','lesson','relation','report','session','reading','message','setup'));
