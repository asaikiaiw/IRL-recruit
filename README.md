# Recruitment Lead Management System (Phase 1, local prototype)

## Run

    npm install
    npm run build
    npm start          # http://127.0.0.1:3000

`npm run dev` for development, `npm test` for the database permission tests,
`npm run reset` (with the app stopped) to restore the demo data.

To let other devices on the same network open the app, use `npm run start:lan` instead of `npm start`,
allow TCP 3000 through the firewall, and share `http://<this computer's IP>:3000`. Read the warning under
Demo accounts first.

## Demo accounts

Sign in with the email only. There is **no password**: anyone who can open the app can sign in as any user,
so keep it on this computer and add real authentication before anyone else can reach it.

| Role | Email |
|---|---|
| Super Admin | superadmin@example.com |
| Admins | admin@ / admin2@example.com |
| Recruiters | niveditha@ / tanu@ / rahul@ / farah@ / joseph@example.com |
| Interviewer (Phase 2 placeholder) | interviewer@example.com |

## Walkthrough

1. Sign in as Super Admin and add an Admin and a Recruiter under User Management.
2. Sign in as `admin@example.com`, open Upload Leads, and upload `public/sample-pune-leads.xlsx`
   (30 valid rows, 2 duplicates, 2 invalid).
3. Lead Assignment: choose Pune, "Split among recruiters", tick Niveditha and Tanu,
   "Distribute equally", preview, confirm.
4. Sign in as Niveditha, open a lead, choose a Calling Status, add feedback and a follow-up date.
5. Admin and Super Admin see the update on their dashboards and in Activity Logs.

## Lead sheet

Columns: Date Added, Source, Candidate Name, Phone No., Email ID, Hiring Location, Role, Calling Status, Reason if NO.
Candidate Name, Phone No. and Hiring Location are required. Date Added is set to the day of upload.

Upload **.xlsx** (in Google Sheets: File, Download, Microsoft Excel) so that the dropdown lists for Source, Role,
Hiring Location and Calling Status are read. Each upload replaces the Source, Role and Location lists. Admins and the
Super Admin manage Calling Statuses (and what each one means), Roles and Shifts under Control Central; uploads only add to the status list.

Shift is shown after Role in the lead table. It is not in the sheet: each Role has one fixed shift, chosen in Control Central, so a lead's shift follows its role.

## Permission rules

Enforced in the database (`supabase/migrations/`): Row Level Security for reads,
and role-checking functions for every write.

- Recruiters see only leads currently assigned to them, and only their own notes.
- Admins see all leads; they manage, assign to and reassign among only their own recruiters,
  and see only those recruiters' feedback and activity.
- Admins cannot create or change Admin or Super Admin accounts, or open Settings.
- A user may hold two roles and switches between them in the sidebar. A Super Admin can give any pair;
  an Admin can give only Recruiter and Interviewer. Recruiters do not belong to a particular Admin: every Admin
  sees all of them and can assign and reassign any lead.

## Local versus Supabase

The database is Postgres embedded in the app (PGlite), stored in `.data/`. `db/local_auth.sql`
stands in for Supabase Auth. To move to Supabase (not yet tried):

- Apply the files in `supabase/migrations/` in order (skip `db/local_auth.sql`).
- Replace `lib/auth.ts`, `lib/db.ts` and the login action with Supabase Auth (for example email links).
- Carry the chosen role to the database another way; `rlms.active_role` is set per transaction here.
- Change account creation and email changes to use the Supabase Admin API.
- Create the demo users through that API before seeding.

Do not expose this build to a network: sign-in needs no password and cookies are not marked secure.
