-- Prompt 108: is a property of the community still for sale, and when it was last looked after.
-- Four columns on `properties` and one index. The column `status` (the stage of the work in the CRM) is not touched.
-- No row is deleted and no post changes: a property that is frozen or sold only stops showing in the feed.
ALTER TABLE properties ADD COLUMN listing_status TEXT NOT NULL DEFAULT 'active'; -- 'active' | 'frozen' | 'sold'
ALTER TABLE properties ADD COLUMN last_active_at INTEGER;         -- the last lift, new price, edit or "הנכס עדיין אקטואלי"
ALTER TABLE properties ADD COLUMN stale_reminder_sent_at INTEGER; -- the reminder after 30 quiet days. NULL: none is waiting
ALTER TABLE properties ADD COLUMN auto_removed_at INTEGER;        -- when it was frozen by the daily run, 14 days after the reminder
-- every property that is here today starts its 30 days now, at the moment of this migration, and not on the day it
-- was published: nothing gets a reminder or goes down on the day of the release
UPDATE properties SET last_active_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE last_active_at IS NULL;
-- the daily run looks for the active ones by their last activity
CREATE INDEX IF NOT EXISTS properties_listing ON properties (listing_status, last_active_at);
