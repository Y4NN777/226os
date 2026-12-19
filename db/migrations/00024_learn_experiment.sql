-- Migration: 00024_learn_experiment
-- Purpose: A third kind of article, `experiment`: a protocol to try and measure, beside `article` (to understand) and `tutorial` (to build). The approved mockup of 2026-12-19 has the three.
-- Tables/indexes: learn_articles, learn_articles_kind_ck accepts one more value. No table, column or index.
-- Lock risk: ACCESS EXCLUSIVE on learn_articles while the wider check reads the existing rows, small at P0.
-- Data volume: no row is written.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive. The previous image never writes the value; it serves an article of this kind with a type its own contract does not list, so publish the first one after the new image is live.
-- Restore plan: forward-only. Redeploy the previous image by digest; the wider check can stay.
-- Owner: Y4NN777
-- Design: docs/spec-kit/DATABASE_DESIGN.md 3.6. Forward-only: no Down section.
-- +goose Up
-- In one statement: no existing row can fail the wider check and none is ever unchecked.
ALTER TABLE learn_articles
  DROP CONSTRAINT learn_articles_kind_ck,
  ADD CONSTRAINT learn_articles_kind_ck CHECK (kind IN ('article','tutorial','experiment'));
