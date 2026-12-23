-- 23.12.2026 (prompt 89): notices on the phone's own screen (Web Push). One row for each device a broker turned
-- notices on in: the address of the browser's push service, the two keys the browser gave for sealing the words,
-- and the broker's three choices (a chat message, a match, a comment on my post).
-- Only adds: no table or column is dropped or changed. The table is tied to a broker by member_id (members.id) and
-- has nothing to do with the office's table "leads".
-- Local:  npx wrangler d1 execute nadlanup-db --local --file migrations/0007_push_notifications.sql
-- Live (only with Itzik's yes, after a backup): the same with --remote instead of --local.

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id               TEXT PRIMARY KEY,
  member_id        TEXT NOT NULL,               -- members.id: whoever is signed in on that device now
  endpoint         TEXT NOT NULL UNIQUE,        -- https://... of the browser's own push service only
  p256dh           TEXT NOT NULL,               -- the device's public key, base64url (65 bytes)
  auth             TEXT NOT NULL,               -- the device's secret, base64url (16 bytes)
  notify_chat      INTEGER NOT NULL DEFAULT 1,  -- "הודעה חדשה בצ'אט"
  notify_match     INTEGER NOT NULL DEFAULT 1,  -- "התאמה חדשה"
  notify_comment   INTEGER NOT NULL DEFAULT 1,  -- "תגובה על פוסט שלי"
  user_agent_short TEXT NOT NULL DEFAULT '',    -- "iPhone Safari": the kind of device, never the whole line
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_subscriptions_member ON push_subscriptions (member_id, updated_at);
