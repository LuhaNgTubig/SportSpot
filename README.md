# SportSpot

**Find your court. Play your game.** SportSpot is a court-booking website for the Ampayon community (Butuan City, Philippines). Players discover sports courts, see which times are free, and send booking requests. Court owners list their courts with photos and confirm or decline requests.

**Live site:** https://luhangtubig.github.io/SportSpot/

## Features

**Players**
- Browse and search verified courts by sport, name or location, with photos, rates and operating hours.
- Sign in with email and password, Google or Facebook.
- Send a booking request for one or more consecutive 30-minute slots.
- The booking form uses the account email (locked) and checks the mobile number against the chosen country's format.
- Track requests under **My bookings** (Pending, Confirmed, Declined, Cancelled) and cancel them.

**Court owners**
- Add and edit court listings with up to 5 photos.
- Confirm or decline booking requests. Confirming a request closes its time slots to everyone automatically.
- Cancel a confirmed booking to reopen its slots.

**Administrator (you, in the Supabase dashboard)**
- Promote verified owners and publish or reject court listings.

## How a booking works

1. A player sends a request. Status: **pending**. The slots stay open to everyone.
2. The owner opens **Owner portal → Reservations** and presses **Confirm** or **Decline**.
3. **Confirm** closes the slots for everyone and declines any other pending request overlapping that time.
4. Cancelling a confirmed booking reopens the slots.

The database enforces this: two confirmed bookings can never overlap on the same court, even if two clicks arrive at the same moment.

## Tech stack

| Part | Technology |
| --- | --- |
| Website | Static HTML, CSS and JavaScript (no build step), hosted on GitHub Pages |
| Accounts | Supabase Auth (email/password, Google, Facebook) |
| Data | Supabase Postgres with Row Level Security |
| Photos | Supabase Storage (public bucket `court-images`) |
| Notifications (optional) | Supabase Edge Function with Resend (email) and Twilio (SMS) |

The browser holds only the public project URL and the publishable key. All rules (who can see or change what, booking validation, overlap protection) are enforced in the database.

## Project structure

```
index.html            page shell
styles.css            styling
app.js                interface and page logic
backend.js            Supabase calls (accounts, courts, photos, bookings)
validation.js         email and country-specific mobile number checks
images.js             photo resize and re-encode before upload
config.js             public Supabase URL and publishable key
config.example.js     template for config.js
supabase/schema.sql   full database schema (tables, rules, functions, photo storage, reports)
supabase/functions/send-booking-notification/   optional email + SMS function
```

## Deploying your own copy

### 1. Create the Supabase project
1. Create a project at https://supabase.com.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, and run it once. Use a **new** project: the file does not upgrade older versions.
3. Open **Project Settings → API** and copy the **Project URL** and the **publishable** key.

### 2. Configure the website
Copy `config.example.js` to `config.js` and fill in the two values. Both are public by design. Never put a `service_role` or secret key in this file. Commit `config.js`, because GitHub Pages serves exactly what is in the repository.

### 3. Supabase dashboard settings
- **Authentication → URL Configuration:** set **Site URL** to your site address (for this site `https://luhangtubig.github.io/SportSpot/`) and add `https://luhangtubig.github.io/SportSpot/**` under **Redirect URLs**. For local testing also add `http://localhost:5500/**` (match your Live Server port).
- **Authentication → Providers:** Email is on by default; keep **Confirm email** on. Enable **Google** and **Facebook** only after adding each provider's client ID and secret, and add the callback URL Supabase shows to each provider.
- **Authentication → Password:** set the minimum length to 8 or more.
- **Authentication → SMTP:** Supabase's built-in email sender allows only a few emails per hour. Set up a custom SMTP provider (for example Resend) before opening the site to the public, or sign-up and password-reset emails will be rate-limited.

### 4. Publish on GitHub Pages
1. Push the project to a GitHub repository (all files in the repository root).
2. Open **Settings → Pages**, choose **Deploy from a branch**, select your main branch and the `/ (root)` folder, and save.
3. After a minute the site is live at `https://<user>.github.io/<repository>/`. HTTPS is required for sign-in with Google and Facebook.

### 5. Create the first owner and publish a court
New accounts are players. After the owner signs up and confirms their email, run in **SQL Editor** (replace the email):

```sql
update public.profiles p set role = 'owner'
from auth.users u where p.id = u.id and lower(u.email) = lower('owner@example.com');
```

The owner adds a court in **Owner portal → Add court** (with photos). New listings are hidden until you check the details and publish them:

```sql
select id, name, address, hourly_rate, verification_status, is_active from public.courts order by created_at desc;

update public.courts set verification_status = 'verified', is_active = true where id = 'COURT_ID';
```

To hide a court later set `is_active = false`; to reject one set `verification_status = 'rejected'`.

Optional opening hours per weekday (Sunday = 0 to Saturday = 6); without a row the court's normal hours apply:

```sql
insert into public.court_hours (court_id, weekday, opens_at, closes_at, is_closed)
values ('COURT_ID', 1, '07:00', '21:00', false)
on conflict (court_id, weekday) do update
set opens_at = excluded.opens_at, closes_at = excluded.closes_at, is_closed = excluded.is_closed;
```

### 6. Optional: email and SMS notifications
```bash
supabase functions deploy send-booking-notification --no-verify-jwt --project-ref YOUR_PROJECT_REF
supabase secrets set BOOKING_WEBHOOK_SECRET='long-random-string' \
  RESEND_API_KEY='re_...' EMAIL_FROM='SportSpot <bookings@your-verified-domain.com>' \
  TWILIO_ACCOUNT_SID='AC...' TWILIO_AUTH_TOKEN='...' TWILIO_FROM_NUMBER='+1...'
```
In **Database → Webhooks** create a webhook on `public.bookings` for **INSERT and UPDATE** that calls the function URL with the header `x-webhook-secret: <same secret>`. Players are told when a request is received, confirmed, declined or cancelled; owners are told about new requests and cancellations. In Twilio, limit geo-permissions to the countries you serve. Until these secrets are set the function sends nothing, and the website works normally.

## Everyday administration (SQL Editor)

```sql
-- all accounts
select u.email, p.display_name, p.phone, p.role, u.email_confirmed_at is not null as email_confirmed, u.created_at
from public.profiles p join auth.users u on u.id = p.id order by u.created_at;

-- latest booking requests
select reference, court_name, contact_name, contact_phone, starts_at, status from public.bookings order by created_at desc limit 50;
```

Only give the `owner` role to people whose ownership you have verified. There is no in-app admin screen; the Supabase dashboard login is the administrator access, so protect it with a strong password and two-step verification.

## Reports from users

The **Report an issue** button saves each report to the database (table `issue_reports`), with the report type, message, optional contact, the page address, and the account email if the person was signed in. Nobody can read these from the website; you read them in the dashboard under **Table Editor → issue_reports**, or in the SQL Editor:

```sql
select created_at, report_type, message, contact, user_email, status
from public.issue_reports order by created_at desc;

-- mark one as handled
update public.issue_reports set status = 'resolved', admin_notes = 'Fixed' where id = 'REPORT_ID';
```
Statuses: `new`, `in_progress`, `resolved`, `dismissed`. Reports are limited to 10 per signed-in user per hour and 60 per hour from signed-out visitors, to prevent flooding.

## Phone number rules

The booking form and the database accept mobile numbers for: Philippines, Australia, China, France, Germany, Hong Kong, India, Indonesia, Italy, Japan, Malaysia, New Zealand, Saudi Arabia, Singapore, South Korea, Spain, Taiwan, Thailand, United Arab Emirates, United Kingdom, United States/Canada and Vietnam. To add a country, edit the list in `validation.js` and the matching list in `is_valid_phone()` in `supabase/schema.sql`.

## Security notes

- The browser can only do what Row Level Security allows: players see their own bookings, owners see bookings for their own courts, and only a court's owner can upload or remove its photos.
- Only an administrator can verify, publish or change roles. Owners cannot publish their own listings.
- Photos are re-encoded as JPEG in the browser (max 1600 px, under 2 MB), which also removes hidden location metadata. The storage bucket accepts JPEG only.
- Keep the service-role key and provider keys (Resend, Twilio) only in Supabase function secrets, never in the website files.
- Before opening to the public: enable Supabase backups, turn on two-step verification for administrator accounts, set up custom SMTP, and add a privacy notice explaining that names, emails and phone numbers are collected to process bookings.

## Test checklist after each deployment

1. Sign up with email, confirm through the email link, sign in.
2. As an owner: add a court with photos, then publish it with the SQL above. The photos appear on the court card and in the details view.
3. As a second account: request a slot. It still shows as available to others.
4. As the owner: confirm the request. The slot now shows as booked for everyone, and any overlapping pending request is declined.
5. Try a wrong mobile number and a wrong email format. Both are rejected.
6. Cancel the confirmed booking. The slot is free again.
7. Open the site on another device. The same courts and bookings appear.

## Not included

Online payments and refunds, an in-app admin screen, review and rating collection, and production monitoring. Court details and prices are set by owners; players should confirm details with the court.
