CREATE TABLE IF NOT EXISTS work.csv_import_jobs (
 id text PRIMARY KEY,
 author text NOT NULL REFERENCES work.accounts(id),
 account_version integer NOT NULL,
 project_id text NOT NULL,
 signature text NOT NULL,
 state text NOT NULL CHECK(state IN ('queued','running','completed','failed','cancelled')),
 payload jsonb,
 processed integer NOT NULL DEFAULT 0 CHECK(processed>=0),
 total integer CHECK(total>=0),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 lease text,
 error_status integer,
 error_message text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((state IN ('queued','running'))=(payload IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS work_csv_jobs_pending ON work.csv_import_jobs(created_at,id) WHERE state IN ('queued','running');
CREATE INDEX IF NOT EXISTS work_csv_jobs_author ON work.csv_import_jobs(author,created_at DESC);
ALTER TABLE work.csv_import_jobs ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'tasks';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='work.csv_import_jobs'::regclass AND conname='work_csv_job_kind') THEN
  ALTER TABLE work.csv_import_jobs ADD CONSTRAINT work_csv_job_kind CHECK(kind IN ('tasks','time'));
 END IF;
END $$;
REVOKE ALL ON work.csv_import_jobs FROM PUBLIC;
ALTER TABLE work.csv_import_jobs ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  GRANT SELECT,INSERT,UPDATE,DELETE ON work.csv_import_jobs TO work_app;
  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='work' AND tablename='csv_import_jobs' AND policyname='work_app_private') THEN
   CREATE POLICY work_app_private ON work.csv_import_jobs FOR ALL TO work_app USING(true) WITH CHECK(true);
  END IF;
 END IF;
END $$;
