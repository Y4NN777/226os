-- Migration: 00028_report_content
-- Purpose: Let a member report a question, an answer, an article or a project, in the queue that already holds messages, readings and setups (ADR-0021).
-- Tables/indexes: content_reports_target_type_ck also accepts question, answer, article and project; content_reports_quote_ck goes from 4000 to 60000 characters, so that the copy of the longest article is whole. No table, no index.
-- Lock risk: ACCESS EXCLUSIVE on content_reports while the two wider checks read the existing rows, small at P0.
-- Data volume: one copy per report, 60000 characters at most, removed 90 days after the report or 30 days after the decision.
-- Transaction: single transaction (goose default).
-- Compatibility window: additive. The previous image cannot write these kinds; its queue would show an open report on one of them as gone.
-- Restore plan: forward-only. Redeploy the previous image by digest; the wider checks can stay.
-- Owner: Y4NN777
-- Design: docs/decisions/0021-reporting-member-content.md. Forward-only: no Down section.
-- +goose Up
-- Wider than before, in one statement: no existing row can fail them and none is ever unchecked.
ALTER TABLE content_reports
  DROP CONSTRAINT content_reports_target_type_ck,
  ADD CONSTRAINT content_reports_target_type_ck CHECK (target_type IN
    ('message','reading','setup','question','answer','article','project')),
  DROP CONSTRAINT content_reports_quote_ck,
  ADD CONSTRAINT content_reports_quote_ck CHECK (char_length(quote) <= 60000);
