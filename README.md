# SportSpot — Supabase-connected booking site

Static site (HTML/CSS/JS) + Supabase (Auth, Postgres with Row Level Security, optional Edge Function for email/SMS).

## How booking works now

1. A signed-in player picks a court, date and 30-minute slots and **sends a booking request** (`pending`). Slots stay open to everyone.
2. The court owner opens **Owner portal → Reservations** and presses **Confirm** or **Decline**.
3. **Confirm** closes those slots for everyone automatically, and any other *pending* request overlapping that time is declined. The database also refuses two overlapping confirmed bookings (exclusion constraint), even if two clicks happen at once.
4. Cancelling a confirmed booking (player or owner) reopens its slots.

Booking form rules (enforced in the browser **and** again in the database):
- **Email** is filled from the account the player signed in with and locked. If the account has no email (e.g. some Facebook logins) the player types one in the format `example@example.com`.
- **Mobile number**: pick the country, then type the number. Only valid mobile formats for that country and digit count are accepted and stored as `+<country code><number>`. Supported: Philippines, Australia, China, France, Germany, Hong Kong, India, Indonesia, Italy, Japan, Malaysia, New Zealand, Saudi Arabia, Singapore, South Korea, Spain, Taiwan, Thailand, UAE, United Kingdom, United States/Canada, Vietnam. To add a country, edit `validation.js` **and** the list in `is_valid_phone()` in `supabase/schema.sql`.

## Files

```
index.html  styles.css  app.js  backend.js  validation.js  config.js  config.example.js
supabase/schema.sql                                   run once on a NEW project
supabase/config.toml
supabase/functions/send-booking-notification/index.ts optional email + SMS
```
`supabase.js` from the old package was removed: it created a second Supabase client with a wrong URL (`…/rest/v1/`) and was not used by the app.

## 1. Database

Run all of `supabase/schema.sql` in **SQL Editor** (already applied to project `qbwbywhomcjmdliwuacg`). It is written for a fresh project; it does not upgrade the older v1 schema.

## 2. Website configuration

`config.js` holds the project URL and the **publishable** key. Both are public by design (Row Level Security protects the data). Never put a `service_role`/secret key in it. **Commit `config.js`** so GitHub Pages serves it.

## 3. Supabase dashboard settings (cannot be done from code)

- **Authentication → URL Configuration**
  - Site URL: `https://luhangtubig.github.io/SportSpot/`
  - Redirect URLs: `https://luhangtubig.github.io/SportSpot/**` and, for local testing, `http://localhost:5500/**` (adjust to your Live Server port).
- **Authentication → Providers**: Email is on by default. Keep *Confirm email* on. Enable **Google** and/or **Facebook** only after adding their client ID/secret; add the callback URL Supabase shows to each provider.
- **Authentication → Password**: set minimum length to 8 or more.
- **Authentication → SMTP**: Supabase's built-in email sender is limited to a few emails per hour. Before going public, set a custom SMTP provider (for example Resend) or sign-up and reset emails will be rate-limited.

## 4. First owner and publishing courts

New accounts are `player`. After the owner signs up, promote them (SQL Editor):

```sql
update public.profiles p set role = 'owner'
from auth.users u where p.id = u.id and lower(u.email) = lower('owner@example.com');
```
Owners add courts in **Owner portal → Add court**. A new listing is `pending` and invisible to players until you publish it:

```sql
update public.courts set verification_status = 'verified', is_active = true where id = 'COURT_UUID';
```
Optional per-weekday hours (Sunday = 0 … Saturday = 6):
```sql
insert into public.court_hours(court_id, weekday, opens_at, closes_at, is_closed)
values ('COURT_UUID', 1, '07:00', '21:00', false)
on conflict (court_id, weekday) do update set opens_at = excluded.opens_at, closes_at = excluded.closes_at, is_closed = excluded.is_closed;
```
The public list is empty until at least one court is verified.

## 5. Optional email + SMS notifications

```bash
supabase functions deploy send-booking-notification --no-verify-jwt --project-ref qbwbywhomcjmdliwuacg
supabase secrets set BOOKING_WEBHOOK_SECRET='long-random-string' \
  RESEND_API_KEY='re_...' EMAIL_FROM='SportSpot <bookings@your-verified-domain.com>' \
  TWILIO_ACCOUNT_SID='AC...' TWILIO_AUTH_TOKEN='...' TWILIO_FROM_NUMBER='+1...'
```
In **Database → Webhooks** create a webhook on `public.bookings` for **INSERT and UPDATE** that calls the function URL with header `x-webhook-secret: <same secret>`. It notifies the player (request received / confirmed / declined / cancelled) and the owner (new request / cancelled). In Twilio, restrict geo-permissions to the countries you serve to avoid SMS abuse. Without these secrets the function reports each channel as "not configured" and sends nothing.

## 6. Deploy

Push the folder to the GitHub repository and enable **Settings → Pages** (branch root). The site must be served over HTTPS for OAuth.

## Test checklist before launch

1. Sign up with email, confirm via the email link, sign in.
2. As owner: add a court; publish it with the SQL above.
3. As a second (player) account: request a slot → it still shows *Available* for others.
4. As owner: Confirm → the slot shows *Booked* for everyone; an overlapping pending request becomes *Declined*.
5. Try a wrong mobile number (wrong digit count or prefix for the country) and a wrong email → both are rejected.
6. Cancel the confirmed booking → the slot is available again.
7. Open the site on a second device → the same bookings appear.

Not included: online payments, refunds, an admin screen (court verification and roles are done in SQL), production monitoring. Configure backups and a privacy notice before taking real bookings.
