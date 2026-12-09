-- Run ONLY if you already created the older registrations table from the previous ZIP.
-- Run each ALTER statement once in the D1 Console. Do not run this on a fresh database.
ALTER TABLE registrations ADD COLUMN payers_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE registrations ADD COLUMN paid_members_json TEXT NOT NULL DEFAULT '[]';
UPDATE registrations SET status='LEGACY_ENTRY_REVIEW' WHERE status='RECEIVED';
