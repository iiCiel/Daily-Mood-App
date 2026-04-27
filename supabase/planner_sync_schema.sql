-- Run this in the Supabase SQL editor before using planner sync.
-- This is local-first sync storage for the phone app and Expo web app.

create table if not exists public.entries (
  id text primary key,
  date text not null unique,
  mood integer not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.planner_projects (
  id text primary key,
  name text not null,
  color text default '#4A7856',
  status text not null default 'active',
  notes text,
  archived boolean not null default false,
  google_calendar_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.planner_task_lists (
  id text primary key,
  project_id text references public.planner_projects(id) on delete set null,
  title text not null,
  color text default '#4A7856',
  position integer not null default 0,
  archived boolean not null default false,
  google_task_list_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.planner_tasks (
  id text primary key,
  project_id text references public.planner_projects(id) on delete set null,
  list_id text references public.planner_task_lists(id) on delete set null,
  title text not null,
  notes text,
  due_date date,
  completed boolean not null default false,
  target_pomodoros integer not null default 1,
  position integer not null default 0,
  google_task_id text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.planner_calendar_events (
  id text primary key,
  project_id text references public.planner_projects(id) on delete set null,
  title text not null,
  notes text,
  event_date date not null,
  start_at text,
  end_at text,
  all_day boolean not null default true,
  google_event_id text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists planner_task_lists_project_idx on public.planner_task_lists(project_id);
create index if not exists planner_tasks_list_idx on public.planner_tasks(list_id);
create index if not exists planner_tasks_project_idx on public.planner_tasks(project_id);
create index if not exists planner_tasks_due_idx on public.planner_tasks(due_date);
create index if not exists planner_calendar_events_date_idx on public.planner_calendar_events(event_date);

-- Personal-app mode: allow your anon key to sync after you paste it into the app.
-- For a shared/multi-user app, replace these permissive policies with authenticated user_id policies.
alter table public.entries enable row level security;
alter table public.planner_projects enable row level security;
alter table public.planner_task_lists enable row level security;
alter table public.planner_tasks enable row level security;
alter table public.planner_calendar_events enable row level security;

drop policy if exists "entries_sync" on public.entries;
drop policy if exists "planner_projects_sync" on public.planner_projects;
drop policy if exists "planner_task_lists_sync" on public.planner_task_lists;
drop policy if exists "planner_tasks_sync" on public.planner_tasks;
drop policy if exists "planner_calendar_events_sync" on public.planner_calendar_events;

create policy "entries_sync" on public.entries
  for all using (true) with check (true);
create policy "planner_projects_sync" on public.planner_projects
  for all using (true) with check (true);
create policy "planner_task_lists_sync" on public.planner_task_lists
  for all using (true) with check (true);
create policy "planner_tasks_sync" on public.planner_tasks
  for all using (true) with check (true);
create policy "planner_calendar_events_sync" on public.planner_calendar_events
  for all using (true) with check (true);
