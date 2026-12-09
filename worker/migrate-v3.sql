-- Run ONCE on an existing D1 database before deploying the updated Worker.
-- Do not run this on a fresh database created from the updated schema.sql.
ALTER TABLE registrations ADD COLUMN tracking_code_hash TEXT NOT NULL DEFAULT '';
