-- Migration: 00017_account_closing
-- Purpose: Let an account wait for its erasure (ADR-0019): a closing state with its date, and one view that every byline reads, which shows no name for an account that is closing or deleted.
-- Tables/indexes: users.erase_after timestamptz NULL; users_status_ck accepts closing, new users_closing_ck; partial index users_erase_after_idx; CREATE VIEW bylines over profiles and users.
-- Lock risk: ACCESS EXCLUSIVE on users for the column and the two checks, which read the existing rows; the index takes a SHARE lock. A small table at P0.
-- Data volume: no row is written; the partial index is empty.
-- Transaction: single transaction (goose default). users_status_ck is replaced by a wider check in the same statement, so no row is ever unchecked.
-- Compatibility window: additive. The previous image never writes closing, and treats any status other than active as signed out and hidden.
-- Restore plan: forward-only. Redeploy the previous image by digest, or restore the pre-migration pg_dump -Fc backup.
-- Owner: Y4NN77
-- Design: docs/decisions/0019-account-deletion-and-data-download.md. Forward-only: no Down section.
-- +goose Up
ALTER TABLE users
  ADD COLUMN erase_after timestamptz,
  DROP CONSTRAINT users_status_ck,
  ADD CONSTRAINT users_status_ck CHECK (status IN ('active','suspended','closing','deleted')),
  ADD CONSTRAINT users_closing_ck CHECK ((status = 'closing') = (erase_after IS NOT NULL));
CREATE INDEX users_erase_after_idx ON users (erase_after) WHERE status = 'closing';

-- Who a text is signed by. 'deleted-account' cannot be a real username: sign-up refuses the deleted- prefix.
CREATE VIEW bylines AS
SELECT p.user_id,
       CASE WHEN u.status IN ('closing','deleted') THEN 'deleted-account' ELSE p.username END::text AS username,
       CASE WHEN u.status IN ('closing','deleted') THEN 'Membre supprimé' ELSE p.display_name END::text AS display_name,
       CASE WHEN u.status IN ('closing','deleted') THEN 'private' ELSE p.profile_visibility END::text AS profile_visibility,
       p.country_visibility,
       p.country_code
FROM profiles p
JOIN users u ON u.id = p.user_id;
