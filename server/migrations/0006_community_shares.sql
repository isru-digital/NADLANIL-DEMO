-- 23.12.2026 (prompt 90): "שיתוף לקונה". A broker of the community sends a property post to a buyer of his own, in
-- his own name. One row for each link: the random token that stands in the address, the post, and the broker who
-- sends it. Nothing of the property, of its owner or of the broker who published it is copied here.
-- Only adds: no table or column is dropped or changed. The table belongs to the community and is tied to a broker by
-- sharer_member_id (members.id); it has nothing to do with the office's table "leads".
-- Local:  npx wrangler d1 execute nadlanup-db --local --file migrations/0006_community_shares.sql
-- Live (only with Itzik's yes, after a backup): the same with --remote instead of --local.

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
