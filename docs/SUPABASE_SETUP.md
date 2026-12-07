# Supabase Backend Setup Guide (Kapalong)

Create a **dedicated Supabase project** for Kapalong Cooperative (separate from Malagos Chocolate).

---

## Step 1: Create the Kapalong Supabase Project

1. Go to [supabase.com](https://supabase.com) and sign in.
2. Click **New Project** and name it `fermalink-kapalong`.
3. Select **Southeast Asia — Singapore** (closest region for the Philippines).
4. Set a strong database password and click **Create new project**.

---

## Step 2: Run the Database Schema & OTA Storage Setup

1. Open **SQL Editor → New query**.
2. Copy the entire contents of [supabase/schema.sql](../supabase/schema.sql), paste it in, and click **Run**.
3. Verify in **Table Editor** that 4 tables were created:
   - `loggers` (pre-seeded with **Logger #1**, `logging_interval_sec = 900` / 15 minutes)
   - `batches` (`batch_name`, `batch_code`, `weight_kg`, `notes`)
   - `readings` (single-probe `temperature` time-series)
   - `firmware_releases` (OTA `.bin` release metadata)
4. Verify in **Storage** that the public **`firmware`** bucket was created.

---

## Step 3: Create Login Accounts (Client vs. Developer View)

1. Go to **Authentication → Users → Add user → Create new user**.
2. Create the Kapalong Cooperative operator account (check **Auto Confirm User**).
   - Every new user defaults to **Client (Admin) View** — clean dashboard without OTA tools, Add Logger, Interval Control, or ESP32-S3 keys.
3. Create your own **Developer** account, then grant it the `developer` role in **SQL Editor**:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "developer"}'::jsonb
where email = 'your-developer-email@example.com';
```

*(Sign out and sign back in on the web app after running the SQL to unlock the **OTA & Dev** tab and **DEV / CLIENT VIEW** toggle.)*

---

## Step 4: Copy API Credentials

1. Go to **Project Settings → API** and copy:
   - **Project URL** (`https://xxxxxxxxxxxx.supabase.co`)
   - **anon / public key**
2. Paste them into:
   - `firmware/Fermalink_Kapalong/config.h` (for the ESP32-S3)
   - `web/.env` (and Vercel Environment Variables)
