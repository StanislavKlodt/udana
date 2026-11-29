-- Private server-side storage; no anonymous/public access.
CREATE TABLE IF NOT EXISTS work.knowledge_folders (
 id text PRIMARY KEY, name text NOT NULL, author text NOT NULL REFERENCES work.members(id), created text NOT NULL
);
CREATE TABLE IF NOT EXISTS work.knowledge_pages (
 id text PRIMARY KEY, title text NOT NULL, html text NOT NULL DEFAULT '', body text NOT NULL DEFAULT '',
 author text NOT NULL REFERENCES work.members(id), editor text NOT NULL REFERENCES work.members(id),
 access text NOT NULL DEFAULT 'team' CHECK(access IN ('team','private','selected')),
 participants text[] NOT NULL DEFAULT '{}', projects text[] NOT NULL DEFAULT '{}',
 folder_id text REFERENCES work.knowledge_folders(id) ON DELETE SET NULL,
 version integer NOT NULL DEFAULT 1, deleted integer NOT NULL DEFAULT 0 CHECK(deleted IN(0,1)),
 created text NOT NULL, updated text NOT NULL
);
CREATE INDEX IF NOT EXISTS knowledge_pages_author ON work.knowledge_pages(author);
CREATE INDEX IF NOT EXISTS knowledge_pages_updated ON work.knowledge_pages(updated DESC);
CREATE INDEX IF NOT EXISTS knowledge_pages_folder ON work.knowledge_pages(folder_id);
CREATE INDEX IF NOT EXISTS knowledge_pages_participants ON work.knowledge_pages USING gin(participants);
CREATE INDEX IF NOT EXISTS knowledge_pages_projects ON work.knowledge_pages USING gin(projects);
CREATE TABLE IF NOT EXISTS work.knowledge_stars (
 page_id text REFERENCES work.knowledge_pages(id) ON DELETE CASCADE,
 member_id text REFERENCES work.members(id), PRIMARY KEY(page_id,member_id)
);
CREATE INDEX IF NOT EXISTS knowledge_stars_member ON work.knowledge_stars(member_id);
CREATE TABLE IF NOT EXISTS work.knowledge_revisions (
 page_id text REFERENCES work.knowledge_pages(id) ON DELETE CASCADE, version integer NOT NULL,
 title text NOT NULL, html text NOT NULL, editor text REFERENCES work.members(id), created text NOT NULL,
 PRIMARY KEY(page_id,version)
);
CREATE TABLE IF NOT EXISTS work.knowledge_comments (
 id text PRIMARY KEY, page_id text NOT NULL REFERENCES work.knowledge_pages(id), author text NOT NULL REFERENCES work.members(id),
 body text NOT NULL, version integer NOT NULL DEFAULT 1, deleted integer NOT NULL DEFAULT 0,
 created text NOT NULL, updated text NOT NULL
);
CREATE INDEX IF NOT EXISTS knowledge_comments_page ON work.knowledge_comments(page_id,created);
CREATE TABLE IF NOT EXISTS work.knowledge_files (
 id text PRIMARY KEY, page_id text NOT NULL REFERENCES work.knowledge_pages(id), author text NOT NULL REFERENCES work.members(id),
 name text NOT NULL, data bytea, url text, size bigint NOT NULL DEFAULT 0, deleted integer NOT NULL DEFAULT 0,
 created text NOT NULL, CHECK(data IS NOT NULL OR url IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS knowledge_files_page ON work.knowledge_files(page_id);
REVOKE ALL ON work.knowledge_pages,work.knowledge_folders,work.knowledge_stars,work.knowledge_revisions,work.knowledge_comments,work.knowledge_files FROM PUBLIC;
DO $$ DECLARE t text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  FOREACH t IN ARRAY ARRAY['knowledge_pages','knowledge_folders','knowledge_stars','knowledge_revisions','knowledge_comments','knowledge_files'] LOOP
   EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON work.%I TO work_app',t);
  END LOOP;
 END IF;
END $$;
