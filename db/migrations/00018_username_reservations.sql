-- Migration: 00018_username_reservations
-- Purpose: Keep the username of an erased account out of reach for one year (ADR-0019, owner decision of 2026-12-19), without keeping the name or who had it.
-- Tables/indexes: CREATE TABLE username_reservations (name_hash bytea PRIMARY KEY, expires_at timestamptz); index username_reservations_expires_idx.
-- Lock risk: none (a new table that references nothing).
-- Data volume: one small row per erased account, removed after a year by the erasure job.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive. The previous image never reads the table: during a rollback a reserved name could be taken again.
-- Restore plan: forward-only. Redeploy the previous image by digest, or restore the pre-migration pg_dump -Fc backup.
-- Owner: Y4NN77
-- Design: docs/decisions/0019-account-deletion-and-data-download.md. Forward-only: no Down section.
-- +goose Up
CREATE TABLE username_reservations (
  name_hash  bytea PRIMARY KEY,         -- HMAC of the username with a server key: the table does not list who left
  expires_at timestamptz NOT NULL,
  CONSTRAINT username_reservations_hash_ck CHECK (octet_length(name_hash) = 32)
);
CREATE INDEX username_reservations_expires_idx ON username_reservations (expires_at);
