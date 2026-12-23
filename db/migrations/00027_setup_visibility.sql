-- Migration: 00027_setup_visibility
-- Purpose: Let the author of a setup open it to everybody, whatever the visibility of their profile (ADR-0023).
-- Tables/indexes: setups gets visibility and one named check. No table, no index: it is only read with its row.
-- Lock risk: ACCESS EXCLUSIVE on setups: a constant default (no rewrite), then the check reads the rows, small at P0.
-- Data volume: no row is written. Every setup already published keeps following the profile of its author.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive. The previous image ignores the column: every setup follows the profile, which hides more, never less.
-- Restore plan: forward-only. Redeploy the previous image by digest; the column can stay.
-- Owner: Y4NN777
-- Design: docs/spec-kit/DATABASE_DESIGN.md, table of the migrations. Forward-only: no Down section.
-- +goose Up
ALTER TABLE setups
  ADD COLUMN visibility text NOT NULL DEFAULT 'profile',
  ADD CONSTRAINT setups_visibility_ck CHECK (visibility IN ('profile','everyone'));
