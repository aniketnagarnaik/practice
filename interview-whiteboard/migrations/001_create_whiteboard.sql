create table if not exists whiteboard_state (
  id integer primary key default 1 check (id = 1),
  notes text not null default '',
  diagram_json jsonb not null default '{"type":"excalidraw","version":2,"source":"interview-whiteboard","elements":[],"appState":{},"files":{}}'::jsonb,
  diagram_png bytea,
  timer_remaining_ms integer not null default 2700000,
  timer_running boolean not null default false,
  timer_updated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into whiteboard_state (id)
values (1)
on conflict (id) do nothing;
