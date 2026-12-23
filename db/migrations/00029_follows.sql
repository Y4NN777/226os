-- Migration: 00029_follows
-- Purpose: Let a member follow a project or a person, privately (issue #410).
-- Tables/indexes: CREATE TABLE follows (FKs to users and projects, one target per row, no duplicate, nobody follows themselves); follows_list_idx for the list, follows_project_idx for the number shown on a project, follows_person_idx for the erasure.
-- Lock risk: a new table; the FKs take a short SHARE ROW EXCLUSIVE lock on users and projects, no row is rewritten.
-- Data volume: empty at first; one row per member and followed item.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive; the previous image never reads this table. An account it erases keeps its follows, which hold no text: redeploy forward rather than run it for long.
-- Restore plan: forward-only. Restore the pre-migration pg_dump -Fc backup or redeploy the previous image by digest.
-- Owner: mibienpanjoe
-- Design: docs/spec-kit/DATABASE_DESIGN.md. Forward-only: no Down section.
-- +goose Up
CREATE TABLE follows (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  follower_id uuid        NOT NULL,
  project_id  uuid,
  person_id   uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT follows_follower_fk FOREIGN KEY (follower_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT follows_project_fk FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE RESTRICT,
  CONSTRAINT follows_person_fk FOREIGN KEY (person_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT follows_project_uq UNIQUE (follower_id, project_id),
  CONSTRAINT follows_person_uq UNIQUE (follower_id, person_id),
  CONSTRAINT follows_target_ck CHECK (num_nonnulls(project_id, person_id) = 1),
  CONSTRAINT follows_self_ck CHECK (person_id <> follower_id)
);
CREATE INDEX follows_list_idx ON follows (follower_id, created_at DESC, id DESC);
CREATE INDEX follows_project_idx ON follows (project_id) WHERE project_id IS NOT NULL;
CREATE INDEX follows_person_idx ON follows (person_id) WHERE person_id IS NOT NULL;
