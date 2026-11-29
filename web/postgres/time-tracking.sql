-- Private team time journal. API authentication owns application-level access.
CREATE TABLE IF NOT EXISTS work.time_estimates (
 task_id text PRIMARY KEY REFERENCES work.tasks(id) ON DELETE CASCADE,
 minutes bigint CHECK(minutes>=0 AND minutes<=10000000),
 version integer NOT NULL CHECK(version>0)
);
CREATE TABLE IF NOT EXISTS work.time_entries (
 id text PRIMARY KEY,
 task_id text NOT NULL REFERENCES work.tasks(id) ON DELETE CASCADE,
 member_id text NOT NULL REFERENCES work.members(id),
 created_by text NOT NULL REFERENCES work.members(id),
 project_id text REFERENCES work.projects(id) ON DELETE SET NULL,
 duration_ms bigint NOT NULL CHECK(duration_ms>=0 AND duration_ms<=600000000000),
 entered_on date NOT NULL,
 description text NOT NULL DEFAULT '' CHECK(length(description)<=3000),
 source text NOT NULL CHECK(source IN ('manual','stopwatch')),
 deleted boolean NOT NULL DEFAULT false,
 version integer NOT NULL CHECK(version>0),
 created_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS work_time_entries_task_page ON work.time_entries(task_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS work_time_entries_report_scope ON work.time_entries(task_id,entered_on,member_id,project_id) INCLUDE(duration_ms) WHERE NOT deleted;
CREATE INDEX IF NOT EXISTS work_time_entries_member_date ON work.time_entries(member_id,entered_on);
CREATE INDEX IF NOT EXISTS work_time_entries_creator ON work.time_entries(created_by);
CREATE INDEX IF NOT EXISTS work_time_entries_project ON work.time_entries(project_id);
CREATE TABLE IF NOT EXISTS work.time_sessions (
 member_id text PRIMARY KEY REFERENCES work.members(id),
 id text NOT NULL UNIQUE,
 task_id text NOT NULL REFERENCES work.tasks(id) ON DELETE CASCADE,
 project_id text REFERENCES work.projects(id) ON DELETE SET NULL,
 time_zone text NOT NULL,
 started_at timestamptz NOT NULL,
 state text NOT NULL CHECK(state IN ('running','stopped','cancelled')),
 version integer NOT NULL CHECK(version>0)
);
CREATE INDEX IF NOT EXISTS work_time_sessions_task ON work.time_sessions(task_id);
CREATE INDEX IF NOT EXISTS work_time_sessions_project ON work.time_sessions(project_id);
ALTER TABLE work.time_estimates ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.time_sessions ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION work.automation_time_values(task text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,work AS $$
 SELECT jsonb_build_object('estimated',(SELECT minutes FROM work.time_estimates WHERE task_id=task),
 'actual',(SELECT sum(duration_ms)::numeric/60000 FROM work.time_entries WHERE task_id=task AND NOT deleted));
$$;
REVOKE ALL ON FUNCTION work.automation_time_values(text) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  GRANT EXECUTE ON FUNCTION work.automation_time_values(text) TO work_app;
  GRANT SELECT,INSERT,UPDATE,DELETE ON work.time_estimates,work.time_entries,work.time_sessions TO work_app;
 END IF;
END $$;
DO $$ DECLARE target text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  FOREACH target IN ARRAY ARRAY['time_estimates','time_entries','time_sessions'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='work' AND tablename=target AND policyname='work_app_private') THEN
    EXECUTE format('CREATE POLICY work_app_private ON work.%I FOR ALL TO work_app USING(true) WITH CHECK(true)',target);
   END IF;
  END LOOP;
 END IF;
END $$;
