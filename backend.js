/* SportSpot ↔ Supabase integration. Safe to load before app.js. */
(() => {
  const cfg = window.SPORTSPOT_CONFIG || {};
  // Accept the URL with or without a trailing slash or "/rest/v1" (a common copy-paste mistake).
  const url = String(cfg.supabaseUrl || '').trim().replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/i, '').replace(/\/+$/, '');
  const key = String(cfg.supabaseAnonKey || '').trim();
  const tz = cfg.timezone || 'Asia/Manila';
  const configured = /^https?:\/\/\S+$/i.test(url) && !!key && !/YOUR_/i.test(url + key);

  let client = null;
  let profileCache = null;   // { uid, at, data }: avoids a network round trip on every click
  if (configured && window.supabase?.createClient) {
    client = window.supabase.createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }
  const c = () => {
    if (!client) throw new Error('Could not reach the SportSpot service. Check your internet connection and reload the page.');
    return client;
  };
  const redirectTo = () => location.origin + location.pathname.replace(/index\.html$/, '');

  // ---------- friendly errors ----------
  const dbMsg = err => err?.code === '42501' ? 'You do not have permission to do that. Please sign in again.' : (err?.message || 'Something went wrong. Please try again.');
  const authMsg = err => {
    const m = String(err?.message || ''), code = err?.code || '';
    if (/invalid login credentials/i.test(m)) return 'Incorrect email or password.';
    if (/email not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox for the confirmation link.';
    if (code === 'over_email_send_rate_limit' || /rate limit/i.test(m)) return 'Too many emails were requested. Please wait a while and try again.';
    if (/already registered/i.test(m)) return 'This email is already registered. Please sign in.';
    return m || 'Something went wrong. Please try again.';
  };
  const fail = (err, mapper = dbMsg) => { const e = new Error(mapper(err)); e.code = err?.code; throw e; };

  // ---------- time helpers ----------
  const timeLabel = v => {
    const [h, m] = String(v).slice(0, 5).split(':').map(Number);
    const ap = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ap}`;
  };
  const toMin = x => { const [h, m] = String(x).slice(0, 5).split(':').map(Number); return h * 60 + m; };
  const makeSlots = (open, close) => {
    const out = [];
    for (let t = toMin(open); t + 30 <= toMin(close); t += 30) {
      out.push(timeLabel(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`));
    }
    return out;
  };
  const parseTime = label => {
    const [hm, ap] = label.split(' ');
    let [h, m] = hm.split(':').map(Number);
    if (ap === 'PM' && h !== 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
  };
  const BUCKET = 'court-images';
  const imageUrl = path => c().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const newId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)));
  const STATUS = { pending: 'Pending', confirmed: 'Confirmed', cancelled: 'Cancelled', declined: 'Declined' };
  const ART = { Basketball: ['basket', '#d8e9d7'], Pickleball: ['pickle', '#e9e8c9'], Badminton: ['badminton', '#dce8ee'], Volleyball: ['badminton', '#dce8ee'] };

  const api = {
    configured,
    get client() { return client; },
    timeLabel,
    imageUrl,

    // ---------- accounts ----------
    async session() { if (!client) return null; const { data } = await client.auth.getSession(); return data.session; },
    async user() { return (await this.session())?.user || null; },
    // Cached for 2 minutes; pass force=true where the role matters (owner portal).
    async profile(force) {
      const s = await this.session();
      if (!s) return null;
      const uid = s.user.id;
      if (!force && profileCache && profileCache.uid === uid && Date.now() - profileCache.at < 120000) return profileCache.data;
      const { data, error } = await c().from('profiles').select('*').eq('id', uid).maybeSingle();
      if (error) fail(error);
      profileCache = { uid, at: Date.now(), data };
      return data;
    },
    async signInEmail(email, password) {
      const { error } = await c().auth.signInWithPassword({ email, password });
      if (error) fail(error, authMsg);
    },
    async signUpEmail(name, email, password) {
      const { data, error } = await c().auth.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: redirectTo() } });
      if (error) fail(error, authMsg);
      // With email confirmation on, an already-registered address comes back with no identities.
      const exists = !!data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0;
      return { session: data.session, exists };
    },
    async resetPassword(email) {
      const { error } = await c().auth.resetPasswordForEmail(email, { redirectTo: redirectTo() });
      if (error) fail(error, authMsg);
    },
    async updatePassword(password) {
      const { error } = await c().auth.updateUser({ password });
      if (error) fail(error, authMsg);
    },
    async oauth(provider) {
      const { error } = await c().auth.signInWithOAuth({ provider, options: { redirectTo: redirectTo() } });
      if (error) fail(error, authMsg);
    },
    async signOut() { if (client) { const { error } = await client.auth.signOut({ scope: 'local' }); if (error) fail(error, authMsg); } },
    onAuthChange(cb) { return c().auth.onAuthStateChange((event, session) => { if (event !== 'TOKEN_REFRESHED') profileCache = null; cb(event, session); }); },
    async updateContact(phone) {
      const s = await this.session();
      if (!s) throw new Error('Sign in first.');
      if (window.SportSpotForms && !window.SportSpotForms.isValidPhone(phone)) throw new Error('Enter a valid mobile number for the selected country.');
      const { data, error } = await c().from('profiles').update({ phone }).eq('id', s.user.id).select('id');
      if (error) fail(error);
      if (!data?.length) throw new Error('Could not save your mobile number.');
      profileCache = null;
    },
    // Saved to the database (table issue_reports); works signed in or out.
    async submitReport({ type, message, contact }) {
      const { error } = await c().rpc('submit_issue_report', {
        p_type: type, p_message: message, p_contact: contact || null,
        p_page_url: (location.origin + location.pathname).slice(0, 500), p_user_agent: String(navigator.userAgent || '').slice(0, 400)
      });
      if (error) fail(error);
    },

    // ---------- courts ----------
    async saveCourt(id, v) {
      const s = await this.session();
      if (!s) throw new Error('Sign in first.');
      const payload = {
        owner_id: s.user.id, name: v.name, sport: v.sport, address: v.location, description: v.description,
        hourly_rate: Number(v.rate), discounted_rate: v.discount ? Number(v.discount) : null,
        opening_time: v.opening_time, closing_time: v.closing_time
      };
      if (id) {
        if (Array.isArray(v.imagePaths)) payload.images = v.imagePaths;
        const { data, error } = await c().from('courts').update(payload).eq('id', id).eq('owner_id', s.user.id).select('id');
        if (error) fail(error);
        if (!data?.length) throw new Error('Could not update this court.');
        return id;
      }
      const { data, error } = await c().from('courts').insert(payload).select('id').single();
      if (error) fail(error);
      return data.id;
    },
    // ---------- court photos ----------
    async uploadCourtImage(courtId, blob) {
      const path = `${courtId}/${newId()}.jpg`;
      const { error } = await c().storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
      if (error) fail(error);
      return path;
    },
    async setCourtImages(courtId, paths) {
      const { data, error } = await c().from('courts').update({ images: paths }).eq('id', courtId).select('id');
      if (error) fail(error);
      if (!data?.length) throw new Error('Could not save the court photos.');
    },
    async removeCourtImages(paths) {
      if (!paths?.length) return;
      try { await c().storage.from(BUCKET).remove(paths); } catch (_e) { /* best effort: unused files are harmless */ }
    },
    async courts() {
      if (!client) return null;
      const { data, error } = await client.from('courts').select('*').eq('is_active', true).eq('verification_status', 'verified').order('name');
      if (error) fail(error);
      return data.map(x => {
        const [kind, accent] = ART[x.sport] || ['badminton', '#dce8ee'];
        return {
          ...x, imagePaths: x.images || [], images: (x.images || []).map(imageUrl), rate: Number(x.hourly_rate), discount: x.discounted_rate ? Number(x.discounted_rate) : null,
          location: x.address, hours: `${timeLabel(x.opening_time)} – ${timeLabel(x.closing_time)}`,
          slots: makeSlots(x.opening_time, x.closing_time), rating: 'Verified', accent, kind, social: ''
        };
      });
    },
    async ownerCourts() {
      const p = await this.profile();
      if (!p || !['owner', 'admin'].includes(p.role)) throw new Error('Court-owner access is required.');
      const { data, error } = await c().from('courts').select('*').eq('owner_id', p.id).order('created_at');
      if (error) fail(error);
      return data;
    },

    // ---------- bookings ----------
    // Oldest first: the interface lists newest first by reversing this order.
    async bookings() {
      const s = await this.session();
      if (!s) return [];
      const { data, error } = await c().from('bookings').select('*').order('created_at', { ascending: true });
      if (error) fail(error);
      const hm = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
      return data.map(b => {
        const start = new Date(b.starts_at), end = new Date(b.ends_at), slots = [];
        for (let t = new Date(start); t < end; t = new Date(t.getTime() + 30 * 60000)) slots.push(timeLabel(hm.format(t)));
        return {
          id: b.id, ref: b.reference, name: b.contact_name, contact: b.contact_phone, email: b.contact_email,
          courtId: b.court_id, courtName: b.court_name, location: b.court_address, date: ymd.format(start), slots,
          rate: Number(b.hourly_rate), total: Number(b.total), status: STATUS[b.status] || b.status,
          createdAt: b.created_at, playerId: b.player_id, isMine: b.player_id === s.user.id
        };
      });
    },
    async bookedSlots(courtId, date) {
      const { data, error } = await c().rpc('get_court_day_availability', { p_court_id: courtId, p_booking_date: date });
      if (error) fail(error);
      const closed = !!data?.is_closed;
      return { slots: closed ? [] : makeSlots(data.opens_at, data.closes_at), booked: (data?.booked_slots || []).map(timeLabel), closed };
    },
    // Sends a booking REQUEST (status "pending"); slots stay open until the owner confirms.
    async createBooking(courtId, date, slotLabels, contact) {
      const s = await this.session();
      if (!s) throw new Error('Please sign in before booking.');
      const { data, error } = await c().rpc('create_booking', {
        p_court_id: courtId, p_booking_date: date, p_start_times: slotLabels.map(parseTime),
        p_contact_name: contact.name, p_contact_phone: contact.phone, p_contact_email: contact.email || null, p_player_note: null
      });
      if (error) fail(error);
      return data;
    },
    async cancelBooking(id) {
      const { data, error } = await c().from('bookings').update({ status: 'cancelled' }).eq('id', id).select('id');
      if (error) fail(error);
      if (!data?.length) throw new Error('Could not cancel this booking. It may already be closed.');
    },
    async updateBookingStatus(id, status) {
      if (status !== 'cancelled') throw new Error('Unsupported booking status.');
      return this.cancelBooking(id);
    },
    // Owner action: 'confirm' closes the time slots; 'decline' rejects the request.
    async respondToBooking(id, action) {
      const { data, error } = await c().rpc('respond_to_booking', { p_booking_id: id, p_action: action });
      if (error) fail(error);
      return data;
    }
  };
  window.SportSpotBackend = api;
})();
