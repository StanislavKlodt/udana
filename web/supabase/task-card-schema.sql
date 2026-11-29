-- Extra task data stays private; existing imported task rows are not rewritten.
CREATE TABLE IF NOT EXISTS work.task_extras (
 task_id text PRIMARY KEY REFERENCES work.tasks(id), payload text NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS work.task_dependencies (
 task_id text NOT NULL REFERENCES work.tasks(id), depends_on text NOT NULL REFERENCES work.tasks(id),
 PRIMARY KEY(task_id,depends_on), CHECK(task_id<>depends_on)
);
CREATE INDEX IF NOT EXISTS task_dependencies_reverse ON work.task_dependencies(depends_on);
-- Existing links retain the original finish-to-start meaning. Idempotent upgrade.
ALTER TABLE work.task_dependencies ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'FS' CHECK(type IN ('FS','FF','SS','SF'));
ALTER TABLE work.task_dependencies ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1 CHECK(version>=1);
CREATE TABLE IF NOT EXISTS work.task_reactions (
 task_id text NOT NULL REFERENCES work.tasks(id), target_id text NOT NULL,
 member_id text NOT NULL REFERENCES work.members(id), emoji text NOT NULL,
 PRIMARY KEY(task_id,target_id,member_id,emoji)
);
CREATE TABLE IF NOT EXISTS work.task_files (
 id text PRIMARY KEY, task_id text NOT NULL REFERENCES work.tasks(id), author text NOT NULL REFERENCES work.members(id),
 name text NOT NULL, data text, url text, size integer NOT NULL DEFAULT 0,
 created text NOT NULL, deleted integer NOT NULL DEFAULT 0,
 CHECK(size BETWEEN 0 AND 2097152), CHECK(data IS NULL OR length(data)<=2796204)
);
CREATE INDEX IF NOT EXISTS task_files_task ON work.task_files(task_id);
CREATE TABLE IF NOT EXISTS work.comment_formats (
 comment_id text PRIMARY KEY REFERENCES work.comments(id), html text NOT NULL
);
-- Keep comment rows stable for imported identifiers and revision history.
CREATE TABLE IF NOT EXISTS work.comment_states (
 comment_id text PRIMARY KEY REFERENCES work.comments(id),
 version integer NOT NULL DEFAULT 1 CHECK(version>=1),
 updated text, deleted integer NOT NULL DEFAULT 0 CHECK(deleted IN (0,1))
);
CREATE TABLE IF NOT EXISTS work.comment_revisions (
 comment_id text NOT NULL REFERENCES work.comments(id),
 version integer NOT NULL CHECK(version>=1),
 action text NOT NULL CHECK(action IN ('baseline','created','edited','deleted')),
 body text NOT NULL, html text NOT NULL DEFAULT '',
 editor text NOT NULL REFERENCES work.members(id), created text NOT NULL,
 mutation_id text UNIQUE, base_version integer,
 PRIMARY KEY(comment_id,version)
);
-- Older edits cannot be reconstructed. Capture the existing text as a baseline.
INSERT INTO work.comment_states(comment_id) SELECT id FROM work.comments ON CONFLICT DO NOTHING;
INSERT INTO work.comment_revisions(comment_id,version,action,body,html,editor,created)
 SELECT c.id,1,'baseline',c.body,COALESCE(f.html,''),c.author,CURRENT_TIMESTAMP::text
 FROM work.comments c LEFT JOIN work.comment_formats f ON f.comment_id=c.id
 JOIN work.comment_states s ON s.comment_id=c.id AND s.version=1
 ON CONFLICT DO NOTHING;
ALTER TABLE work.task_extras ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.task_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.task_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.task_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.comment_formats ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.comment_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.comment_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON work.task_extras,work.task_dependencies,work.task_reactions,work.task_files,work.comment_formats,work.comment_states,work.comment_revisions FROM PUBLIC;
DO $$
DECLARE table_name text;
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
  REVOKE ALL ON work.task_extras,work.task_dependencies,work.task_reactions,work.task_files,work.comment_formats,work.comment_states,work.comment_revisions FROM anon,authenticated;
 END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  FOREACH table_name IN ARRAY ARRAY['task_extras','task_dependencies','task_reactions','task_files','comment_formats','comment_states','comment_revisions'] LOOP
   EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON work.%I TO work_app',table_name);
   IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='work' AND tablename=table_name AND policyname='work_server') THEN
    EXECUTE format('CREATE POLICY work_server ON work.%I FOR ALL TO work_app USING (true) WITH CHECK (true)',table_name);
   END IF;
  END LOOP;
 END IF;
END $$;
-- Seed imported dependencies once. Subsequent deployments must not restore removed links.
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM work.asana_sources WHERE kind='task') AND NOT EXISTS(SELECT 1 FROM work.auth_settings WHERE key='task-card-dependencies-import-v1') THEN
  INSERT INTO work.task_dependencies(task_id,depends_on)
  SELECT s.object_id,'asana-'||(d->>'gid') FROM work.asana_sources s
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(s.payload::jsonb->'task'->'dependencies',s.payload::jsonb->'dependencies','[]'::jsonb)) d
  JOIN work.tasks t ON t.id=s.object_id
  JOIN work.tasks target ON target.id='asana-'||(d->>'gid')
  WHERE s.kind='task' AND t.id<>target.id ON CONFLICT DO NOTHING;
  INSERT INTO work.auth_settings(key,value) VALUES('task-card-dependencies-import-v1','done');
 END IF;
END $$;
