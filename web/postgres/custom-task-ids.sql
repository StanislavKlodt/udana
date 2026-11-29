-- Permanent task IDs. Sequences deliberately survive transaction rollback:
-- a failed operation may leave a gap, but can never reuse a published number.
CREATE TABLE IF NOT EXISTS work.task_id_fields (
 field_id text PRIMARY KEY, prefix text NOT NULL UNIQUE CHECK(prefix ~ '^[A-Z0-9]{1,20}$'),
 sequence_name text NOT NULL UNIQUE CHECK(sequence_name ~ '^task_id_[a-f0-9]{32}$')
);
CREATE TABLE IF NOT EXISTS work.task_id_projects (
 project_id text NOT NULL REFERENCES work.projects(id),
 field_id text NOT NULL REFERENCES work.task_id_fields(field_id),
 PRIMARY KEY(project_id,field_id)
);
CREATE TABLE IF NOT EXISTS work.task_id_values (
 field_id text NOT NULL REFERENCES work.task_id_fields(field_id),
 task_id text NOT NULL REFERENCES work.tasks(id), serial bigint NOT NULL CHECK(serial>0),
 value text NOT NULL UNIQUE, PRIMARY KEY(field_id,task_id), UNIQUE(field_id,serial)
);
CREATE INDEX IF NOT EXISTS task_id_values_task ON work.task_id_values(task_id);
-- The old schema did not record membership order. Its initial identity values
-- are only a deterministic baseline, not a reconstruction of Asana history.
ALTER TABLE work.task_projects ADD COLUMN IF NOT EXISTS added_order bigint GENERATED ALWAYS AS IDENTITY;

CREATE OR REPLACE FUNCTION work.register_task_id_field(field text, requested_prefix text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,work AS $$
DECLARE existing work.task_id_fields; normalized text; seq text; highest bigint;
BEGIN
 normalized:=upper(requested_prefix);
 IF field IS NULL OR field='' OR normalized IS NULL OR normalized !~ '^[A-Z0-9]{1,20}$' THEN
  RAISE EXCEPTION 'Invalid task ID prefix' USING ERRCODE='22023';
 END IF;
 SELECT * INTO existing FROM work.task_id_fields WHERE field_id=field;
 IF FOUND THEN
  IF existing.prefix<>normalized THEN RAISE EXCEPTION 'Task ID prefix is immutable' USING ERRCODE='22023'; END IF;
  RETURN;
 END IF;
 seq:='task_id_'||md5(field);
 INSERT INTO work.task_id_fields(field_id,prefix,sequence_name) VALUES(field,normalized,seq);
 EXECUTE format('CREATE SEQUENCE work.%I AS bigint MINVALUE 1 NO CYCLE',seq);
 IF EXISTS(
  SELECT 1 FROM work.tasks t JOIN work.asana_sources s ON s.kind='task' AND s.object_id=t.id
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE((COALESCE(s.payload::jsonb->'task',s.payload::jsonb))->'custom_fields','[]'::jsonb)) c
  WHERE c->>'gid'=field AND COALESCE(c->>'display_value',c->>'text_value','')<>''
  AND COALESCE(c->>'display_value',c->>'text_value') !~ ('^'||normalized||'-[1-9][0-9]*$')
 ) THEN RAISE EXCEPTION 'Invalid imported task ID' USING ERRCODE='22023'; END IF;
 -- Preserve source IDs when first registering an imported field. Invalid or
 -- duplicate source IDs abort registration instead of silently renumbering.
 INSERT INTO work.task_id_values(field_id,task_id,serial,value)
 SELECT field,t.id,substring(v.label from length(normalized)+2)::bigint,v.label
 FROM work.tasks t JOIN work.asana_sources s ON s.kind='task' AND s.object_id=t.id
 CROSS JOIN LATERAL jsonb_array_elements(COALESCE((COALESCE(s.payload::jsonb->'task',s.payload::jsonb))->'custom_fields','[]'::jsonb)) c
 CROSS JOIN LATERAL (SELECT COALESCE(c->>'display_value',c->>'text_value') label) v
 WHERE c->>'gid'=field AND v.label IS NOT NULL AND v.label<>''
 AND v.label ~ ('^'||normalized||'-[1-9][0-9]*$');
 SELECT max(serial) INTO highest FROM work.task_id_values WHERE field_id=field;
 IF highest IS NOT NULL THEN PERFORM setval(format('work.%I',seq)::regclass,highest,true); END IF;
END $$;

CREATE OR REPLACE FUNCTION work.assign_task_id(field text, task text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,work AS $$
DECLARE definition work.task_id_fields; number bigint;
BEGIN
 IF EXISTS(SELECT 1 FROM work.task_id_values WHERE field_id=field AND task_id=task) THEN RETURN; END IF;
 SELECT * INTO STRICT definition FROM work.task_id_fields WHERE field_id=field;
 number:=nextval(format('work.%I',definition.sequence_name)::regclass);
 INSERT INTO work.task_id_values(field_id,task_id,serial,value)
 VALUES(field,task,number,definition.prefix||'-'||number::text)
 ON CONFLICT(field_id,task_id) DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION work.sync_project_task_ids(project text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,work AS $$
DECLARE fields jsonb; item jsonb; definition jsonb; field text; prefix text; member record;
BEGIN
 SELECT value::jsonb INTO fields FROM work.auth_settings WHERE key='project-fields:'||project;
 IF fields IS NULL THEN
  SELECT COALESCE(jsonb_agg(c->'custom_field'),'[]'::jsonb) INTO fields
  FROM work.asana_sources s CROSS JOIN LATERAL jsonb_array_elements(
   COALESCE((COALESCE(s.payload::jsonb->'project',s.payload::jsonb))->'custom_field_settings','[]'::jsonb)) c
  WHERE s.kind='project' AND s.object_id=project;
 END IF;
 DELETE FROM work.task_id_projects WHERE project_id=project;
 FOR item IN SELECT j FROM jsonb_array_elements(COALESCE(fields,'[]'::jsonb)) j LOOP
  field:=COALESCE(item->>'id',item->>'gid');
  SELECT value::jsonb INTO definition FROM work.auth_settings WHERE key='field-definition:'||field;
  item:=COALESCE(definition,item);
  prefix:=COALESCE(item->>'idPrefix',item->>'id_prefix');
  IF prefix IS NOT NULL THEN
   PERFORM work.register_task_id_field(field,prefix);
   INSERT INTO work.task_id_projects(project_id,field_id) VALUES(project,field) ON CONFLICT DO NOTHING;
  END IF;
 END LOOP;
 FOR member IN SELECT tp.task_id,p.field_id FROM work.task_projects tp
  JOIN work.task_id_projects p ON p.project_id=tp.project_id
  WHERE tp.project_id=project ORDER BY tp.added_order,p.field_id LOOP
  PERFORM work.assign_task_id(member.field_id,member.task_id);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION work.capture_task_id_membership() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,work AS $$
DECLARE field text;
BEGIN
 FOR field IN SELECT field_id FROM work.task_id_projects WHERE project_id=NEW.project_id ORDER BY field_id LOOP
  PERFORM work.assign_task_id(field,NEW.task_id);
 END LOOP;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION work.capture_task_id_settings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,work AS $$
DECLARE setting text; definition jsonb;
BEGIN
 setting:=CASE WHEN TG_OP='DELETE' THEN OLD.key ELSE NEW.key END;
 IF setting LIKE 'project-fields:%' THEN
  PERFORM work.sync_project_task_ids(substring(setting from 16));
 ELSIF setting LIKE 'field-definition:%' AND TG_OP<>'DELETE' THEN
  definition:=NEW.value::jsonb;
  IF definition->>'idPrefix' IS NOT NULL THEN
   PERFORM work.register_task_id_field(substring(setting from 18),definition->>'idPrefix');
  END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION work.protect_task_id_value() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,work AS $$
BEGIN
 IF TG_OP='DELETE' OR to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
  RAISE EXCEPTION 'Assigned task IDs are immutable' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION work.task_ids(task text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,work AS $$
 SELECT COALESCE(jsonb_object_agg(f.field_id,v.value),'{}'::jsonb)
 FROM work.task_id_fields f LEFT JOIN work.task_id_values v ON v.field_id=f.field_id AND v.task_id=task
$$;
-- Allocations must precede automation snapshots for the same membership insert.
DROP TRIGGER IF EXISTS work_000_task_ids ON work.task_projects;
CREATE TRIGGER work_000_task_ids AFTER INSERT OR UPDATE OF task_id,project_id ON work.task_projects
 FOR EACH ROW EXECUTE FUNCTION work.capture_task_id_membership();
DROP TRIGGER IF EXISTS work_task_id_settings ON work.auth_settings;
CREATE TRIGGER work_task_id_settings AFTER INSERT OR UPDATE OF value OR DELETE ON work.auth_settings
 FOR EACH ROW EXECUTE FUNCTION work.capture_task_id_settings();
DROP TRIGGER IF EXISTS work_task_id_immutable ON work.task_id_values;
CREATE TRIGGER work_task_id_immutable BEFORE UPDATE OR DELETE ON work.task_id_values
 FOR EACH ROW EXECUTE FUNCTION work.protect_task_id_value();

REVOKE ALL ON work.task_id_fields,work.task_id_projects,work.task_id_values FROM PUBLIC;
REVOKE ALL ON FUNCTION work.register_task_id_field(text,text),work.assign_task_id(text,text),work.sync_project_task_ids(text),work.capture_task_id_membership(),work.capture_task_id_settings(),work.protect_task_id_value(),work.task_ids(text) FROM PUBLIC;
ALTER TABLE work.task_id_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.task_id_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.task_id_values ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE target text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  FOREACH target IN ARRAY ARRAY['task_id_fields','task_id_projects','task_id_values'] LOOP
   EXECUTE format('GRANT SELECT ON work.%I TO work_app',target);
   IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='work' AND tablename=target AND policyname='work_app_private') THEN
    EXECUTE format('CREATE POLICY work_app_private ON work.%I FOR SELECT TO work_app USING(true)',target);
   END IF;
  END LOOP;
  GRANT USAGE ON SEQUENCE work.task_projects_added_order_seq TO work_app;
  GRANT EXECUTE ON FUNCTION work.task_ids(text) TO work_app;
 END IF;
END $$;
-- Idempotent upgrade, including projects whose fields came from Asana.
DO $$ DECLARE project text; BEGIN
 FOR project IN SELECT id FROM work.projects ORDER BY id LOOP PERFORM work.sync_project_task_ids(project); END LOOP;
END $$;
