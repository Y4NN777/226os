-- Migration: 00026_covers
-- Purpose: Let the author of a project, an article or a setup choose its cover: which cloth, and the family of subjects that colours it. Without a choice the page weaves the cloth from the title and the subjects, as before.
-- Tables/indexes: projects, learn_articles and setups each get cover_variant and cover_family, both nullable, and one named check. No table, no index: a cover is only read with its row.
-- Lock risk: ACCESS EXCLUSIVE on the three tables, one after the other: nullable columns without default (no rewrite), then the check reads the rows, small at P0.
-- Data volume: no row is written.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive. The previous image never reads or writes the columns and draws every cover from the title.
-- Restore plan: forward-only. Redeploy the previous image by digest; the columns can stay.
-- Owner: Y4NN777
-- Design: docs/spec-kit/DATABASE_DESIGN.md, table of the migrations. Forward-only: no Down section.
-- +goose Up
-- Both empty is no choice. A family alone means nothing: it colours a cloth, and the first one is number 0.
ALTER TABLE projects
  ADD COLUMN cover_variant smallint,
  ADD COLUMN cover_family text,
  ADD CONSTRAINT projects_cover_ck CHECK (
    (cover_variant IS NULL OR cover_variant BETWEEN 0 AND 999)
    AND (cover_family IS NULL OR (cover_variant IS NOT NULL AND cover_family IN
      ('payment','messaging','maps','api','security','code','agents','field','data','blockchain','devices','infrastructure'))));
ALTER TABLE learn_articles
  ADD COLUMN cover_variant smallint,
  ADD COLUMN cover_family text,
  ADD CONSTRAINT learn_articles_cover_ck CHECK (
    (cover_variant IS NULL OR cover_variant BETWEEN 0 AND 999)
    AND (cover_family IS NULL OR (cover_variant IS NOT NULL AND cover_family IN
      ('payment','messaging','maps','api','security','code','agents','field','data','blockchain','devices','infrastructure'))));
ALTER TABLE setups
  ADD COLUMN cover_variant smallint,
  ADD COLUMN cover_family text,
  ADD CONSTRAINT setups_cover_ck CHECK (
    (cover_variant IS NULL OR cover_variant BETWEEN 0 AND 999)
    AND (cover_family IS NULL OR (cover_variant IS NOT NULL AND cover_family IN
      ('payment','messaging','maps','api','security','code','agents','field','data','blockchain','devices','infrastructure'))));
