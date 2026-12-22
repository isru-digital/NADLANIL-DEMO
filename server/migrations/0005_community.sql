-- 22.12.2026: the community itself on the server ("מתווכים לעסקאות", stage A): the posts of the feed, their comments and
-- likes, the chats between two brokers, and a broker's own profile. Only adds: no table or column is dropped or
-- changed. All six tables belong to the community and are tied to a broker by member_id (members.id); they have
-- nothing to do with the office's table "leads" or with the early sign-up "community_waitlist".
-- Ids are 16 hex characters and every time is in milliseconds, as in the tables before.
-- Local:  npx wrangler d1 execute nadlanup-db --local --file migrations/0005_community.sql
-- Live (only with Itzik's yes): the same with --remote instead of --local.

-- A post of the feed. It carries its own words about a property; nothing of the owner, and no building or flat
-- number, has a column here. A deleted post keeps its row (deleted_at) and is never given out again.
CREATE TABLE IF NOT EXISTS community_posts (
  id                TEXT PRIMARY KEY,
  member_id         TEXT NOT NULL,              -- members.id: the broker who wrote it
  property_id       TEXT,                       -- optional: properties.id, of the writer's own CRM only
  topic             TEXT NOT NULL,              -- 'coop' | 'referrals' | 'knowledge' | 'wins' | 'posts' ...
  title             TEXT NOT NULL DEFAULT '',
  body              TEXT NOT NULL DEFAULT '',
  city              TEXT NOT NULL DEFAULT '',
  neighborhood      TEXT NOT NULL DEFAULT '',
  street            TEXT NOT NULL DEFAULT '',   -- the street's name only
  price             INTEGER,
  rooms             REAL,
  sqm               REAL,
  property_type     TEXT NOT NULL DEFAULT '',
  commission_pct    REAL,                       -- "עמלת שת"פ", percent
  full_coop         INTEGER NOT NULL DEFAULT 0, -- 1: "שת"פ מלא"
  tags_json         TEXT NOT NULL DEFAULT '[]',
  show_price        INTEGER NOT NULL DEFAULT 1, -- 0: the price is given to its writer only
  show_image        INTEGER NOT NULL DEFAULT 1, -- 0: the picture is given to its writer only
  image_url         TEXT NOT NULL DEFAULT '',   -- an address of a picture only: https://... or /...
  bumped_at         INTEGER,                    -- "הקפצה למעלה": the last lift
  bump_history_json TEXT NOT NULL DEFAULT '[]', -- every lift, oldest first: { at, status }
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  deleted_at        INTEGER
);
CREATE INDEX IF NOT EXISTS community_posts_feed ON community_posts (deleted_at, bumped_at DESC);
CREATE INDEX IF NOT EXISTS community_posts_member ON community_posts (member_id, deleted_at);
CREATE INDEX IF NOT EXISTS community_posts_city ON community_posts (city, deleted_at);
CREATE INDEX IF NOT EXISTS community_posts_topic ON community_posts (topic, deleted_at);

CREATE TABLE IF NOT EXISTS community_comments (
  id         TEXT PRIMARY KEY,
  post_id    TEXT NOT NULL,
  member_id  TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS community_comments_post ON community_comments (post_id, deleted_at, created_at);

CREATE TABLE IF NOT EXISTS community_likes (
  post_id    TEXT NOT NULL,
  member_id  TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, member_id)
);

-- A chat of two brokers. One row for a pair: the smaller id is always member_a_id.
CREATE TABLE IF NOT EXISTS community_chats (
  id              TEXT PRIMARY KEY,
  member_a_id     TEXT NOT NULL,
  member_b_id     TEXT NOT NULL,
  property_id     TEXT,                         -- optional: the property the chat was opened about
  last_message_at INTEGER,
  created_at      INTEGER NOT NULL,
  UNIQUE (member_a_id, member_b_id)
);
CREATE INDEX IF NOT EXISTS community_chats_b ON community_chats (member_b_id);

CREATE TABLE IF NOT EXISTS community_messages (
  id         TEXT PRIMARY KEY,
  chat_id    TEXT NOT NULL,
  sender_id  TEXT NOT NULL,
  body       TEXT NOT NULL,
  read_at    INTEGER,                           -- when the other side opened the chat
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS community_messages_chat ON community_messages (chat_id, created_at);

-- How a broker shows in the community. With no row, the name and the cities of the sign-up are shown.
CREATE TABLE IF NOT EXISTS member_profiles (
  member_id    TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  tagline      TEXT NOT NULL DEFAULT '',
  cities_json  TEXT NOT NULL DEFAULT '[]',
  updated_at   INTEGER NOT NULL
);
