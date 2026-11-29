-- Private schema: never exposed through the Supabase Data API.
CREATE SCHEMA IF NOT EXISTS work;
REVOKE ALL ON SCHEMA work FROM PUBLIC;
CREATE TABLE IF NOT EXISTS work."members" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"created" text NOT NULL
);
CREATE TABLE IF NOT EXISTS work."projects" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"color" text NOT NULL,
	"archived" integer DEFAULT 0 NOT NULL,
	"created" text NOT NULL
);
CREATE TABLE IF NOT EXISTS work."sections" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	FOREIGN KEY ("project_id") REFERENCES work."projects"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"assignee" text,
	"due" text,
	"completed" integer DEFAULT 0 NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"parent_id" text,
	"tags" text DEFAULT '' NOT NULL,
	"author" text NOT NULL,
	"created" text NOT NULL,
	"updated" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted" integer DEFAULT 0 NOT NULL,
	FOREIGN KEY ("assignee") REFERENCES work."members"("id") ON UPDATE no action ON DELETE no action,
	FOREIGN KEY ("author") REFERENCES work."members"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."task_projects" (
	"task_id" text NOT NULL,
	"project_id" text NOT NULL,
	"section_id" text NOT NULL,
	PRIMARY KEY("task_id", "project_id"),
	FOREIGN KEY ("task_id") REFERENCES work."tasks"("id") ON UPDATE no action ON DELETE no action,
	FOREIGN KEY ("project_id") REFERENCES work."projects"("id") ON UPDATE no action ON DELETE no action,
	FOREIGN KEY ("section_id") REFERENCES work."sections"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."comments" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"author" text NOT NULL,
	"body" text NOT NULL,
	"created" text NOT NULL,
	FOREIGN KEY ("task_id") REFERENCES work."tasks"("id") ON UPDATE no action ON DELETE no action,
	FOREIGN KEY ("author") REFERENCES work."members"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."events" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text,
	"author" text NOT NULL,
	"body" text NOT NULL,
	"created" text NOT NULL,
	FOREIGN KEY ("task_id") REFERENCES work."tasks"("id") ON UPDATE no action ON DELETE no action,
	FOREIGN KEY ("author") REFERENCES work."members"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."inbox" (
	"event_id" text NOT NULL,
	"user_id" text NOT NULL,
	"seen" integer DEFAULT 0 NOT NULL,
	"archived" integer DEFAULT 0 NOT NULL,
	"saved" integer DEFAULT 0 NOT NULL,
	PRIMARY KEY("event_id", "user_id"),
	FOREIGN KEY ("event_id") REFERENCES work."events"("id") ON UPDATE no action ON DELETE no action,
	FOREIGN KEY ("user_id") REFERENCES work."members"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."portfolios" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
CREATE TABLE IF NOT EXISTS work."portfolio_projects" (
	"portfolio_id" text NOT NULL,
	"project_id" text NOT NULL,
	PRIMARY KEY("portfolio_id", "project_id"),
	FOREIGN KEY ("portfolio_id") REFERENCES work."portfolios"("id") ON UPDATE no action ON DELETE no action,
	FOREIGN KEY ("project_id") REFERENCES work."projects"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"active" integer DEFAULT 1 NOT NULL,
	"must_change" integer DEFAULT 1 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	FOREIGN KEY ("id") REFERENCES work."members"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."auth_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL
);
CREATE TABLE IF NOT EXISTS work."login_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"until" bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS work."auth_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires" bigint NOT NULL,
	"version" integer NOT NULL,
	FOREIGN KEY ("user_id") REFERENCES work."accounts"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."asana_attachments" (
	"id" text PRIMARY KEY NOT NULL,
	"parent_id" text NOT NULL,
	"name" text NOT NULL,
	"url" text,
	"host" text NOT NULL,
	"created" text,
	"storage_key" text,
	"content_type" text,
	"size" integer
);
CREATE TABLE IF NOT EXISTS work."asana_member_map" (
	"source_id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	FOREIGN KEY ("member_id") REFERENCES work."members"("id") ON UPDATE no action ON DELETE no action
);
CREATE TABLE IF NOT EXISTS work."asana_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"object_id" text NOT NULL,
	"payload" text NOT NULL
);
CREATE INDEX IF NOT EXISTS "comments_task" ON work."comments" ("task_id");
CREATE INDEX IF NOT EXISTS "task_projects_project" ON work."task_projects" ("project_id");
CREATE INDEX IF NOT EXISTS "tasks_assignee" ON work."tasks" ("assignee");
CREATE INDEX IF NOT EXISTS "tasks_parent" ON work."tasks" ("parent_id");
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_username_unique" ON work."accounts" ("username");
CREATE INDEX IF NOT EXISTS "session_user" ON work."auth_sessions" ("user_id");
CREATE INDEX IF NOT EXISTS "session_expiry" ON work."auth_sessions" ("expires");
CREATE INDEX IF NOT EXISTS "asana_source_object" ON work."asana_sources" ("object_id");
ALTER TABLE work."members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."projects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."sections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."task_projects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."inbox" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."portfolios" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."portfolio_projects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."auth_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."login_limits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."auth_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."asana_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."asana_member_map" ENABLE ROW LEVEL SECURITY;
ALTER TABLE work."asana_sources" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA work FROM PUBLIC;
