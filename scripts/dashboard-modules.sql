-- Run once on an initialized PostgreSQL store. Retain the old table for recovery.
BEGIN;
SET LOCAL search_path = public, pg_catalog;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '60s';
SELECT pg_advisory_xact_lock(7312601);
-- Readers continue on the old table while we copy and compare the data.
LOCK TABLE diam_dashboard_state IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_class WHERE oid='diam_dashboard_state'::regclass
                 AND relkind='r' AND NOT relrowsecurity AND relacl IS NULL
                 AND relowner=current_user::regrole)
     OR EXISTS (SELECT FROM pg_trigger WHERE tgrelid='diam_dashboard_state'::regclass AND NOT tgisinternal)
     OR NOT EXISTS (SELECT FROM diam_dashboard_state WHERE id=1 AND jsonb_typeof(payload->'users')='array')
     OR EXISTS (SELECT FROM diam_dashboard_state WHERE id<>1 OR jsonb_typeof(payload)<>'object') THEN
    RAISE EXCEPTION 'Expected an initialized single dashboard table with default ownership and permissions';
  END IF;
END $$;

-- A small shared version/lock row preserves the existing transaction boundary.
CREATE TABLE diam_dashboard_heads (id integer PRIMARY KEY, generation bigint NOT NULL DEFAULT 1);
CREATE TABLE diam_dashboard_modules (
  state_id integer NOT NULL REFERENCES diam_dashboard_heads(id),
  field text NOT NULL,
  value jsonb NOT NULL,
  PRIMARY KEY (state_id, field),
  module text GENERATED ALWAYS AS (CASE
    WHEN field='users' THEN 'accounts'
    WHEN field IN ('snapshots','lines','monthlySalesCloses','monthlyTargets','budgetVersions','correctionVersions') THEN 'sales'
    WHEN field IN ('teamActualData','retainedTeamSource','approvedTeamBudgets') THEN 'sales-team'
    WHEN field='customerAnalyses' THEN 'customers'
    WHEN field IN ('receivables','receivablesUpdatedAt') THEN 'receivables'
    WHEN field='pipelineSnapshots' THEN 'pipeline'
    WHEN field IN ('salesOperations','salesOperationsWorkflow','salesOperationsInvoiceFollowUp','operationsAnalysis') THEN 'sales-operations'
    WHEN field='engineeringSnapshots' THEN 'engineering'
    WHEN field IN ('shipmentRegister','shipmentRegisterArchives') THEN 'shipments'
    WHEN field IN ('domesticFreight','domesticFreightEntries') THEN 'domestic-freight'
    WHEN field='freightQuotes' THEN 'freight-quotes'
    WHEN field='batches' THEN 'imports'
    WHEN field IN ('audit','writeReceipts') THEN 'audit'
    WHEN field IN ('version','revision','dataUpdatedAt') THEN 'metadata'
    ELSE 'extensions'
  END) STORED,
  -- Recomputed only when the import row changes. Source batches remain intact.
  aging_history jsonb GENERATED ALWAYS AS (CASE WHEN field='batches' THEN
    jsonb_path_query_array(value, '$[*] ? (@.receivablesKind == "aging" && @.status == "published")')
  END) STORED
);

-- NULL keys indicates a full replacement. Otherwise only replace the requested
-- fields, including deletions. Skip equal values, including large TOAST fields.
CREATE FUNCTION diam_dashboard_apply(target integer, keys text[], patch jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF patch IS NULL OR jsonb_typeof(patch)<>'object' OR
     EXISTS (SELECT FROM jsonb_object_keys(patch) k WHERE keys IS NOT NULL AND NOT (k=ANY(keys))) THEN
    RAISE EXCEPTION 'Invalid dashboard patch';
  END IF;
  INSERT INTO diam_dashboard_heads(id) VALUES(target)
    ON CONFLICT(id) DO UPDATE SET generation=diam_dashboard_heads.generation+1;
  DELETE FROM diam_dashboard_modules
    WHERE state_id=target AND (keys IS NULL OR field=ANY(keys)) AND NOT (patch ? field);
  INSERT INTO diam_dashboard_modules(state_id,field,value)
    SELECT target, k, v FROM jsonb_each(patch) AS parts(k,v)
    ON CONFLICT(state_id,field) DO UPDATE SET value=excluded.value
    WHERE diam_dashboard_modules.value IS DISTINCT FROM excluded.value;
END $$;

SELECT diam_dashboard_apply(id,NULL,payload) FROM diam_dashboard_state;
CREATE VIEW diam_dashboard_compat AS
  SELECT h.id, (SELECT jsonb_object_agg(field,value) FROM diam_dashboard_modules
                WHERE state_id=h.id) AS payload, h.xmin, h.ctid
  FROM diam_dashboard_heads h;
CREATE FUNCTION diam_dashboard_compat_write() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.id<>NEW.id THEN RAISE EXCEPTION 'Cannot change dashboard ID'; END IF;
  IF TG_OP='INSERT' THEN INSERT INTO diam_dashboard_heads(id) VALUES(NEW.id); END IF;
  PERFORM diam_dashboard_apply(NEW.id,NULL,NEW.payload);
  RETURN NEW;
END $$;
CREATE TRIGGER dashboard_compat_write INSTEAD OF INSERT OR UPDATE ON diam_dashboard_compat
  FOR EACH ROW EXECUTE FUNCTION diam_dashboard_compat_write();

DO $$
BEGIN
  IF EXISTS (SELECT FROM diam_dashboard_state s FULL JOIN diam_dashboard_compat v USING(id)
             WHERE s.payload IS DISTINCT FROM v.payload) THEN
    RAISE EXCEPTION 'Module round-trip mismatch';
  END IF;
END $$;
-- Exclusive table lock is needed only for the final name swap.
ALTER TABLE diam_dashboard_state RENAME TO diam_dashboard_backup_v1;
ALTER VIEW diam_dashboard_compat RENAME TO diam_dashboard_state;
COMMIT;
