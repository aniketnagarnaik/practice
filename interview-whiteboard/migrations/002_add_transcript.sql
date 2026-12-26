alter table whiteboard_state
  add column if not exists transcript_json jsonb not null default '[]'::jsonb;
