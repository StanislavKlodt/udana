-- Private outbox. This migration does not enable or publish any rule.
CREATE TABLE IF NOT EXISTS work.project_rules (
 id text PRIMARY KEY, project_id text NOT NULL REFERENCES work.projects(id),
 owner text NOT NULL REFERENCES work.members(id), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 definition jsonb NOT NULL, published jsonb, published_version integer,
 enabled boolean NOT NULL DEFAULT false, deleted boolean NOT NULL DEFAULT false,
 activated_at timestamptz, updated timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_rules_active ON work.project_rules(project_id) WHERE enabled AND NOT deleted;
CREATE TABLE IF NOT EXISTS work.automation_clock_state (
 rule_id text PRIMARY KEY REFERENCES work.project_rules(id), rule_version integer NOT NULL,
 activated_at timestamptz NOT NULL, observed_until timestamptz NOT NULL,
 window_until timestamptz, task_cursor text NOT NULL DEFAULT '', checked_at timestamptz NOT NULL,
 CHECK(window_until IS NULL OR window_until>=observed_until)
);
CREATE TABLE IF NOT EXISTS work.automation_schedule_state (
 rule_id text PRIMARY KEY REFERENCES work.project_rules(id), rule_version integer NOT NULL,
 activated_at timestamptz NOT NULL, next_at timestamptz, checked_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS automation_schedule_due ON work.automation_schedule_state(next_at);
REVOKE ALL ON work.automation_schedule_state FROM PUBLIC;
ALTER TABLE work.automation_schedule_state ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  GRANT SELECT,INSERT,UPDATE,DELETE ON work.automation_schedule_state TO work_app;
  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='work' AND tablename='automation_schedule_state' AND policyname='work_app_private') THEN CREATE POLICY work_app_private ON work.automation_schedule_state FOR ALL TO work_app USING(true) WITH CHECK(true); END IF;
 END IF;
END $$;
REVOKE ALL ON work.automation_clock_state FROM PUBLIC;
ALTER TABLE work.automation_clock_state ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  GRANT SELECT,INSERT,UPDATE,DELETE ON work.automation_clock_state TO work_app;
  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='work' AND tablename='automation_clock_state' AND policyname='work_app_private') THEN CREATE POLICY work_app_private ON work.automation_clock_state FOR ALL TO work_app USING(true) WITH CHECK(true); END IF;
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS work.automation_mutations (
 actor text NOT NULL REFERENCES work.members(id), request_id uuid NOT NULL,
 fingerprint text NOT NULL, result jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor,request_id)
);
REVOKE ALL ON work.automation_mutations FROM PUBLIC;
CREATE TABLE IF NOT EXISTS work.automation_rotations (
 rule_id text NOT NULL REFERENCES work.project_rules(id), action_id uuid NOT NULL,
 members text[] NOT NULL CHECK(cardinality(members)>0), next_position integer NOT NULL CHECK(next_position>=0),
 PRIMARY KEY(rule_id,action_id)
);
CREATE TABLE IF NOT EXISTS work.automation_rotation_assignments (
 root_id uuid NOT NULL, rule_id text NOT NULL REFERENCES work.project_rules(id),
 task_id text NOT NULL REFERENCES work.tasks(id), action_id uuid NOT NULL,
 member_id text NOT NULL REFERENCES work.members(id),
 PRIMARY KEY(root_id,rule_id,task_id,action_id)
);
REVOKE ALL ON work.automation_rotations,work.automation_rotation_assignments FROM PUBLIC;
ALTER TABLE work.automation_rotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.automation_rotation_assignments ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  GRANT SELECT,INSERT,UPDATE,DELETE ON work.automation_rotations,work.automation_rotation_assignments TO work_app;
  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='work' AND tablename='automation_rotations' AND policyname='work_app_private') THEN CREATE POLICY work_app_private ON work.automation_rotations FOR ALL TO work_app USING(true) WITH CHECK(true); END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='work' AND tablename='automation_rotation_assignments' AND policyname='work_app_private') THEN CREATE POLICY work_app_private ON work.automation_rotation_assignments FOR ALL TO work_app USING(true) WITH CHECK(true); END IF;
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS work.automation_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 task_id text NOT NULL REFERENCES work.tasks(id), entity text NOT NULL,
 operation text NOT NULL CHECK(operation IN ('INSERT','UPDATE','DELETE','MANUAL','CLOCK','WEBHOOK','SCHEDULE','TIMER')),
 project_ids text[] NOT NULL, before_row jsonb, after_row jsonb,
 root_id uuid NOT NULL DEFAULT gen_random_uuid(), trace jsonb NOT NULL DEFAULT '[]',
 actor text, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 processed_at timestamptz, attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 available_at timestamptz NOT NULL DEFAULT now(), error text,
 request_key text UNIQUE,
 CHECK(jsonb_typeof(trace)='array' AND jsonb_array_length(trace)<=50)
);
ALTER TABLE work.automation_events ADD COLUMN IF NOT EXISTS context jsonb;
ALTER TABLE work.automation_events ALTER COLUMN task_id DROP NOT NULL;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='work.automation_events'::regclass AND conname='automation_event_subject') THEN
  ALTER TABLE work.automation_events ADD CONSTRAINT automation_event_subject CHECK(task_id IS NOT NULL OR (entity='project_schedule' AND operation='SCHEDULE' AND cardinality(project_ids)=1));
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS automation_events_root_task ON work.automation_events(root_id,task_id,id);
CREATE INDEX IF NOT EXISTS automation_events_pending ON work.automation_events(available_at,id) WHERE processed_at IS NULL;
CREATE INDEX IF NOT EXISTS automation_events_terminal ON work.automation_events(id) WHERE processed_at IS NOT NULL AND error IS NOT NULL;
CREATE INDEX IF NOT EXISTS automation_events_task ON work.automation_events(task_id,id DESC);
CREATE INDEX IF NOT EXISTS automation_manual_rule ON work.automation_events((after_row->>'ruleId'),id DESC) WHERE operation='MANUAL';
CREATE TABLE IF NOT EXISTS work.automation_runs (
 event_id bigint NOT NULL REFERENCES work.automation_events(id),
 rule_id text NOT NULL REFERENCES work.project_rules(id), rule_version integer NOT NULL,
 status text NOT NULL CHECK(status IN ('success','error','skipped')),
 branch_id text, error text, actions jsonb NOT NULL DEFAULT '[]',
 created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(event_id,rule_id)
);
CREATE INDEX IF NOT EXISTS automation_runs_rule ON work.automation_runs(rule_id,created DESC);
CREATE INDEX IF NOT EXISTS automation_runs_cursor ON work.automation_runs(rule_id,event_id DESC);
CREATE TABLE IF NOT EXISTS work.automation_claims (
 root_id uuid NOT NULL, task_id text NOT NULL REFERENCES work.tasks(id),
 rule_id text NOT NULL REFERENCES work.project_rules(id), event_id bigint NOT NULL REFERENCES work.automation_events(id),
 PRIMARY KEY(root_id,task_id,rule_id)
);
REVOKE ALL ON work.project_rules,work.automation_events,work.automation_runs,work.automation_claims FROM PUBLIC;

CREATE OR REPLACE FUNCTION work.automation_context(task text) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,work AS $$
DECLARE source jsonb; captured jsonb; time_values jsonb; id_values jsonb;
BEGIN
 SELECT payload::jsonb INTO source FROM work.asana_sources WHERE kind='task' AND object_id=task LIMIT 1;
 source:=COALESCE(source->'task',source,'{}'::jsonb);
 -- No imported stories, notes, file bytes or credentials in the queue snapshot.
 source:=jsonb_build_object('start_on',source->'start_on','due_at',source->'due_at','start_at',source->'start_at','resource_subtype',source->'resource_subtype','followers',COALESCE(source->'followers','[]'::jsonb),'custom_fields',COALESCE(source->'custom_fields','[]'::jsonb),'approval_status',source->'approval_status');
 SELECT jsonb_build_object('task',to_jsonb(t),'extras',(SELECT payload FROM work.task_extras WHERE task_id=task),'links',COALESCE((SELECT jsonb_agg(to_jsonb(tp)) FROM work.task_projects tp WHERE task_id=task),'[]'::jsonb),'source',source,'members',COALESCE((SELECT jsonb_agg(to_jsonb(m)) FROM work.asana_member_map m),'[]'::jsonb)) INTO captured FROM work.tasks t WHERE t.id=task;
 IF to_regprocedure('work.automation_time_values(text)') IS NOT NULL THEN
  EXECUTE 'SELECT work.automation_time_values($1)' INTO time_values USING task;
  captured:=captured||jsonb_build_object('time',time_values);
 END IF;
 IF to_regprocedure('work.task_ids(text)') IS NOT NULL THEN
  EXECUTE 'SELECT work.task_ids($1)' INTO id_values USING task;
  captured:=captured||jsonb_build_object('ids',id_values);
 END IF;
 RETURN captured;
END $$;
REVOKE ALL ON FUNCTION work.automation_context(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION work.capture_automation_event() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,work AS $$
DECLARE
 previous jsonb; current_row jsonb; task text; projects text[]; captured jsonb;
 inherited_trace jsonb; inherited_root uuid; actor_id text;
BEGIN
 -- No serializing rows or queue work while automations are unused.
 IF NOT EXISTS(SELECT 1 FROM work.project_rules WHERE enabled AND NOT deleted AND published IS NOT NULL) THEN
  RETURN NULL;
 END IF;
 IF TG_OP<>'INSERT' THEN previous:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN current_row:=to_jsonb(NEW); END IF;
 IF TG_OP='UPDATE' AND previous=current_row THEN RETURN NULL; END IF;
 IF TG_TABLE_NAME='tasks' AND TG_OP='DELETE' THEN RETURN NULL; END IF;
 IF TG_TABLE_NAME='tasks' THEN task:=COALESCE(current_row->>'id',previous->>'id');
 ELSE task:=COALESCE(current_row->>'task_id',previous->>'task_id'); END IF;
 SELECT array_agg(DISTINCT project_id) INTO projects FROM (
  SELECT project_id FROM work.task_projects WHERE task_id=task
  UNION SELECT COALESCE(current_row->>'project_id',previous->>'project_id') WHERE TG_TABLE_NAME='task_projects'
 ) memberships WHERE project_id IS NOT NULL;
 IF projects IS NULL OR NOT EXISTS(
  SELECT 1 FROM work.project_rules r JOIN work.projects p ON p.id=r.project_id
  WHERE r.project_id=ANY(projects) AND r.enabled AND NOT r.deleted AND r.published IS NOT NULL AND p.archived=0
 ) THEN RETURN NULL; END IF;
 IF TG_TABLE_NAME IN ('comments','task_files') AND TG_OP<>'INSERT' THEN RETURN NULL; END IF;
 IF TG_TABLE_NAME='task_files' THEN
  -- Files are already stored in task_files; queue only the file identifier/metadata.
  previous:=previous-'data'-'url'; current_row:=current_row-'data'-'url';
 END IF;
 IF TG_TABLE_NAME='comments' THEN previous:=previous-'body'; current_row:=current_row-'body'; END IF;
 inherited_trace:=COALESCE(NULLIF(current_setting('work.automation_trace',true),'')::jsonb,'[]'::jsonb);
 inherited_root:=NULLIF(current_setting('work.automation_root',true),'')::uuid;
 IF inherited_root IS NULL THEN
  inherited_root:=gen_random_uuid();
  PERFORM set_config('work.automation_root',inherited_root::text,true);
 END IF;
 actor_id:=NULLIF(current_setting('work.actor',true),'');
 captured:=work.automation_context(task);
 INSERT INTO work.automation_events(task_id,entity,operation,project_ids,before_row,after_row,root_id,trace,actor,context)
 VALUES(task,TG_TABLE_NAME,TG_OP,projects,previous,current_row,COALESCE(inherited_root,gen_random_uuid()),inherited_trace,actor_id,captured);
 RETURN NULL;
END $$;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  GRANT SELECT,INSERT,UPDATE,DELETE ON work.project_rules,work.automation_events,work.automation_runs,work.automation_claims,work.automation_mutations TO work_app;
  GRANT USAGE ON SEQUENCE work.automation_events_id_seq TO work_app;
  GRANT EXECUTE ON FUNCTION work.capture_automation_event() TO work_app;
  GRANT EXECUTE ON FUNCTION work.automation_context(text) TO work_app;
 END IF;
END $$;
REVOKE ALL ON FUNCTION work.capture_automation_event() FROM PUBLIC;
DO $$
DECLARE target text;
BEGIN
 FOREACH target IN ARRAY ARRAY['tasks','task_extras','task_projects','comments','task_files'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=('work.'||target)::regclass AND tgname='work_automation_capture') THEN
   EXECUTE format('CREATE TRIGGER work_automation_capture AFTER INSERT OR UPDATE OR DELETE ON work.%I FOR EACH ROW EXECUTE FUNCTION work.capture_automation_event()',target);
  END IF;
 END LOOP;
END $$;

-- Derived relationship events are recorded atomically with the original change.
CREATE OR REPLACE FUNCTION work.automation_relationship_state(target text, changed_table text DEFAULT '', previous jsonb DEFAULT NULL, current_row jsonb DEFAULT NULL, before_change boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql SET search_path=pg_catalog,work AS $$
 WITH edges AS (
  SELECT d.task_id,d.depends_on FROM work.task_dependencies d WHERE d.task_id=target AND
   (changed_table<>'task_dependencies' OR NOT (
    (d.task_id=previous->>'task_id' AND d.depends_on=previous->>'depends_on') IS TRUE OR
    (d.task_id=current_row->>'task_id' AND d.depends_on=current_row->>'depends_on') IS TRUE))
  UNION ALL SELECT r->>'task_id',r->>'depends_on' FROM (SELECT CASE WHEN before_change THEN previous ELSE current_row END r) change
   WHERE changed_table='task_dependencies' AND r->>'task_id'=target
 ), task_rows AS (
  SELECT t.id,t.parent_id,t.completed,t.deleted FROM work.tasks t
   WHERE (t.parent_id=target OR t.id IN (SELECT depends_on FROM edges))
   AND (NOT before_change OR changed_table<>'tasks' OR t.id IS DISTINCT FROM COALESCE(current_row->>'id',previous->>'id'))
  UNION ALL SELECT previous->>'id',previous->>'parent_id',(previous->>'completed')::integer,(previous->>'deleted')::integer
   WHERE before_change AND changed_table='tasks' AND previous IS NOT NULL
   AND (previous->>'parent_id'=target OR previous->>'id' IN (SELECT depends_on FROM edges))
 )
 SELECT jsonb_build_object(
  'blocked',EXISTS(SELECT 1 FROM edges JOIN task_rows t ON t.id=edges.depends_on WHERE t.deleted=0 AND t.completed=0),
  'subtaskCount',(SELECT count(*) FROM task_rows WHERE parent_id=target AND deleted=0),
  'subtasksComplete',EXISTS(SELECT 1 FROM task_rows WHERE parent_id=target AND deleted=0)
    AND NOT EXISTS(SELECT 1 FROM task_rows WHERE parent_id=target AND deleted=0 AND completed=0),
  'subtasksIncomplete',EXISTS(SELECT 1 FROM task_rows WHERE parent_id=target AND deleted=0)
    AND NOT EXISTS(SELECT 1 FROM task_rows WHERE parent_id=target AND deleted=0 AND completed=1),
  'subtaskStatusSignature',(SELECT md5(COALESCE(jsonb_agg(jsonb_build_array(id,completed) ORDER BY id)::text,'[]')) FROM task_rows WHERE parent_id=target AND deleted=0)
 );
$$;
REVOKE ALL ON FUNCTION work.automation_relationship_state(text,text,jsonb,jsonb,boolean) FROM PUBLIC;

CREATE OR REPLACE FUNCTION work.capture_automation_relationship() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,work AS $$
DECLARE
 previous jsonb; current_row jsonb; candidates text[]; target text; projects text[];
 prior_state jsonb; next_state jsonb; event_entity text; inherited_trace jsonb; inherited_root uuid;
 modern_subtasks boolean; changed_subtask boolean;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM work.project_rules WHERE enabled AND NOT deleted AND published IS NOT NULL AND
  EXISTS(SELECT 1 FROM jsonb_array_elements(published->'triggers') t WHERE t->>'type' IN ('unblocked','subtasks-completed'))) THEN RETURN NULL; END IF;
 IF TG_OP<>'INSERT' THEN previous:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN current_row:=to_jsonb(NEW); END IF;
 IF TG_TABLE_NAME='tasks' THEN
  IF TG_OP='UPDATE' AND previous->'completed'=current_row->'completed' AND previous->'deleted'=current_row->'deleted' AND previous->'parent_id'=current_row->'parent_id' THEN RETURN NULL; END IF;
  SELECT array_agg(DISTINCT id) INTO candidates FROM (
   SELECT previous->>'parent_id' id UNION SELECT current_row->>'parent_id'
   UNION SELECT task_id FROM work.task_dependencies WHERE depends_on=COALESCE(current_row->>'id',previous->>'id')
  ) affected WHERE id IS NOT NULL;
 ELSE candidates:=ARRAY[previous->>'task_id',current_row->>'task_id']; END IF;
 inherited_trace:=COALESCE(NULLIF(current_setting('work.automation_trace',true),'')::jsonb,'[]'::jsonb);
 inherited_root:=NULLIF(current_setting('work.automation_root',true),'')::uuid;
 IF inherited_root IS NULL THEN inherited_root:=gen_random_uuid();PERFORM set_config('work.automation_root',inherited_root::text,true);END IF;
 FOR target IN SELECT DISTINCT unnest(candidates) LOOP
  IF target IS NULL OR NOT EXISTS(SELECT 1 FROM work.tasks WHERE id=target AND deleted=0) THEN CONTINUE; END IF;
  SELECT array_agg(DISTINCT tp.project_id) INTO projects FROM work.task_projects tp
   JOIN work.project_rules r ON r.project_id=tp.project_id JOIN work.projects p ON p.id=tp.project_id
   WHERE tp.task_id=target AND r.enabled AND NOT r.deleted AND r.published IS NOT NULL AND p.archived=0
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.published->'triggers') t WHERE t->>'type' IN ('unblocked','subtasks-completed'));
  IF projects IS NULL THEN CONTINUE; END IF;
  prior_state:=work.automation_relationship_state(target,TG_TABLE_NAME,previous,current_row,true);
  next_state:=work.automation_relationship_state(target,TG_TABLE_NAME,previous,current_row,false);
  changed_subtask:=TG_TABLE_NAME='tasks' AND TG_OP='UPDATE' AND previous->>'parent_id'=target AND current_row->>'parent_id'=target
   AND previous->'deleted'='0'::jsonb AND current_row->'deleted'='0'::jsonb AND previous->'completed' IS DISTINCT FROM current_row->'completed';
  SELECT EXISTS(SELECT 1 FROM work.project_rules r WHERE r.project_id=ANY(projects) AND r.enabled AND NOT r.deleted AND r.published IS NOT NULL
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.published->'triggers') t WHERE t->>'type'='subtasks-completed' AND t->>'subtaskMode'='all-status')) INTO modern_subtasks;
  next_state:=next_state||jsonb_build_object('subtaskStatusChanged',COALESCE(changed_subtask,false));
  FOREACH event_entity IN ARRAY ARRAY['task_unblocked','subtasks_status'] LOOP
   IF event_entity='task_unblocked' AND NOT (prior_state->'blocked'='true'::jsonb AND next_state->'blocked'='false'::jsonb) THEN CONTINUE; END IF;
   IF event_entity='subtasks_status' THEN
    IF (next_state->>'subtaskCount')::integer=0 THEN CONTINUE; END IF;
    IF prior_state->'subtasksComplete'=next_state->'subtasksComplete'
     AND (NOT modern_subtasks OR NOT COALESCE(changed_subtask,false) AND prior_state->'subtasksIncomplete'=next_state->'subtasksIncomplete') THEN CONTINUE; END IF;
   END IF;
   INSERT INTO work.automation_events(task_id,entity,operation,project_ids,before_row,after_row,root_id,trace,actor,context)
   VALUES(target,event_entity,'UPDATE',projects,prior_state,next_state,inherited_root,inherited_trace,NULLIF(current_setting('work.actor',true),''),work.automation_context(target));
  END LOOP;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION work.capture_automation_relationship() FROM PUBLIC;
DO $$ DECLARE target text;BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  GRANT EXECUTE ON FUNCTION work.automation_relationship_state(text,text,jsonb,jsonb,boolean) TO work_app;
  GRANT EXECUTE ON FUNCTION work.capture_automation_relationship() TO work_app;
 END IF;
 FOREACH target IN ARRAY ARRAY['tasks','task_dependencies'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=('work.'||target)::regclass AND tgname='work_automation_relationship') THEN
   EXECUTE format('CREATE TRIGGER work_automation_relationship AFTER INSERT OR UPDATE OR DELETE ON work.%I FOR EACH ROW EXECUTE FUNCTION work.capture_automation_relationship()',target);
  END IF;
 END LOOP;
END $$;
