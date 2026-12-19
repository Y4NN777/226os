-- Migration: 00019_profile_private_defaults
-- Purpose: Nothing a new member writes about themselves is public before they choose it (owner rule, 2026-12-19): the country, languages, skills, biography, GitHub and portfolio fields of a new profile start as private.
-- Tables/indexes: profiles, column defaults of country_visibility, languages_visibility, skills_visibility, github_visibility, bio_visibility and portfolio_visibility. No index.
-- Lock risk: ACCESS EXCLUSIVE on profiles for a catalogue change only, no scan and no rewrite.
-- Data volume: no row is written. Existing members keep the audiences they have.
-- Transaction: single transaction (goose default).
-- Compatibility window: the previous image inserts profiles without these columns, so it gets the new defaults too. The profile page, the username and open_to_collab keep theirs: a byline needs the username, and nobody is listed in the directory before turning open_to_collab on.
-- Restore plan: forward-only. Redeploy the previous image by digest; a later migration can set another default.
-- Owner: Y4NN77
-- Design: docs/spec-kit/DATABASE_DESIGN.md 3.2. Forward-only: no Down section.
-- +goose Up
ALTER TABLE profiles
  ALTER COLUMN country_visibility SET DEFAULT 'private',
  ALTER COLUMN languages_visibility SET DEFAULT 'private',
  ALTER COLUMN skills_visibility SET DEFAULT 'private',
  ALTER COLUMN github_visibility SET DEFAULT 'private',
  ALTER COLUMN bio_visibility SET DEFAULT 'private',
  ALTER COLUMN portfolio_visibility SET DEFAULT 'private';
