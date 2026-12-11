BEGIN;
CREATE OR REPLACE FUNCTION sapling_guard_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.collection IN ('audit','audit-evidence') THEN RAISE EXCEPTION 'audit is append-only'; END IF;
 IF TG_OP = 'UPDATE' THEN
   IF NEW.collection IN ('audit','audit-evidence') THEN RAISE EXCEPTION 'cannot convert into audit'; END IF;
   RETURN NEW;
 END IF;
 RETURN OLD;
END $$;
COMMIT;
