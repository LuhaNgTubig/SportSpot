// Sends booking e-mail (Resend) and SMS (Twilio) when called by a Database Webhook on public.bookings.
// Events: INSERT (new pending request) -> player + owner; UPDATE to confirmed / declined / cancelled.
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function safeEqual(a: string, b: string) {
  const enc = new TextEncoder();
  const x = enc.encode(a), y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function sendEmail(to: string | null | undefined, subject: string, text: string) {
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('EMAIL_FROM');
  if (!key || !from || !to) return 'not configured or no verified email';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    return r.ok ? 'sent' : `failed (${r.status})`;
  } catch (_e) { return 'failed (network)'; }
}

async function sendSms(to: string | null | undefined, body: string) {
  const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), token = Deno.env.get('TWILIO_AUTH_TOKEN'), from = Deno.env.get('TWILIO_FROM_NUMBER');
  if (!sid || !token || !from || !to) return 'not configured or no phone number';
  try {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: from, Body: body }),
    });
    return r.ok ? 'sent' : `failed (${r.status})`;
  } catch (_e) { return 'failed (network)'; }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const expected = Deno.env.get('BOOKING_WEBHOOK_SECRET');
  if (!expected || !safeEqual(req.headers.get('x-webhook-secret') ?? '', expected)) return json({ error: 'Unauthorized' }, 401);

  try {
    const payload = await req.json();
    const rec = payload?.record, old = payload?.old_record;
    if (!rec?.id) return json({ error: 'Missing booking id' }, 400);

    let event: 'requested' | 'confirmed' | 'declined' | 'cancelled' | null = null;
    if (payload.type === 'INSERT' && rec.status === 'pending') event = 'requested';
    else if (payload.type === 'UPDATE' && old?.status !== rec.status && ['confirmed', 'declined', 'cancelled'].includes(rec.status)) event = rec.status;
    if (!event) return json({ ok: true, skipped: true });

    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: b, error } = await db.from('bookings')
      .select('id,reference,court_id,player_id,court_name,contact_name,contact_phone,starts_at,ends_at,total,status')
      .eq('id', rec.id).single();
    if (error || !b) throw error ?? new Error('Booking not found');
    const { data: court } = await db.from('courts').select('owner_id').eq('id', b.court_id).single();

    const when = new Intl.DateTimeFormat('en-PH', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(new Date(b.starts_at));
    const base = `SportSpot ${b.reference}: ${b.court_name}, ${when}. Total: PHP ${Number(b.total).toFixed(2)}.`;
    const playerText: Record<string, string> = {
      requested: `Request received. ${base} The court owner still needs to confirm; your time is not reserved yet.`,
      confirmed: `CONFIRMED. ${base} Your time slot is reserved.`,
      declined: `Not confirmed. The court owner could not accept this request. ${base}`,
      cancelled: `Cancelled. ${base}`,
    };
    const ownerText: Record<string, string> = {
      requested: `New booking request ${b.reference} from ${b.contact_name} (${b.contact_phone}) for ${b.court_name}, ${when}. Open the Owner portal to confirm or decline.`,
      cancelled: `Booking ${b.reference} (${b.contact_name}) at ${b.court_name}, ${when} was cancelled.`,
    };

    // Addresses come from Auth (verified e-mail) and the saved/validated phone numbers, never from the browser.
    const emailOf = async (userId: string) => {
      const { data } = await db.auth.admin.getUserById(userId);
      return data?.user?.email && data.user.email_confirmed_at ? data.user.email : null;
    };
    const outcomes: Record<string, string> = {};
    const subject = (t: string) => `SportSpot booking ${t} · ${b.reference}`;
    const label = { requested: 'request received', confirmed: 'confirmed', declined: 'not confirmed', cancelled: 'cancelled' }[event];

    outcomes.player_email = await sendEmail(await emailOf(b.player_id), subject(label), playerText[event]);
    outcomes.player_sms = await sendSms(b.contact_phone, playerText[event]);
    if (court?.owner_id && ownerText[event]) {
      const { data: owner } = await db.from('profiles').select('phone').eq('id', court.owner_id).single();
      outcomes.owner_email = await sendEmail(await emailOf(court.owner_id), subject(event === 'requested' ? 'request' : label), ownerText[event]);
      outcomes.owner_sms = await sendSms(owner?.phone, ownerText[event]);
    }
    return json({ ok: true, event, outcomes });
  } catch (e) {
    console.error('Notification error', e);
    return json({ error: 'Notification could not be sent' }, 500);
  }
});
