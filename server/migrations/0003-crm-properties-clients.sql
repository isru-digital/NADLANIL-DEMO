-- 21.12.2026: the brokers' own CRM on the server (MVP, stage A): the properties and the clients of each broker of the
-- community. Only adds: no table or column is dropped or changed. Both tables belong to the community ("מתווכים
-- לעסקאות") and are tied to a broker by member_id; they have nothing to do with the office's table "leads".
-- Local:  npx wrangler d1 execute nadlanup-db --local --file migrations/0003-crm-properties-clients.sql
-- Live (only with Itzik's yes): the same with --remote instead of --local.

-- A property of a broker. Private, never leaves the broker's own CRM: building_no, apartment_no, seller_name,
-- seller_phone, seller_notes (and seller_client_id, the broker's own client the property was opened with).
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
  updated_at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS properties_member ON properties (member_id, updated_at);
CREATE INDEX IF NOT EXISTS properties_shared ON properties (shared_in_community, city_name);

-- A client of a broker (a buyer, a renter, a seller...). All of it is private to the broker.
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
