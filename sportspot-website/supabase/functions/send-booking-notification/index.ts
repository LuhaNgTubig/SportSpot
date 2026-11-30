import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret' };
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });
  const expected = Deno.env.get('BOOKING_WEBHOOK_SECRET');
  if (!expected || req.headers.get('x-webhook-secret') !== expected) return new Response('Unauthorized', { status: 401, headers: cors });
  try {
    const payload = await req.json();
    const bookingId = payload?.record?.id;
    if (!bookingId) return new Response('Missing booking id', { status: 400, headers: cors });
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: booking, error } = await db.from('bookings').select('id,reference,player_id,starts_at,ends_at,total,status,courts:courts!bookings_court_id_fkey(name,address)').eq('id', bookingId).single();
    if (error || !booking) throw error ?? new Error('Booking not found');
    const { data: player } = await db.from('profiles').select('display_name,phone').eq('id', booking.player_id).single();
    const court = Array.isArray(booking.courts) ? booking.courts[0] : booking.courts;
    const when = new Intl.DateTimeFormat('en-PH', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(new Date(booking.starts_at));
    const message = `SportSpot booking ${booking.reference}: ${court.name}, ${when}. Total: PHP ${Number(booking.total).toFixed(2)}. Status: ${booking.status}.`;
    const outcomes: Record<string, string> = {};

    const resendKey = Deno.env.get('RESEND_API_KEY');
    const from = Deno.env.get('EMAIL_FROM');
    // Email address is read from Auth admin API, never from a browser-supplied field.
    const { data: authUser } = await db.auth.admin.getUserById(payload.record.player_id);
    if (resendKey && from && authUser.user?.email) {
      const resp = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [authUser.user.email], subject: `SportSpot booking confirmed · ${booking.reference}`, text: `${message}\n${court.address}` }) });
      outcomes.email = resp.ok ? 'sent' : `failed (${resp.status})`;
    } else outcomes.email = 'not configured or no verified email';

    const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), token = Deno.env.get('TWILIO_AUTH_TOKEN'), fromPhone = Deno.env.get('TWILIO_FROM_NUMBER');
    if (sid && token && fromPhone && player?.phone) {
      const form = new URLSearchParams({ To: player.phone, From: fromPhone, Body: message });
      const auth = btoa(`${sid}:${token}`);
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, { method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
      outcomes.sms = resp.ok ? 'sent' : `failed (${resp.status})`;
    } else outcomes.sms = 'not configured or no phone number';
    return new Response(JSON.stringify({ ok: true, outcomes }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('Notification error', e);
    return new Response(JSON.stringify({ error: 'Notification could not be sent' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});
