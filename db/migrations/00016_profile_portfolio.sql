-- Migration: 00016_profile_portfolio
-- Purpose: Let a member put the link of their portfolio on their profile, with its own audience like the GitHub field.
-- Tables/indexes: profiles.portfolio_url text NULL and profiles.portfolio_visibility text NOT NULL DEFAULT public, named checks profiles_portfolio_url_ck and profiles_portfolio_visibility_ck. No new index: the link is neither searched nor filtered.
-- Lock risk: ACCESS EXCLUSIVE on profiles. A nullable column and a constant default do not rewrite the table. The checks then read the existing rows.
-- Data volume: two columns on profiles, a small table at P0. Milliseconds.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive. The previous image neither reads nor writes the two columns: its inserts take NULL and the default.
-- Restore plan: forward-only. Redeploy the previous image by digest (the columns stay unused), or restore the pre-migration pg_dump -Fc backup.
-- Owner: Y4NN77
-- Design: docs/spec-kit/DATABASE_DESIGN.md 3.2. Forward-only: no Down section.
-- +goose Up
ALTER TABLE profiles
  ADD COLUMN portfolio_url text,
  ADD COLUMN portfolio_visibility text NOT NULL DEFAULT 'public';

-- The server validates the host; the database only refuses what must never be stored, whatever wrote it.
ALTER TABLE profiles
  ADD CONSTRAINT profiles_portfolio_url_ck
  CHECK (portfolio_url IS NULL OR (char_length(portfolio_url) <= 300 AND portfolio_url ~ '^https://[^[:space:][:cntrl:]]+$')),
  ADD CONSTRAINT profiles_portfolio_visibility_ck
  CHECK (portfolio_visibility IN ('public', 'members', 'private'));
