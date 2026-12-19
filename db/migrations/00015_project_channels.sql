-- Migration: 00015_project_channels
-- Purpose: Give a project a team and channels (ADR-0017): members who joined through an accepted application, channels with an audience chosen by the owner, and their messages. Existing projects and needs receive their default channels, and every accepted application its membership.
-- Tables/indexes: CREATE TABLE project_members, project_channels, channel_messages; indexes project_members_user_idx, project_members_need_idx, project_channels_single_uq (one announcements and one discussion channel per project), project_channels_need_uq, project_channels_name_uq, project_channels_created_by_idx, channel_messages_page_idx, channel_messages_author_idx, channel_messages_removed_by_idx.
-- Lock risk: new tables only; their foreign keys take a short SHARE ROW EXCLUSIVE lock on projects, users and contribution_needs.
-- Data volume: backfill of two channels per project, one per need and one member per accepted application; a few hundred rows at the MVP, milliseconds.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive. The previous image never reads these tables; a project or a need it creates after this migration has no default channel until the new image creates a need or a channel there, which fills the missing ones.
-- Restore plan: forward-only. Restore the pre-migration pg_dump -Fc backup or redeploy the previous image by digest.
-- Owner: Y4NN77
-- Design: docs/decisions/0017-project-teams-channels-audiences.md. Forward-only: no Down section.
-- +goose Up
CREATE TABLE project_members (
  project_id uuid NOT NULL,
  user_id    uuid NOT NULL,
  need_id    uuid,                                  -- the need the person was accepted for
  listed     boolean NOT NULL DEFAULT true,         -- the member's own choice: shown outside the team
  joined_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_members_pk PRIMARY KEY (project_id, user_id),
  CONSTRAINT project_members_project_fk FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE RESTRICT,
  CONSTRAINT project_members_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT project_members_need_fk FOREIGN KEY (need_id) REFERENCES contribution_needs (id) ON DELETE SET NULL
);
CREATE INDEX project_members_user_idx ON project_members (user_id, project_id);
CREATE INDEX project_members_need_idx ON project_members (need_id) WHERE need_id IS NOT NULL;

CREATE TABLE project_channels (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  project_id  uuid NOT NULL,
  kind        text NOT NULL,
  need_id     uuid,
  name        text,                                 -- custom channels only; the other names are interface copy
  audience    text NOT NULL DEFAULT 'members',
  created_by  uuid NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT project_channels_project_fk FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE RESTRICT,
  CONSTRAINT project_channels_need_fk FOREIGN KEY (need_id) REFERENCES contribution_needs (id) ON DELETE RESTRICT,
  CONSTRAINT project_channels_created_by_fk FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT project_channels_kind_ck CHECK (kind IN ('announcements','discussion','need','custom')),
  CONSTRAINT project_channels_audience_ck CHECK (audience IN ('public','members','team')),
  CONSTRAINT project_channels_need_ck CHECK ((kind = 'need') = (need_id IS NOT NULL)),
  CONSTRAINT project_channels_name_ck CHECK ((kind = 'custom') = (name IS NOT NULL) AND (name IS NULL OR char_length(name) BETWEEN 2 AND 40))
);
CREATE UNIQUE INDEX project_channels_single_uq ON project_channels (project_id, kind) WHERE kind IN ('announcements','discussion');
CREATE UNIQUE INDEX project_channels_need_uq ON project_channels (need_id) WHERE need_id IS NOT NULL;
CREATE UNIQUE INDEX project_channels_name_uq ON project_channels (project_id, lower(name)) WHERE kind = 'custom' AND archived_at IS NULL;
CREATE INDEX project_channels_created_by_idx ON project_channels (created_by);

CREATE TABLE channel_messages (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  channel_id uuid NOT NULL,
  author_id  uuid NOT NULL,
  body_md    text,                                  -- erased when the author removes the message
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by uuid,
  CONSTRAINT channel_messages_channel_fk FOREIGN KEY (channel_id) REFERENCES project_channels (id) ON DELETE RESTRICT,
  CONSTRAINT channel_messages_author_fk FOREIGN KEY (author_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT channel_messages_removed_by_fk FOREIGN KEY (removed_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT channel_messages_body_ck CHECK (body_md IS NULL OR char_length(body_md) BETWEEN 1 AND 4000),
  CONSTRAINT channel_messages_erased_ck CHECK (body_md IS NOT NULL OR removed_at IS NOT NULL),
  CONSTRAINT channel_messages_removed_ck CHECK ((removed_at IS NULL) = (removed_by IS NULL))
);
CREATE INDEX channel_messages_page_idx ON channel_messages (channel_id, created_at DESC, id DESC) WHERE removed_at IS NULL;
CREATE INDEX channel_messages_author_idx ON channel_messages (author_id);
CREATE INDEX channel_messages_removed_by_idx ON channel_messages (removed_by) WHERE removed_by IS NOT NULL;

INSERT INTO project_channels (project_id, kind, audience, created_by)
SELECT p.id, k.kind, k.audience, p.owner_id
FROM projects p CROSS JOIN (VALUES ('announcements', 'public'), ('discussion', 'members')) AS k (kind, audience);

INSERT INTO project_channels (project_id, kind, need_id, audience, created_by)
SELECT n.project_id, 'need', n.id, 'members', n.created_by FROM contribution_needs n;

INSERT INTO project_members (project_id, user_id, need_id, joined_at)
SELECT DISTINCT ON (n.project_id, a.user_id) n.project_id, a.user_id, n.id, a.decided_at
FROM applications a JOIN contribution_needs n ON n.id = a.contribution_need_id
WHERE a.status = 'accepted'
ORDER BY n.project_id, a.user_id, a.decided_at;
