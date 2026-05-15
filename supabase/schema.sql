create extension if not exists "pgcrypto";
create table if not exists public.agencies (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  name text not null,
  email text not null,
  phone text,
  location text,
  vehicle_count integer not null default 0,
  risk_status text not null default 'low' check (risk_status in ('low', 'medium', 'high')),
  created_at timestamptz not null default now()
);

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  agency_id uuid references public.agencies(id) on delete set null,
  role text not null default 'agency_manager' check (role in ('admin', 'agency_manager', 'mechanic', 'viewer')),
  created_at timestamptz not null default now()
);

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid references public.agencies(id) on delete set null,
  agency_name text,
  name text not null,
  plate_number text not null unique,
  make text,
  model text,
  vehicle_type text,
  status text not null default 'active' check (status in ('active', 'maintenance', 'inactive')),
  health_score integer not null default 80,
  mileage integer not null default 0,
  mileage_since_last_service integer not null default 0,
  last_service_date date,
  brake_condition text not null default 'good' check (brake_condition in ('good', 'fair', 'poor')),
  tire_condition text not null default 'good' check (tire_condition in ('good', 'fair', 'poor')),
  battery_age integer not null default 0,
  vehicle_age integer not null default 0,
  driver_complaint text,
  driver_phone text,
  alerts_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  client_reference text unique,
  agency_id uuid references public.agencies(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  vehicle_plate text,
  vehicle_name text,
  type text not null default 'info',
  component text not null default 'maintenance',
  message text not null,
  severity text not null default 'low' check (severity in ('low', 'medium', 'high', 'critical')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'resolved', 'active')),
  alert_type text,
  last_sent_at timestamptz,
  cooldown_hours integer not null default 24,
  recipient_phone text,
  provider_message_sid text,
  error_message text,
  created_at timestamptz not null default now()
);

create table if not exists public.predictions (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid references public.agencies(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete cascade,
  vehicle_plate text,
  score integer not null default 0,
  level text not null default 'low' check (level in ('low', 'medium', 'high', 'critical')),
  reasons jsonb not null default '[]'::jsonb,
  recommended_action text,
  created_at timestamptz not null default now()
);

create table if not exists public.fraud_logs (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid references public.agencies(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete cascade,
  vehicle_plate text,
  fraud_score integer not null default 0,
  fraud_status text not null default 'safe' check (fraud_status in ('safe', 'suspicious', 'high risk')),
  label text not null default 'No part swap signal detected',
  reasons jsonb not null default '[]'::jsonb,
  flagged_parts jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  client_reference text unique,
  agency_id uuid references public.agencies(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  vehicle_plate text,
  vehicle_name text,
  sender_phone text,
  recipient_phone text,
  direction text not null default 'inbound' check (direction in ('inbound', 'outbound')),
  message text not null,
  status text not null default 'received' check (status in ('received', 'pending', 'sent', 'failed')),
  risk_score integer,
  risk_level text check (risk_level in ('low', 'medium', 'high', 'critical')),
  recommended_action text,
  provider_message_sid text,
  error_message text,
  created_at timestamptz not null default now()
);

create table if not exists public.vehicle_compliance (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid references public.agencies(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete cascade,
  vehicle_plate text not null,
  vehicle_name text,
  agency_name text,
  insurance_expiry date,
  psv_expiry date,
  ntsa_inspection_expiry date,
  reminder_phone text,
  reminder_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.users add column if not exists agency_id uuid references public.agencies(id) on delete set null;
alter table public.users add column if not exists role text not null default 'agency_manager' check (role in ('admin', 'agency_manager', 'mechanic', 'viewer'));
alter table public.agencies add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid();
alter table public.agencies alter column created_by set default auth.uid();
alter table public.alerts add column if not exists agency_id uuid references public.agencies(id) on delete set null;
alter table public.vehicles add column if not exists vehicle_type text;
alter table public.vehicles add column if not exists driver_phone text;
alter table public.alerts add column if not exists alert_type text;
alter table public.alerts add column if not exists last_sent_at timestamptz;
alter table public.alerts add column if not exists cooldown_hours integer not null default 24;
alter table public.alerts add column if not exists recipient_phone text;
alter table public.alerts add column if not exists provider_message_sid text;
alter table public.alerts add column if not exists error_message text;
alter table public.predictions add column if not exists agency_id uuid references public.agencies(id) on delete cascade;
alter table public.fraud_logs add column if not exists agency_id uuid references public.agencies(id) on delete cascade;
alter table public.whatsapp_messages add column if not exists agency_id uuid references public.agencies(id) on delete set null;
alter table public.whatsapp_messages add column if not exists recipient_phone text;
alter table public.whatsapp_messages add column if not exists provider_message_sid text;
alter table public.whatsapp_messages add column if not exists error_message text;
alter table public.vehicle_compliance add column if not exists agency_id uuid references public.agencies(id) on delete cascade;

update public.alerts a
set agency_id = v.agency_id
from public.vehicles v
where a.vehicle_id = v.id and a.agency_id is null;

update public.predictions p
set agency_id = v.agency_id
from public.vehicles v
where p.vehicle_id = v.id and p.agency_id is null;

update public.fraud_logs f
set agency_id = v.agency_id
from public.vehicles v
where f.vehicle_id = v.id and f.agency_id is null;

update public.whatsapp_messages w
set agency_id = v.agency_id
from public.vehicles v
where w.vehicle_id = v.id and w.agency_id is null;

update public.vehicle_compliance c
set agency_id = v.agency_id
from public.vehicles v
where c.vehicle_id = v.id and c.agency_id is null;

create index if not exists agencies_created_at_idx on public.agencies(created_at desc);
create index if not exists agencies_created_by_idx on public.agencies(created_by);
create index if not exists users_agency_id_idx on public.users(agency_id);
create index if not exists vehicles_agency_id_idx on public.vehicles(agency_id);
create index if not exists vehicles_agency_name_idx on public.vehicles(agency_name);
create index if not exists vehicles_plate_number_idx on public.vehicles(plate_number);
create index if not exists alerts_vehicle_id_idx on public.alerts(vehicle_id);
create index if not exists alerts_agency_id_idx on public.alerts(agency_id);
create index if not exists alerts_client_reference_idx on public.alerts(client_reference);
create index if not exists alerts_created_at_idx on public.alerts(created_at desc);
create index if not exists alerts_scheduler_cooldown_idx on public.alerts(agency_id, vehicle_id, alert_type, last_sent_at desc);
create index if not exists alerts_scheduler_plate_cooldown_idx on public.alerts(agency_id, vehicle_plate, alert_type, last_sent_at desc);
create index if not exists predictions_vehicle_id_idx on public.predictions(vehicle_id);
create index if not exists predictions_agency_id_idx on public.predictions(agency_id);
create index if not exists fraud_logs_vehicle_id_idx on public.fraud_logs(vehicle_id);
create index if not exists fraud_logs_agency_id_idx on public.fraud_logs(agency_id);
create index if not exists whatsapp_messages_vehicle_id_idx on public.whatsapp_messages(vehicle_id);
create index if not exists whatsapp_messages_agency_id_idx on public.whatsapp_messages(agency_id);
create index if not exists whatsapp_messages_client_reference_idx on public.whatsapp_messages(client_reference);
create index if not exists vehicle_compliance_vehicle_id_idx on public.vehicle_compliance(vehicle_id);
create index if not exists vehicle_compliance_agency_id_idx on public.vehicle_compliance(agency_id);
create index if not exists vehicle_compliance_plate_idx on public.vehicle_compliance(vehicle_plate);

create or replace function public.current_agency_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select agency_id from public.users where id = auth.uid()
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.users where id = auth.uid()
$$;

alter table public.users enable row level security;
alter table public.agencies enable row level security;
alter table public.vehicles enable row level security;
alter table public.alerts enable row level security;
alter table public.predictions enable row level security;
alter table public.fraud_logs enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.vehicle_compliance enable row level security;

drop policy if exists "FleetGuardAI can read agencies" on public.agencies;
drop policy if exists "FleetGuardAI can create agencies" on public.agencies;
drop policy if exists "FleetGuardAI can update agencies" on public.agencies;
drop policy if exists "FleetGuardAI can read vehicles" on public.vehicles;
drop policy if exists "FleetGuardAI can create vehicles" on public.vehicles;
drop policy if exists "FleetGuardAI can update vehicles" on public.vehicles;
drop policy if exists "FleetGuardAI can read alerts" on public.alerts;
drop policy if exists "FleetGuardAI can create alerts" on public.alerts;
drop policy if exists "FleetGuardAI can update alerts" on public.alerts;
drop policy if exists "FleetGuardAI can read predictions" on public.predictions;
drop policy if exists "FleetGuardAI can create predictions" on public.predictions;
drop policy if exists "FleetGuardAI can read fraud logs" on public.fraud_logs;
drop policy if exists "FleetGuardAI can create fraud logs" on public.fraud_logs;
drop policy if exists "FleetGuardAI can read whatsapp messages" on public.whatsapp_messages;
drop policy if exists "FleetGuardAI can create whatsapp messages" on public.whatsapp_messages;
drop policy if exists "FleetGuardAI can update whatsapp messages" on public.whatsapp_messages;
drop policy if exists "FleetGuardAI can read vehicle compliance" on public.vehicle_compliance;
drop policy if exists "FleetGuardAI can create vehicle compliance" on public.vehicle_compliance;
drop policy if exists "FleetGuardAI can update vehicle compliance" on public.vehicle_compliance;

drop policy if exists "FleetGuardAI users can read own profile" on public.users;
create policy "FleetGuardAI users can read own profile" on public.users
  for select to authenticated using (id = auth.uid());

drop policy if exists "FleetGuardAI users can create own profile" on public.users;
create policy "FleetGuardAI users can create own profile" on public.users
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "FleetGuardAI users can update own profile" on public.users;
create policy "FleetGuardAI users can update own profile" on public.users
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "FleetGuardAI users can read own agency" on public.agencies;
create policy "FleetGuardAI users can read own agency" on public.agencies
  for select to authenticated using (id = public.current_agency_id() or created_by = auth.uid());

drop policy if exists "FleetGuardAI authenticated users can create agency" on public.agencies;
drop policy if exists "FleetGuardAI authenticated users can create first agency" on public.agencies;
create policy "FleetGuardAI authenticated users can create first agency" on public.agencies
  for insert to authenticated with check (
    auth.uid() is not null
    and created_by = auth.uid()
    and public.current_agency_id() is null
  );

drop policy if exists "FleetGuardAI users can update own agency" on public.agencies;
create policy "FleetGuardAI users can update own agency" on public.agencies
  for update to authenticated using (id = public.current_agency_id()) with check (id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can read agency vehicles" on public.vehicles;
create policy "FleetGuardAI users can read agency vehicles" on public.vehicles
  for select to authenticated using (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can create agency vehicles" on public.vehicles;
create policy "FleetGuardAI users can create agency vehicles" on public.vehicles
  for insert to authenticated with check (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can update agency vehicles" on public.vehicles;
create policy "FleetGuardAI users can update agency vehicles" on public.vehicles
  for update to authenticated using (agency_id = public.current_agency_id()) with check (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can read agency alerts" on public.alerts;
create policy "FleetGuardAI users can read agency alerts" on public.alerts
  for select to authenticated using (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can create agency alerts" on public.alerts;
create policy "FleetGuardAI users can create agency alerts" on public.alerts
  for insert to authenticated with check (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can update agency alerts" on public.alerts;
create policy "FleetGuardAI users can update agency alerts" on public.alerts
  for update to authenticated using (agency_id = public.current_agency_id()) with check (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can read agency predictions" on public.predictions;
create policy "FleetGuardAI users can read agency predictions" on public.predictions
  for select to authenticated using (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can create agency predictions" on public.predictions;
create policy "FleetGuardAI users can create agency predictions" on public.predictions
  for insert to authenticated with check (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can read agency fraud logs" on public.fraud_logs;
create policy "FleetGuardAI users can read agency fraud logs" on public.fraud_logs
  for select to authenticated using (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can create agency fraud logs" on public.fraud_logs;
create policy "FleetGuardAI users can create agency fraud logs" on public.fraud_logs
  for insert to authenticated with check (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can read agency whatsapp messages" on public.whatsapp_messages;
create policy "FleetGuardAI users can read agency whatsapp messages" on public.whatsapp_messages
  for select to authenticated using (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can create agency whatsapp messages" on public.whatsapp_messages;
create policy "FleetGuardAI users can create agency whatsapp messages" on public.whatsapp_messages
  for insert to authenticated with check (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can update agency whatsapp messages" on public.whatsapp_messages;
create policy "FleetGuardAI users can update agency whatsapp messages" on public.whatsapp_messages
  for update to authenticated using (agency_id = public.current_agency_id()) with check (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can read agency compliance" on public.vehicle_compliance;
create policy "FleetGuardAI users can read agency compliance" on public.vehicle_compliance
  for select to authenticated using (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can create agency compliance" on public.vehicle_compliance;
create policy "FleetGuardAI users can create agency compliance" on public.vehicle_compliance
  for insert to authenticated with check (agency_id = public.current_agency_id());

drop policy if exists "FleetGuardAI users can update agency compliance" on public.vehicle_compliance;
create policy "FleetGuardAI users can update agency compliance" on public.vehicle_compliance
  for update to authenticated using (agency_id = public.current_agency_id()) with check (agency_id = public.current_agency_id());
