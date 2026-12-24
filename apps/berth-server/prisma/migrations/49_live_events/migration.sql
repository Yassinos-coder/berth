-- Announces every change the dashboard shows live, whichever code path wrote it.
-- Only the table and the organisation are sent, never row data.
CREATE OR REPLACE FUNCTION berth_notify_live() RETURNS trigger AS $$
DECLARE
  org TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    org := OLD."orgId";
  ELSE
    org := NEW."orgId";
  END IF;
  -- Postgres delivers identical notifications of one transaction only once.
  PERFORM pg_notify('berth_live', json_build_object('t', TG_TABLE_NAME, 'o', org)::text);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  name TEXT;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'Service', 'Server', 'Deployment', 'Backup', 'ProxyHost', 'Environment', 'Activity',
    'User', 'Session', 'ConfigStack', 'AdvisorFinding', 'AdvisorRun'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS berth_live ON %I', name);
    EXECUTE format(
      'CREATE TRIGGER berth_live AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION berth_notify_live()',
      name
    );
  END LOOP;
END;
$$;
