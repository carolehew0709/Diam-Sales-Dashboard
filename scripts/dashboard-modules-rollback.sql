-- Restore the most recent committed state, not the pre-migration backup.
BEGIN;
SET LOCAL search_path = public, pg_catalog;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '60s';
SELECT pg_advisory_xact_lock(7312601);
LOCK TABLE diam_dashboard_heads, diam_dashboard_modules IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE diam_dashboard_restored (LIKE diam_dashboard_backup_v1 INCLUDING ALL);
INSERT INTO diam_dashboard_restored(id,payload) SELECT id,payload FROM diam_dashboard_state;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM diam_dashboard_restored WHERE id=1 AND jsonb_typeof(payload->'users')='array')
    OR EXISTS (SELECT FROM diam_dashboard_modules m FULL JOIN
       (SELECT id, key, value FROM diam_dashboard_restored, LATERAL jsonb_each(payload)) s
       ON m.state_id=s.id AND m.field=s.key WHERE m.value IS DISTINCT FROM s.value)
  THEN RAISE EXCEPTION 'Rollback comparison failed'; END IF;
END $$;
-- Keep the pre-migration backup and the final module rows available for inspection.
DROP VIEW diam_dashboard_state;
DROP FUNCTION diam_dashboard_compat_write();
DROP FUNCTION diam_dashboard_apply(integer,text[],jsonb);
ALTER TABLE diam_dashboard_modules RENAME TO diam_dashboard_modules_archive;
ALTER TABLE diam_dashboard_heads RENAME TO diam_dashboard_heads_archive;
ALTER TABLE diam_dashboard_restored RENAME TO diam_dashboard_state;
COMMIT;
