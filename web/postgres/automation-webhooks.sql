-- Private bearer hashes and immutable request receipts; no token is issued here.
CREATE TABLE IF NOT EXISTS work.access_tokens (
 id text PRIMARY KEY, actor text NOT NULL REFERENCES work.accounts(id), name text NOT NULL,
 prefix text NOT NULL, token_hash text UNIQUE NOT NULL, account_version integer NOT NULL,
 request_id uuid NOT NULL, request_fingerprint text NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz, revoked_at timestamptz, UNIQUE(actor,request_id)
);
CREATE TABLE IF NOT EXISTS work.automation_webhooks (
 trigger_id uuid PRIMARY KEY, rule_id text NOT NULL, project_id text NOT NULL REFERENCES work.projects(id),
 owner text NOT NULL REFERENCES work.accounts(id), sample jsonb, sample_task text REFERENCES work.tasks(id) ON DELETE SET NULL,
 received_at timestamptz, pending boolean NOT NULL DEFAULT true, created timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS automation_webhooks_rule ON work.automation_webhooks(rule_id);
CREATE TABLE IF NOT EXISTS work.automation_webhook_requests (
 actor text NOT NULL REFERENCES work.accounts(id), request_key text NOT NULL, fingerprint text NOT NULL,
 result jsonb NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(actor,request_key)
);
REVOKE ALL ON work.access_tokens,work.automation_webhooks,work.automation_webhook_requests FROM PUBLIC;
ALTER TABLE work.access_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.automation_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE work.automation_webhook_requests ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE target text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='work_app') THEN
  FOREACH target IN ARRAY ARRAY['access_tokens','automation_webhooks','automation_webhook_requests'] LOOP
   EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON work.%I TO work_app',target);
   IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='work' AND tablename=target AND policyname='work_app_private') THEN
    EXECUTE format('CREATE POLICY work_app_private ON work.%I FOR ALL TO work_app USING(true) WITH CHECK(true)',target);
   END IF;
  END LOOP;
 END IF;
END $$;
