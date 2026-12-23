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

Every seeded account shares the password `Instawork@123` (see `DEMO_PASSWORD` in `lib/setup.mjs`).
Sign-in now checks a real password hash and locks an account for 15 minutes after 5 wrong attempts —
but these are still demo credentials known to anyone who reads this file, so keep the app on this
computer until you've changed them.

| Role | Email |
|---|---|
| Super Admin | superadmin@example.com |
| Admins | admin@ / admin2@example.com |
| Recruiters | niveditha@ / tanu@ / rahul@ / farah@ / joseph@example.com |
| Interviewer (Phase 2 placeholder) | interviewer@example.com |

New accounts (added one at a time or in bulk under User Management) get a random temporary
password, shown once in the UI for the admin to hand over directly — there's no email sending here.
Anyone can change their own password from My Profile; an Admin or Super Admin can also issue a new
temporary password for someone else (the key icon in User Management), for example when they're
locked out.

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
- Admins and Super Admin can edit a lead's own details (name, phone, email, city/state, hiring
  location, source, role) from the Edit button on a lead's page in Lead Management — not just its
  calling-status workflow, which stays the assigned recruiter's job. Source/role/location still have
  to be chosen from the existing lists, the same rule the recruiter's update already follows.
- Recruiters cannot change a lead's role or email themselves. They send a request (lead page); Admins and Super Admin see it under Requests (and in the bell), then approve, reject, or approve with a different role. For email, an approval lets the recruiter type the new email once.
- A recruiter can ask to add a brand-new candidate (My Leads, Request new candidate; source, role and location are dropdowns). Admins approve it under Requests, and only then can the recruiter click Add to my leads, which creates the lead and assigns it to them. Sources are managed under Control Central, Sources.
- Only the Super Admin can delete a lead (Delete lead on its page). An Admin sends a deletion request with a reason; the lead is deleted when the Super Admin approves it under Requests, and kept if rejected. Deleting a lead removes its feedback and assignment history; the Activity Log keeps a record.
- Only the Super Admin can delete a user (the bin icon in User Management). Leads they hold become unassigned and return to the pool; it is refused for yourself or the last Super Admin. Their past work stays, shown as "Deleted user". Admins can only mark their recruiters and interviewers active or inactive.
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

Do not expose this build to a network without going through "Running on the public internet" below
first: the session cookie is only marked Secure once a reverse proxy tells the app it's behind HTTPS,
and the demo accounts' password is printed right here in this file.

## Running on the public internet

This is a local prototype (PGlite's database lives in a `.data/` folder on disk, not a managed
database), so "public" here means a server you control, with a real domain, behind a reverse proxy
that terminates HTTPS — not a serverless/edge host. Caddy is the simplest option: it gets and renews
a Let's Encrypt certificate for you with almost no config.

1. Point your domain's DNS at the server, then copy `Caddyfile.example` to Caddy's config and fill in
   your domain (the file has the exact steps).
2. Copy `.env.example` to `.env`, uncomment `SHOW_DEMO_LOGINS=0` so the login page stops offering
   one-click buttons that reveal every seeded account's password, and consider setting a `DEMO_PASSWORD`
   of your own before the database is first created (only the *first* run seeds it — `npm run reset`
   to start over with a new one).
3. `npm run build && npm start` (not `start:lan` — the app only needs to be reachable from the
   reverse proxy on the same machine, at `127.0.0.1:3000`; Caddy is what's reachable from outside).
4. Sign in and use "Change password" (My Profile) on any account you'll keep using, rather than
   relying on the shared demo password at all.

The session cookie becomes `Secure` automatically once requests arrive via Caddy, because Caddy sets
the `X-Forwarded-Proto: https` header the app checks for (see `isHttps()` in `lib/auth.ts`). Using a
different reverse proxy or host, make sure it sets that same header and that port 3000 itself is
never reachable from outside the machine.
## Sharing the Control Central lists

The calling statuses, roles, sources, locations, reasons, shifts and each role's fixed shift live in the database, which is not in git.
`config/control-central.json` holds a copy of them. On any PC, stop the app and run `node scripts/import-control-central.mjs`, then restart,
and that PC gets the same dropdowns. The lists in the database are replaced by the file; leads keep their values, and leads with a calling
status that is not in the file go back to blank.

## Keeping only the two Super Admins

With the app stopped, `node scripts/setup-super-admins.mjs` makes asaikia@ailabs.instawork.com and mjoshi@ailabs.instawork.com Super Admins
(creating them, or giving the demo password to one that has none) and deletes every other account. Their leads become unassigned; no lead is deleted.
Safe to run again.

## Leads of a recruiter who leaves

When a recruiter is deleted, deactivated, or loses the Recruiter role, their leads become unassigned. They keep their status and history and
return to the pool; assign them again from Lead Assignment. Turning the account back on does not give the leads back.

## Deleting many leads, and the date filter

On Lead Management, tick leads (the top box ticks every lead the filters currently show, across pages) and use **Delete N** (Super Admin) or
**Request deletion of N** (Admin). An Admin's batch becomes one request per lead; the Super Admin can approve or reject all the waiting
requests together on the Requests page. Lead tables (including My Leads) have a **Date Added** From / To filter.

## What a bulk upload takes

Only six columns are read from a sheet: Source, Candidate Name, Phone No., Email ID, Hiring Location and Role. Every other column
(Calling Status, Reason, Date Added, experience, notes and so on) is ignored. Uploaded leads start with a blank calling status, and Date Added is the day of upload.
