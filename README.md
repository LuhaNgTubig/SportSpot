# SportSpot — Supabase-connected booking build

This package keeps the original SportSpot interface and adds a production-backend integration path. The online path uses Supabase Auth + Postgres/RLS, Google and Facebook OAuth, database-side booking validation, and an Edge Function for Resend email and Twilio SMS.

## What is implemented in this build

- **Shared database:** Supabase tables for profiles, courts, weekly court hours, and bookings.
- **Player/owner accounts:** Supabase-managed sessions; profiles are created automatically; the Owner Portal checks the server-managed role. Players see their own bookings; owners see bookings for their own courts.
- **Google/Facebook login:** OAuth calls are wired in the account modal. Provider setup and callback URLs are required before sign-in works.
- **Booking conflict prevention:** a Postgres exclusion constraint rejects overlapping active reservations, and `create_booking()` validates authentication, date, consecutive 30-minute slots, verified court status, and operating hours inside the database transaction.
- **Availability:** only active, administrator-verified courts appear publicly. Day-specific `court_hours` are used when supplied; otherwise the court's base opening/closing times apply. Occupied slots are returned without revealing other players' details.
- **Owner listings:** owners can submit and edit their court records. New listings start `pending` and inactive. An administrator must verify and publish them; owners cannot self-verify.
- **Notifications:** Edge Function sends email through Resend and SMS through Twilio when called by a configured database webhook. A phone number can be saved in the signed-in account modal using E.164 format (for example, +639XXXXXXXXX).

**Not yet production-ready:** the application has not been connected to your actual Supabase project or provider accounts, and the deployment/credentials have not been tested. Online owner tools are scoped to authenticated accounts, but the admin verification workflow is performed through Supabase SQL/dashboard rather than a dedicated admin screen. Payments, refunds, dispute workflows, and production monitoring are not included. Do not treat demo sample court listings as real businesses or accept real money until your team has validated the deployment.

## 1. Create and configure Supabase

1. Create a project at [Supabase](https://supabase.com/).
2. Open **SQL Editor** and run the complete `supabase/schema.sql` file.
3. In **Project Settings → API**, copy the Project URL and the publishable/anon key.
4. Copy `config.example.js` to `config.js`, then fill `supabaseUrl` and `supabaseAnonKey`. `config.js` is gitignored. Never put a `service_role` key in browser code.
5. Serve this folder through HTTPS (for local development, VS Code Live Server on localhost is fine). OAuth redirects require the exact deployed domain to be added to Supabase Auth's URL configuration.

## 2. Enable Google and Facebook sign-in

In Supabase **Authentication → Providers**, enable Google and Facebook and enter the OAuth client ID/secret obtained from each provider's developer console. Add the Supabase callback URL shown on each provider settings page to that provider's allowed redirect/callback URLs. Add your local and production site URLs to **Authentication → URL Configuration → Redirect URLs**. The front end requests the `google` and `facebook` providers by their Supabase provider names.

## 3. Set up player and court-owner roles

New OAuth users are created as `player`. An administrator must verify a court-owner's identity outside the website and promote their profile. Run this in the Supabase SQL Editor, replacing the email:

```sql
update public.profiles p
set role = 'owner'
from auth.users u
where p.id = u.id and lower(u.email) = lower('verified-owner@example.com');
```

Owners can submit court listings from the Owner Portal. Listings are saved as `pending` and inactive, and will not appear to players until an administrator verifies them. After checking the business, ownership, location, rate, and operating schedule, an administrator can publish a listing:

```sql
update public.courts
set verification_status = 'verified', is_active = true
where id = 'COURT_UUID_HERE';
```

To reject or unpublish a listing, update its verification status or set `is_active=false` as an administrator. Owners cannot modify those two approval fields.

For date-specific opening hours, insert one row per weekday (Postgres weekday: Sunday=0 through Saturday=6):

```sql
insert into public.court_hours(court_id, weekday, opens_at, closes_at, is_closed)
values ('COURT_UUID_HERE', 1, '07:00', '21:00', false)
on conflict (court_id, weekday) do update
set opens_at=excluded.opens_at, closes_at=excluded.closes_at, is_closed=excluded.is_closed;
```

## 4. Configure email and SMS notifications

1. Deploy the Edge Function with the Supabase CLI:

```bash
supabase functions deploy send-booking-notification --no-verify-jwt
```

2. Set function secrets (never commit these):

```bash
supabase secrets set BOOKING_WEBHOOK_SECRET='generate-a-long-random-secret' \
  RESEND_API_KEY='re_...' EMAIL_FROM='SportSpot <bookings@your-verified-domain.com>' \
  TWILIO_ACCOUNT_SID='AC...' TWILIO_AUTH_TOKEN='...' TWILIO_FROM_NUMBER='+1...'
```

3. In Supabase **Database → Webhooks**, create an `INSERT` webhook for `public.bookings`, pointing to the deployed `send-booking-notification` Edge Function URL. Add a custom header `x-webhook-secret` with the same random secret. Supabase's webhook authorization/API-key setup should also be configured according to your project policy.
4. Verify your sender domain with Resend. Configure Twilio for the countries and recipient numbers you intend to message; SMS delivery to Philippine mobile numbers depends on your Twilio account, sender, and destination-country permissions. Save player phone numbers in E.164 format.
5. Test email and SMS with consenting test accounts before enabling public bookings. The Edge Function reports each channel's result separately; missing provider configuration is not treated as successful delivery.

## 5. Run the website

1. Open the extracted folder in VS Code.
2. Confirm `config.js` contains your own Supabase URL and publishable/anon key.
3. Start Live Server or deploy the folder to an HTTPS static host.
4. Sign in with Google/Facebook. The database starts with no verified courts; an approved owner/admin must submit and verify real listings before they appear.

## Security notes

- Browser code contains only the Supabase publishable/anon key; RLS policies protect records. Keep service-role keys and provider secrets only in Supabase Edge Function secrets.
- Do not grant the `admin` role to owners. Admin role changes and court verification are intentionally manual in this build.
- The booking RPC is the only intended booking insertion path; the database exclusion constraint is the final concurrency guard, even if two users click the same slot at once.
- Configure Supabase backups, MFA for administrators, email confirmation, rate limits, log retention, and a privacy notice before launch.
- Test cancellation permissions, timezone behavior, concurrent booking attempts, OAuth redirects, and notification delivery in a staging project before production.
