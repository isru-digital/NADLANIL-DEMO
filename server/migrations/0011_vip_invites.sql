-- Prompt 110: a VIP invitation to the MVP, sent by staff from a card of the early sign-up.
-- One new table, two columns on `community_waitlist` and two on `members`. It only adds: no row is deleted and no
-- value that is there today changes. Nothing of the office (`leads`) is touched.

-- an invitation: the secret of its link is never kept, only its SHA-256
CREATE TABLE IF NOT EXISTS community_vip_invites (
  id          TEXT PRIMARY KEY,            -- 16 hex characters
  waitlist_id TEXT NOT NULL,               -- the sign-up that was invited
  token_hash  TEXT NOT NULL,               -- SHA-256 of the link's secret
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,            -- 14 days after it was made
  used_at     INTEGER,                     -- the broker came in with it
  revoked_at  INTEGER,                     -- a newer invitation took its place
  sent_by     TEXT NOT NULL DEFAULT '',    -- the e-mail address of the staff member who sent it
  send_count  INTEGER NOT NULL DEFAULT 1   -- which sending this is for that sign-up: 1, 2, 3...
);
CREATE UNIQUE INDEX IF NOT EXISTS community_vip_invites_hash ON community_vip_invites (token_hash);
CREATE INDEX IF NOT EXISTS community_vip_invites_waitlist ON community_vip_invites (waitlist_id, created_at);

-- the sign-up, once its broker is in the community: who they are there, and since when
ALTER TABLE community_waitlist ADD COLUMN member_id TEXT;       -- members.id, or NULL
ALTER TABLE community_waitlist ADD COLUMN onboarded_at INTEGER; -- when the invitation was used, or NULL

-- the terms a broker agreed to, and when
ALTER TABLE members ADD COLUMN terms_version TEXT;        -- for example 'draft-2026-12-23', or NULL
ALTER TABLE members ADD COLUMN terms_accepted_at INTEGER; -- or NULL
