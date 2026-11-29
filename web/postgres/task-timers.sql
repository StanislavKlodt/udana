-- Timers reuse the private settings table; only the private outbox gains an event.
ALTER TABLE work.automation_events DROP CONSTRAINT IF EXISTS automation_events_operation_check;
ALTER TABLE work.automation_events ADD CONSTRAINT automation_events_operation_check
 CHECK(operation IN ('INSERT','UPDATE','DELETE','MANUAL','CLOCK','WEBHOOK','SCHEDULE','TIMER'));
CREATE INDEX IF NOT EXISTS work_task_timer_state ON work.auth_settings((value::jsonb->'timer'->>'state'))
 WHERE key LIKE 'task-timer:%';
