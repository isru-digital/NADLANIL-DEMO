-- Prompt 104: brokers of the early sign-up invite colleagues. Everything stays in the community's own tables:
-- nothing here reads or writes "leads" (the office's leads) or "members".
-- Run once (SQLite has no "ADD COLUMN IF NOT EXISTS"). No existing value changes: the new columns start empty
-- or at 0, and then every row that is already there gets a link of its own and a token for "להסרה מעדכונים".
-- SQLite does not take UNIQUE inside ADD COLUMN, so the two unique indexes are made apart, at the end.
ALTER TABLE community_waitlist ADD COLUMN referral_code TEXT;                     -- the broker's own link: /kehila/early?ref=<code>
ALTER TABLE community_waitlist ADD COLUMN referred_by_code TEXT;                  -- the code of the broker who brought this one, or NULL
ALTER TABLE community_waitlist ADD COLUMN referral_count INTEGER DEFAULT 0;       -- how many signed up through this broker
ALTER TABLE community_waitlist ADD COLUMN priority_launch_month INTEGER DEFAULT 0; -- 1: brought three, first month of priority
ALTER TABLE community_waitlist ADD COLUMN marketing_opt_out INTEGER DEFAULT 0;    -- 1: asked for no more updates by e-mail
ALTER TABLE community_waitlist ADD COLUMN unsubscribe_token TEXT;                 -- the secret of the "להסרה מעדכונים" link

-- the rows that are already there (randomblob is drawn again for every row)
UPDATE community_waitlist SET referral_code = lower(hex(randomblob(5))) WHERE referral_code IS NULL;
UPDATE community_waitlist SET unsubscribe_token = lower(hex(randomblob(16))) WHERE unsubscribe_token IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS community_waitlist_referral_code ON community_waitlist (referral_code) WHERE referral_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS community_waitlist_unsubscribe ON community_waitlist (unsubscribe_token) WHERE unsubscribe_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS community_waitlist_referred_by ON community_waitlist (referred_by_code);

-- the friend a broker wrote down in "הזמנת חבר" (a name, a mobile, an e-mail), so that the friend counts even with
-- no ?ref= in the address. Nothing is ever sent to that phone or address from the server: staff only
CREATE TABLE IF NOT EXISTS community_waitlist_invites (
  id                      TEXT PRIMARY KEY,   -- 16 hex characters
  inviter_waitlist_id     TEXT NOT NULL,      -- community_waitlist.id of the broker who invited
  inviter_code            TEXT NOT NULL,      -- that broker's referral_code
  friend_name             TEXT NOT NULL DEFAULT '',
  friend_phone_normalized TEXT NOT NULL,      -- an Israeli mobile, kept as 05XXXXXXXX
  friend_email_normalized TEXT NOT NULL DEFAULT '', -- small letters
  created_at              INTEGER NOT NULL,
  converted_waitlist_id   TEXT                -- community_waitlist.id of the friend once signed up, else NULL
);
CREATE INDEX IF NOT EXISTS community_waitlist_invites_phone ON community_waitlist_invites (friend_phone_normalized, created_at);
CREATE INDEX IF NOT EXISTS community_waitlist_invites_email ON community_waitlist_invites (friend_email_normalized, created_at);
CREATE INDEX IF NOT EXISTS community_waitlist_invites_inviter ON community_waitlist_invites (inviter_waitlist_id);
