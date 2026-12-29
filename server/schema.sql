-- The community's sign-up. Brokers' details live here only, and only staff (the approvers) can read them.

-- a broker who asked to join
CREATE TABLE IF NOT EXISTS members (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,      -- lower case
  license     TEXT NOT NULL,             -- the broker's licence number
  work        TEXT NOT NULL,             -- 'office' | 'solo'
  office_name TEXT NOT NULL DEFAULT '',
  cities      TEXT NOT NULL DEFAULT '[]',-- JSON list
  areas       TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'approved' | 'rejected'
  reason      TEXT NOT NULL DEFAULT '',  -- why it was rejected
  is_test     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  decided_at  INTEGER,
  decided_by  TEXT,                      -- the approver's name
  license_status TEXT NOT NULL DEFAULT '', -- 'verified' | 'not_found' | 'unavailable' (migrations/0002)
  registry_name  TEXT NOT NULL DEFAULT '', -- the name in the Registrar of Real Estate Brokers
  -- prompt 110 (migrations/0011_vip_invites.sql): the terms a broker agreed to, and when
  terms_version     TEXT,
  terms_accepted_at INTEGER
);
CREATE INDEX IF NOT EXISTS members_status ON members (status, created_at);

-- who may approve and who may open the approvers' screen. THE one list of approvers:
-- approver = 1 gets the approval e-mails; approver = 0 can only use the screen.
CREATE TABLE IF NOT EXISTS staff (
  email      TEXT PRIMARY KEY,           -- lower case
  name       TEXT NOT NULL,
  approver   INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  gets_leads INTEGER NOT NULL DEFAULT 0,  -- gets an e-mail on a new lead (migrations/0002)
  test_inbox INTEGER NOT NULL DEFAULT 0   -- while LEADS_MAIL is not 'live', lead e-mails go only here
);

-- one-time links. Only the SHA-256 of the token is kept, never the token.
--   decide: the two buttons of an approval e-mail (one token per approver per request)
--   login : a sign-in link
CREATE TABLE IF NOT EXISTS tokens (
  hash        TEXT PRIMARY KEY,
  kind        TEXT NOT NULL,
  member_id   TEXT,
  staff_email TEXT,
  expires_at  INTEGER NOT NULL,
  used_at     INTEGER
);
CREATE INDEX IF NOT EXISTS tokens_member ON tokens (member_id);

-- signed-in devices. Only the SHA-256 of the session token is kept.
CREATE TABLE IF NOT EXISTS sessions (
  hash        TEXT PRIMARY KEY,
  member_id   TEXT,
  staff_email TEXT,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);

-- what was sent, to whom and whether it went out. No bodies are kept.
CREATE TABLE IF NOT EXISTS mail_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email   TEXT NOT NULL,
  kind       TEXT NOT NULL,
  status     TEXT NOT NULL,              -- 'sent' | 'no_password' | 'failed' | 'test'
  error      TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

-- a simple brake on repeated requests
CREATE TABLE IF NOT EXISTS rate (
  key      TEXT PRIMARY KEY,
  n        INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

-- when an approved broker opens the community (kept since 15.11.2026): first and last time, and sign-ins by link
CREATE TABLE IF NOT EXISTS activity (
  member_id TEXT PRIMARY KEY,
  first_at  INTEGER NOT NULL,
  last_at   INTEGER NOT NULL,
  signins   INTEGER NOT NULL DEFAULT 0
);
-- one row per broker per day (Israel time) he opened the community: "active this week"
CREATE TABLE IF NOT EXISTS visits (
  member_id TEXT NOT NULL,
  day       TEXT NOT NULL,             -- YYYY-MM-DD
  first_at  INTEGER NOT NULL,
  PRIMARY KEY (member_id, day)
);
CREATE INDEX IF NOT EXISTS visits_day ON visits (day);

-- local testing only (TEST_MODE): the e-mails that would have been sent, so a test can follow their links
CREATE TABLE IF NOT EXISTS outbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  html       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- the leads form of the office page (migrations/0002). Staff only: never shown anywhere public
CREATE TABLE IF NOT EXISTS leads (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  city       TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'new', -- 'new' | 'working' | 'closed'
  created_at INTEGER NOT NULL,
  updated_at INTEGER,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS leads_created ON leads (created_at);

-- the brokers' own CRM (migrations/0003): properties and clients of each broker of the community, by member_id.
-- Private, never out of the broker's own CRM: building_no, apartment_no, seller_client_id, seller_name, seller_phone, seller_notes.
CREATE TABLE IF NOT EXISTS properties (
  id                  TEXT PRIMARY KEY,           -- 8 small letters and digits: nadlanup.co.il/p/:id
  member_id           TEXT NOT NULL,              -- members.id: the broker the property belongs to
  title               TEXT NOT NULL DEFAULT '',
  deal_type           TEXT NOT NULL,              -- 'sale' | 'rent'
  category            TEXT NOT NULL DEFAULT 'home', -- 'home' | 'office' | 'business'
  property_type       TEXT NOT NULL DEFAULT '',   -- דירה, דירת גן, פנטהאוז, משרד...
  city_id             TEXT NOT NULL DEFAULT '',
  city_name           TEXT NOT NULL,
  neighborhood_id     TEXT NOT NULL DEFAULT '',
  neighborhood_name   TEXT NOT NULL DEFAULT '',
  street_id           TEXT NOT NULL DEFAULT '',
  street_name         TEXT NOT NULL DEFAULT '',
  building_no         TEXT NOT NULL DEFAULT '',   -- private
  apartment_no        TEXT NOT NULL DEFAULT '',   -- private
  show_building_no    INTEGER NOT NULL DEFAULT 0, -- the broker's switch "להציג מספר בניין" (to brokers of the community only)
  floor               TEXT NOT NULL DEFAULT '',   -- a number, or a word such as "קרקע"
  total_floors        INTEGER,
  rooms               REAL,
  sqm                 REAL,
  price               INTEGER NOT NULL DEFAULT 0, -- for a rent: a month
  parking             INTEGER,                    -- 0 none ... 3 three or more
  condition           TEXT NOT NULL DEFAULT '',
  urban_renewal       INTEGER NOT NULL DEFAULT 0,
  features_json       TEXT NOT NULL DEFAULT '[]',
  description         TEXT NOT NULL DEFAULT '',
  photos_json         TEXT NOT NULL DEFAULT '[]', -- addresses of pictures only; the pictures themselves are kept elsewhere
  status              TEXT NOT NULL DEFAULT 'new', -- 'new' | 'active' | 'tour' | 'negotiation' | 'closed'
  exclusive           INTEGER NOT NULL DEFAULT 0,
  shared_in_community INTEGER NOT NULL DEFAULT 0,
  coop_pct            REAL,                       -- "עמלת שת"פ", percent of the price
  seller_client_id    TEXT NOT NULL DEFAULT '',   -- private: clients.id of the seller or the landlord
  seller_name         TEXT NOT NULL DEFAULT '',   -- private
  seller_phone        TEXT NOT NULL DEFAULT '',   -- private
  seller_notes        TEXT NOT NULL DEFAULT '',   -- private
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  -- migrations/0008: where the property came from (an ad on Yad2 the broker pasted). Private, the broker's own CRM only
  source_url          TEXT,                       -- private: https://www.yad2.co.il/...
  external_source     TEXT,                       -- private: 'yad2'
  external_id         TEXT,                       -- private: the ad's id on that site
  -- migrations/0010: is it still for sale, and when it was last looked after (the stage of the CRM stays in `status`)
  listing_status      TEXT NOT NULL DEFAULT 'active', -- 'active' | 'frozen' | 'sold'
  last_active_at      INTEGER,                    -- the last lift, new price, edit or "הנכס עדיין אקטואלי"
  stale_reminder_sent_at INTEGER,                 -- the reminder after 30 quiet days. NULL: none is waiting
  auto_removed_at     INTEGER                     -- when the daily run froze it, 14 days after the reminder
);
CREATE INDEX IF NOT EXISTS properties_member ON properties (member_id, updated_at);
CREATE INDEX IF NOT EXISTS properties_external ON properties (member_id, external_source, external_id);
CREATE INDEX IF NOT EXISTS properties_shared ON properties (shared_in_community, city_name);
CREATE INDEX IF NOT EXISTS properties_listing ON properties (listing_status, last_active_at);

CREATE TABLE IF NOT EXISTS clients (
  id                  TEXT PRIMARY KEY,
  member_id           TEXT NOT NULL,              -- members.id: the broker the client belongs to
  name                TEXT NOT NULL,
  phone               TEXT NOT NULL DEFAULT '',
  client_type         TEXT NOT NULL DEFAULT 'buyer', -- 'buyer' | 'seller' | 'renter' | 'landlord' | 'manage' | 'commercial' | 'land' | 'pro'
  deal_type           TEXT NOT NULL DEFAULT '',   -- 'sale' | 'rent' | ''
  property_group      TEXT NOT NULL DEFAULT '',   -- 'home' | 'business' | ''
  city_id             TEXT NOT NULL DEFAULT '',
  city_name           TEXT NOT NULL DEFAULT '',   -- the first city
  cities_json         TEXT NOT NULL DEFAULT '[]', -- every city they look in
  neighborhoods_json  TEXT NOT NULL DEFAULT '[]',
  streets_json        TEXT NOT NULL DEFAULT '[]',
  property_types_json TEXT NOT NULL DEFAULT '[]',
  min_rooms           REAL,
  max_rooms           REAL,
  min_budget          INTEGER,
  max_budget          INTEGER,
  must_have_json      TEXT NOT NULL DEFAULT '[]',
  urban_renewal       INTEGER NOT NULL DEFAULT 0,
  looking_for         TEXT NOT NULL DEFAULT '',   -- what they look for, in their own words
  notes               TEXT NOT NULL DEFAULT '',
  status              TEXT NOT NULL DEFAULT 'new', -- 'new' | 'active' | 'tour' | 'negotiation' | 'closed'
  exclusive           INTEGER NOT NULL DEFAULT 0,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS clients_member ON clients (member_id, updated_at);


-- the early sign-up of the community (migrations/0004). Staff only; apart from "leads" and from "members"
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
  updated_at      INTEGER,
  -- prompt 104 (migrations/0009_waitlist_referrals.sql): inviting colleagues
  referral_code         TEXT,              -- the broker's own link: /kehila/early?ref=<code>
  referred_by_code      TEXT,              -- the code of the broker who brought this one, or NULL
  referral_count        INTEGER DEFAULT 0, -- how many signed up through this broker
  priority_launch_month INTEGER DEFAULT 0, -- 1: brought three, first month of priority
  marketing_opt_out     INTEGER DEFAULT 0, -- 1: asked for no more updates by e-mail
  unsubscribe_token     TEXT,              -- the secret of the "להסרה מעדכונים" link
  -- prompt 110 (migrations/0011_vip_invites.sql): the broker of this sign-up in the community, once they are in
  member_id             TEXT,              -- members.id, or NULL
  onboarded_at          INTEGER            -- when the VIP invitation was used, or NULL
);
CREATE INDEX IF NOT EXISTS community_waitlist_created ON community_waitlist (created_at);
CREATE INDEX IF NOT EXISTS community_waitlist_status ON community_waitlist (status, created_at);
-- one sign-up per address and per phone
CREATE UNIQUE INDEX IF NOT EXISTS community_waitlist_email ON community_waitlist (email);
CREATE UNIQUE INDEX IF NOT EXISTS community_waitlist_phone ON community_waitlist (phone);
CREATE UNIQUE INDEX IF NOT EXISTS community_waitlist_referral_code ON community_waitlist (referral_code) WHERE referral_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS community_waitlist_unsubscribe ON community_waitlist (unsubscribe_token) WHERE unsubscribe_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS community_waitlist_referred_by ON community_waitlist (referred_by_code);
-- the friend a broker wrote down in "הזמנת חבר" (migrations/0009), so that the friend counts with no ?ref= too
CREATE TABLE IF NOT EXISTS community_waitlist_invites (
  id                      TEXT PRIMARY KEY,
  inviter_waitlist_id     TEXT NOT NULL,
  inviter_code            TEXT NOT NULL,
  friend_name             TEXT NOT NULL DEFAULT '',
  friend_phone_normalized TEXT NOT NULL,
  friend_email_normalized TEXT NOT NULL DEFAULT '',
  created_at              INTEGER NOT NULL,
  converted_waitlist_id   TEXT
);
CREATE INDEX IF NOT EXISTS community_waitlist_invites_phone ON community_waitlist_invites (friend_phone_normalized, created_at);
CREATE INDEX IF NOT EXISTS community_waitlist_invites_email ON community_waitlist_invites (friend_email_normalized, created_at);
CREATE INDEX IF NOT EXISTS community_waitlist_invites_inviter ON community_waitlist_invites (inviter_waitlist_id);
-- prompt 110 (migrations/0011_vip_invites.sql): a VIP invitation to the MVP. The secret of its link is never kept, only its SHA-256
CREATE TABLE IF NOT EXISTS community_vip_invites (
  id          TEXT PRIMARY KEY,
  waitlist_id TEXT NOT NULL,
  token_hash  TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,            -- 14 days after it was made
  used_at     INTEGER,
  revoked_at  INTEGER,                     -- a newer invitation took its place
  sent_by     TEXT NOT NULL DEFAULT '',    -- the e-mail address of the staff member who sent it
  send_count  INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS community_vip_invites_hash ON community_vip_invites (token_hash);
CREATE INDEX IF NOT EXISTS community_vip_invites_waitlist ON community_vip_invites (waitlist_id, created_at);


-- the community itself (migrations/0005_community.sql): posts, comments, likes, chats, messages and profiles of brokers.
-- Apart from "leads" and from "community_waitlist"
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

-- "שיתוף לקונה" (migrations/0006_community_shares.sql): a broker's own link to a property post, for a buyer of his.
-- The address carries the token alone; nothing of the property or of a person is copied here.
CREATE TABLE IF NOT EXISTS community_property_shares (
  token            TEXT PRIMARY KEY,            -- 18 random bytes, base64url: the only thing the address carries
  post_id          TEXT NOT NULL,               -- community_posts.id: a post of a property
  sharer_member_id TEXT NOT NULL,               -- members.id: the broker who sends the link to a buyer
  created_at       INTEGER NOT NULL,
  expires_at       INTEGER NOT NULL,            -- 30 days after it was made
  views            INTEGER NOT NULL DEFAULT 0   -- how many times the buyer's page was read
);
CREATE INDEX IF NOT EXISTS community_property_shares_own ON community_property_shares (sharer_member_id, post_id, expires_at);
CREATE INDEX IF NOT EXISTS community_property_shares_post ON community_property_shares (post_id);

-- notices on the phone's own screen (migrations/0007_push_notifications.sql): one row for each device a broker turned
-- notices on in. Tied to a broker by member_id; nothing to do with "leads".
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
