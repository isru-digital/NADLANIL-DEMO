-- 22.12.2026: the early sign-up of the community ("מתווכים לעסקאות"): brokers who leave their details before the
-- community opens. Only adds: no table or column is dropped or changed. A table of its own, kept apart from the
-- office's "leads" and from "members": a row here is not a request to join and not a lead of the office.
-- Local:  npx wrangler d1 execute nadlanup-db --local --file migrations/0004-community-waitlist.sql
-- Live (only with Itzik's yes): the same with --remote instead of --local.
CREATE TABLE IF NOT EXISTS community_waitlist (
  id              TEXT PRIMARY KEY,               -- 16 hex characters
  full_name       TEXT NOT NULL,
  license_no      TEXT NOT NULL,                  -- digits only
  license_status  TEXT NOT NULL DEFAULT 'pending_check', -- 'verified' | 'not_found' | 'pending_check' (the registry did not answer)
  phone           TEXT NOT NULL,                  -- an Israeli mobile, kept as 05XXXXXXXX
  email           TEXT NOT NULL,                  -- small letters
  cities_json     TEXT NOT NULL DEFAULT '[]',     -- a JSON list of city names, at least one
  consent_privacy INTEGER NOT NULL DEFAULT 0,     -- 1: agreed to the privacy terms (a sign-up without it is refused)
  utm_source      TEXT NOT NULL DEFAULT '',
  utm_medium      TEXT NOT NULL DEFAULT '',
  utm_campaign    TEXT NOT NULL DEFAULT '',
  utm_content     TEXT NOT NULL DEFAULT '',
  fbclid          TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'verified', 'contacted', 'invited')),
  notes           TEXT NOT NULL DEFAULT '',       -- staff only
  updated_by      TEXT,                           -- the staff member who last changed the status or the note
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER
);
CREATE INDEX IF NOT EXISTS community_waitlist_created ON community_waitlist (created_at);
CREATE INDEX IF NOT EXISTS community_waitlist_status ON community_waitlist (status, created_at);
-- one sign-up per address and per phone
CREATE UNIQUE INDEX IF NOT EXISTS community_waitlist_email ON community_waitlist (email);
CREATE UNIQUE INDEX IF NOT EXISTS community_waitlist_phone ON community_waitlist (phone);
