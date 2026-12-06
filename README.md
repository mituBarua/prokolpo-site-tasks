# Prokolpo Site Tasks

Site task management for Prokolpo: task assignment, site engineer progress updates,
daily site reports, mistri attendance log (for weekly pay in the PMS), team access.

- Next.js 15 (App Router) + Tailwind 4
- Supabase (Postgres + Auth + Row Level Security), shares `projects` and `mistri` with Prokolpo PMS

## Roles
- **Admin** (Pratik, Mitu): everything, including creating logins and passwords (Team page).
- **Manager** (Moon): all sites, assign tasks, put engineers on sites, check reports.
- **Site engineer**: only their own sites; task updates, daily report, mistri attendance.

Engineers log in with phone + password. The phone is stored in Supabase Auth as
`<digits>@prokolpo.app`. Nobody can sign up; admins create logins.

## Setup
1. Run `supabase/migrations/*.sql` on the Supabase project (same project as PMS).
2. Create the first admin in Supabase Auth (`01XXXXXXXXX@prokolpo.app` + password) and insert
   their row in `profiles` with role `admin`.
3. Set env vars (see `.env.example`) and deploy (Vercel).
