CREATE TABLE IF NOT EXISTS work.project_forms (
 id text PRIMARY KEY,
 project_id text NOT NULL REFERENCES work.projects(id),
 owner text NOT NULL REFERENCES work.members(id),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 definition jsonb NOT NULL,
 published jsonb,
 published_version integer,
 slug text NOT NULL UNIQUE,
 enabled boolean NOT NULL DEFAULT false,
 deleted boolean NOT NULL DEFAULT false,
 updated text NOT NULL
);
CREATE INDEX IF NOT EXISTS project_forms_project_idx ON work.project_forms(project_id,deleted);
CREATE TABLE IF NOT EXISTS work.form_submissions (
 id text PRIMARY KEY,
 form_id text NOT NULL REFERENCES work.project_forms(id),
 task_id text NOT NULL REFERENCES work.tasks(id),
 form_version integer NOT NULL,
 definition jsonb NOT NULL,
 answers jsonb NOT NULL,
 signature text NOT NULL,
 actor text NOT NULL,
 created text NOT NULL
);
CREATE INDEX IF NOT EXISTS form_submissions_form_idx ON work.form_submissions(form_id,created DESC);
