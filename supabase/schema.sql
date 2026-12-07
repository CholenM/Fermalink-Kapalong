-- ============================================================================
-- Fermalink Kapalong — Supabase (PostgreSQL) Schema, OTA & Device Ingest RPC
-- Run this entire script once in your Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABLES
-- ============================================================================

create table if not exists public.firmware_releases (
  id              uuid primary key default gen_random_uuid(),
  version         text not null unique,
  notes           text default '',
  file_path       text not null,
  download_url    text not null,
  file_size_bytes bigint,
  created_by      text default '',
  created_at      timestamptz not null default now()
);

create table if not exists public.loggers (
  id                   uuid primary key default gen_random_uuid(),
  logger_number        integer not null unique,
  name                 text not null,
  device_key           text not null default encode(gen_random_bytes(16), 'hex'),
  logging_interval_sec integer not null default 900 check (logging_interval_sec >= 10),

  -- Live single-probe snapshot (no fermentation range classification)
  temperature          double precision,
  probe_ok             boolean not null default false,
  trend                text not null default 'STABLE',

  -- MicroSD failsafe & connectivity health
  sd_ok                boolean not null default false,
  sd_buffered_count    integer not null default 0,
  last_seen_at         timestamptz,
  last_recorded_at     timestamptz,

  -- ESP32-S3 Firmware & OTA state
  firmware_version     text not null default '1.0.0',
  target_firmware_id   uuid references public.firmware_releases(id) on delete set null,
  ota_status           text not null default 'idle',
  ota_message          text default '',
  ota_updated_at       timestamptz,

  -- Active batch pointer (nullable; FK added after batches table creation)
  active_batch_id      uuid,
  created_at           timestamptz not null default now()
);

create table if not exists public.batches (
  id                   uuid primary key default gen_random_uuid(),
  logger_id            uuid not null references public.loggers(id) on delete cascade,
  logger_number        integer not null,
  batch_name           text not null,
  batch_code           text not null default '',
  weight_kg            numeric(10, 2) check (weight_kg is null or weight_kg >= 0),
  notes                text default '',
  started_at           timestamptz not null default now(),
  ended_at             timestamptz,
  is_active            boolean not null default true,
  created_at           timestamptz not null default now()
);

-- Link loggers.active_batch_id -> batches.id
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'loggers_active_batch_id_fkey'
  ) then
    alter table public.loggers
      add constraint loggers_active_batch_id_fkey
      foreign key (active_batch_id)
      references public.batches(id)
      on delete set null;
  end if;
end $$;

create table if not exists public.readings (
  id                   bigserial primary key,
  batch_id             uuid not null references public.batches(id) on delete cascade,
  logger_id            uuid not null references public.loggers(id) on delete cascade,
  recorded_at          timestamptz not null default now(),
  temperature          double precision not null
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

create index if not exists idx_batches_logger_active
  on public.batches (logger_id, is_active);

create index if not exists idx_batches_started_at
  on public.batches (started_at desc);

create index if not exists idx_readings_batch_recorded
  on public.readings (batch_id, recorded_at asc);

create index if not exists idx_readings_logger_recorded
  on public.readings (logger_id, recorded_at desc);

create index if not exists idx_firmware_releases_created_at
  on public.firmware_releases (created_at desc);

-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.loggers           enable row level security;
alter table public.batches           enable row level security;
alter table public.readings          enable row level security;
alter table public.firmware_releases enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.loggers, public.batches, public.readings, public.firmware_releases to authenticated;
grant usage, select on all sequences in schema public to authenticated;

drop policy if exists "Authenticated full access on loggers" on public.loggers;
create policy "Authenticated full access on loggers"
  on public.loggers for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated full access on batches" on public.batches;
create policy "Authenticated full access on batches"
  on public.batches for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated full access on readings" on public.readings;
create policy "Authenticated full access on readings"
  on public.readings for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated full access on firmware_releases" on public.firmware_releases;
create policy "Authenticated full access on firmware_releases"
  on public.firmware_releases for all
  to authenticated
  using (true)
  with check (true);

-- ============================================================================
-- 4. SUPABASE STORAGE BUCKET FOR OTA FIRMWARE (.bin)
-- ============================================================================
-- Public read allows ESP32-S3 devices to fetch .bin files over HTTPS cleanly.
-- Only authenticated users (Developer Dashboard) can upload or delete files.

insert into storage.buckets (id, name, public)
values ('firmware', 'firmware', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read firmware binaries" on storage.objects;
create policy "Public read firmware binaries"
  on storage.objects for select
  to public
  using (bucket_id = 'firmware');

drop policy if exists "Authenticated upload firmware binaries" on storage.objects;
create policy "Authenticated upload firmware binaries"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'firmware');

drop policy if exists "Authenticated delete firmware binaries" on storage.objects;
create policy "Authenticated delete firmware binaries"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'firmware');

-- ============================================================================
-- 5. ESP32-S3 SINGLE-REQUEST INGEST & OTA RPC
-- ============================================================================
-- Called by ESP32-S3 via POST /rest/v1/rpc/ingest_reading using the anon key.
-- Authenticated per-device via (p_logger_number, p_device_key).
-- Handles:
--   1) Live single-probe snapshot + trend + SD buffer health
--   2) History logging (including backfilled SD card records with p_recorded_at)
--   3) Auto-creating a batch if started offline on the ESP32-S3 local dashboard
--   4) Returning active batch metadata, logging_interval_sec, and queued OTA info

create or replace function public.ingest_reading(
  p_logger_number     integer,
  p_device_key        text,
  p_temperature       double precision default null,
  p_probe_ok          boolean default false,
  p_trend             text default 'STABLE',
  p_log_history       boolean default false,
  p_recorded_at       timestamptz default null,
  p_firmware_version  text default null,
  p_sd_ok             boolean default null,
  p_sd_buffered_count integer default null,
  p_ota_status        text default null,
  p_ota_message       text default null,
  p_batch_name        text default null,
  p_batch_code        text default null,
  p_batch_weight_kg   numeric default null,
  p_batch_notes       text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_logger       public.loggers%rowtype;
  v_batch        public.batches%rowtype;
  v_target_fw    public.firmware_releases%rowtype;
  v_temp         double precision := null;
  v_trend        text := upper(coalesce(nullif(trim(p_trend), ''), 'STABLE'));
  v_ts           timestamptz := coalesce(p_recorded_at, now());
  v_logged       boolean := false;
  v_ota_ready    boolean := false;
  v_ota_version  text := '';
  v_ota_url      text := '';
begin
  -- 1. Verify logger exists and device_key matches
  select * into v_logger
  from public.loggers
  where logger_number = p_logger_number
    and device_key = p_device_key;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'Invalid logger_number or device_key'
    );
  end if;

  if p_probe_ok and p_temperature is not null then
    v_temp := round(p_temperature::numeric, 2)::double precision;
  end if;

  if v_trend not in ('RISING', 'FALLING', 'STABLE', 'UNKNOWN') then
    v_trend := 'STABLE';
  end if;

  -- 2. Check queued OTA firmware release
  if v_logger.target_firmware_id is not null then
    select * into v_target_fw
    from public.firmware_releases
    where id = v_logger.target_firmware_id;

    if found then
      if p_firmware_version is not null and trim(p_firmware_version) = trim(v_target_fw.version) then
        -- Device successfully booted into the target firmware version
        update public.loggers
        set
          firmware_version   = trim(p_firmware_version),
          target_firmware_id = null,
          ota_status         = 'updated',
          ota_message        = 'Updated to v' || trim(p_firmware_version),
          ota_updated_at     = now()
        where id = v_logger.id;

        v_logger.target_firmware_id := null;
        v_logger.firmware_version := trim(p_firmware_version);
      else
        v_ota_ready   := true;
        v_ota_version := v_target_fw.version;
        v_ota_url     := v_target_fw.download_url;
      end if;
    end if;
  end if;

  -- 3. Update live logger snapshot (skip overwriting live temp on older SD backfill rows)
  if p_recorded_at is null or v_logger.last_seen_at is null or v_ts >= v_logger.last_seen_at then
    update public.loggers
    set
      temperature       = v_temp,
      probe_ok          = p_probe_ok,
      trend             = case when p_probe_ok then v_trend else 'UNKNOWN' end,
      sd_ok             = coalesce(p_sd_ok, sd_ok),
      sd_buffered_count = coalesce(p_sd_buffered_count, sd_buffered_count),
      firmware_version  = coalesce(nullif(trim(p_firmware_version), ''), firmware_version),
      ota_status        = coalesce(nullif(trim(p_ota_status), ''), ota_status),
      ota_message       = coalesce(p_ota_message, ota_message),
      ota_updated_at    = case when p_ota_status is not null then now() else ota_updated_at end,
      last_seen_at      = now()
    where id = v_logger.id;
  end if;

  -- 4. Resolve active batch (or auto-create if started offline on ESP32-S3 local dashboard)
  if v_logger.active_batch_id is not null then
    select * into v_batch
    from public.batches
    where id = v_logger.active_batch_id
      and is_active = true;
  end if;

  if v_batch.id is null and p_log_history and nullif(trim(coalesce(p_batch_name, '')), '') is not null then
    insert into public.batches (
      logger_id, logger_number, batch_name, batch_code, weight_kg, notes, started_at, is_active
    ) values (
      v_logger.id,
      v_logger.logger_number,
      trim(p_batch_name),
      trim(coalesce(p_batch_code, '')),
      p_batch_weight_kg,
      coalesce(p_batch_notes, ''),
      v_ts,
      true
    )
    returning * into v_batch;

    update public.loggers
    set active_batch_id = v_batch.id
    where id = v_logger.id;
  end if;

  -- 5. Insert history record if requested, an active batch exists, and probe is valid
  if p_log_history and v_batch.id is not null and v_temp is not null then
    insert into public.readings (batch_id, logger_id, recorded_at, temperature)
    values (v_batch.id, v_logger.id, v_ts, v_temp);

    update public.loggers
    set last_recorded_at = greatest(coalesce(last_recorded_at, v_ts), v_ts)
    where id = v_logger.id;

    v_logged := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'logged', v_logged,
    'logging_interval_sec', v_logger.logging_interval_sec,
    'active_batch_id', v_batch.id,
    'active_batch_name', coalesce(v_batch.batch_name, ''),
    'active_batch_code', coalesce(v_batch.batch_code, ''),
    'active_batch_started_at', v_batch.started_at,
    'ota_available', v_ota_ready,
    'ota_version', v_ota_version,
    'ota_url', v_ota_url,
    'server_time', extract(epoch from now())::bigint
  );
end;
$$;

grant execute on function public.ingest_reading(
  integer, text, double precision, boolean, text, boolean, timestamptz,
  text, boolean, integer, text, text, text, text, numeric, text
) to anon, authenticated;

-- ============================================================================
-- 6. REALTIME PUBLICATION
-- ============================================================================

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'loggers'
  ) then
    alter publication supabase_realtime add table public.loggers;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'batches'
  ) then
    alter publication supabase_realtime add table public.batches;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'readings'
  ) then
    alter publication supabase_realtime add table public.readings;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'firmware_releases'
  ) then
    alter publication supabase_realtime add table public.firmware_releases;
  end if;
end $$;

-- ============================================================================
-- 7. SEED DEFAULT LOGGER #1 (15-MINUTE KAPALONG INTERVAL)
-- ============================================================================

insert into public.loggers (logger_number, name, device_key, logging_interval_sec)
values (1, 'Logger #1', 'kapalong-logger-01-key', 900)
on conflict (logger_number) do nothing;
