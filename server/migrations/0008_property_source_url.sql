-- Prompt 92: where a property of a broker's CRM came from (an ad on Yad2 the broker pasted).
-- Three nullable columns and one index. No existing row changes: all three stay NULL on every row that is there.
-- Private, like the owner's name and phone: they are read only by the broker's own CRM (/api/crm/properties, by
-- member_id) and are on no public list of fields.
ALTER TABLE properties ADD COLUMN source_url TEXT;       -- the ad's clean address: https://www.yad2.co.il/...
ALTER TABLE properties ADD COLUMN external_source TEXT;  -- 'yad2'
ALTER TABLE properties ADD COLUMN external_id TEXT;      -- the ad's id on that site
-- the search for a property the same broker already has
CREATE INDEX IF NOT EXISTS properties_external ON properties (member_id, external_source, external_id);
