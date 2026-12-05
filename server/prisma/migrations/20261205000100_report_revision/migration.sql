ALTER TABLE users ADD COLUMN report_revision uuid NOT NULL DEFAULT gen_random_uuid();

-- Advance the cache namespace in the same transaction as the reading change.
CREATE FUNCTION advance_report_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE users SET report_revision = gen_random_uuid() WHERE id = OLD.user_id;
  ELSE
    UPDATE users SET report_revision = gen_random_uuid() WHERE id = NEW.user_id;
    IF TG_OP = 'UPDATE' AND OLD.user_id <> NEW.user_id THEN
      UPDATE users SET report_revision = gen_random_uuid() WHERE id = OLD.user_id;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER glucose_readings_report_revision
AFTER INSERT OR UPDATE OR DELETE ON glucose_readings
FOR EACH ROW EXECUTE FUNCTION advance_report_revision();
