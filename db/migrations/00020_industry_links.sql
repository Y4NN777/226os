-- Migration: 00020_industry_links
-- Purpose: Keep the titles and addresses of recent posts of a fixed list of openly licensed feeds (ADR-0020, « À suivre »), and when each feed was last read. No text, image or author is stored, and nobody who reads or opens a link.
-- Tables/indexes: CREATE TABLE industry_links (url UNIQUE, checks on url, title and source) with industry_links_recent_idx (published_at DESC, id DESC) for the list and industry_links_source_idx (source, published_at) for the refresh; CREATE TABLE industry_sources (source PRIMARY KEY, validators of the last answer).
-- Lock risk: none on existing tables, two new tables.
-- Data volume: at most a few hundred links per source over 90 days (19 sources, 20 links read each time); a refreshable cache.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive; the previous image never reads these tables, and the new one lists nothing while INDUSTRY_FEED is off.
-- Restore plan: forward-only. Restore the pre-migration pg_dump -Fc backup or redeploy the previous image by digest; both tables can be emptied at any time, the next refresh fills them again.
-- Owner: Y4NN777
-- Design: docs/decisions/0020-industry-feed.md. Forward-only: no Down section.
-- +goose Up
CREATE TABLE industry_links (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  url          text        NOT NULL,
  title        text        NOT NULL,
  source       text        NOT NULL, -- key of the list in the code, not of a table
  published_at timestamptz NOT NULL,
  CONSTRAINT industry_links_url_uq UNIQUE (url),
  CONSTRAINT industry_links_url_ck CHECK (url ~ '^https://' AND char_length(url) <= 500),
  CONSTRAINT industry_links_title_ck CHECK (char_length(title) BETWEEN 1 AND 200),
  CONSTRAINT industry_links_source_ck CHECK (source ~ '^[a-z][a-z0-9-]{1,39}$')
);
CREATE INDEX industry_links_recent_idx ON industry_links (published_at DESC, id DESC);
CREATE INDEX industry_links_source_idx ON industry_links (source, published_at);

CREATE TABLE industry_sources (
  source        text        NOT NULL,
  tried_at      timestamptz NOT NULL,
  etag          text        NOT NULL DEFAULT '',
  last_modified text        NOT NULL DEFAULT '',
  CONSTRAINT industry_sources_pkey PRIMARY KEY (source),
  CONSTRAINT industry_sources_source_ck CHECK (source ~ '^[a-z][a-z0-9-]{1,39}$'),
  CONSTRAINT industry_sources_etag_ck CHECK (char_length(etag) <= 200),
  CONSTRAINT industry_sources_last_modified_ck CHECK (char_length(last_modified) <= 200)
);
