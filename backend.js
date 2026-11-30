/* SportSpot Supabase integration. Safe to load before app.js. */
(() => {
  const cfg = window.SPORTSPOT_CONFIG || {};
  const configured = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && !cfg.supabaseUrl.includes('YOUR_') && !cfg.supabaseAnonKey.includes('YOUR_'));
  let client = null;
  if (configured && window.supabase?.createClient) {
    client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }
  const timeLabel = (v) => {
    const [h,m] = String(v).slice(0,5).split(':').map(Number);
    const ap = h >= 12 ? 'PM' : 'AM'; return `${h%12||12}:${String(m).padStart(2,'0')} ${ap}`;
  };
  const makeSlots = (open, close) => {
    const toMin = x => { const [h,m] = String(x).slice(0,5).split(':').map(Number); return h*60+m; };
    const out=[]; for(let t=toMin(open);t+30<=toMin(close);t+=30){const h=Math.floor(t/60),m=t%60;out.push(timeLabel(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`));} return out;
  };
  const parseTime = label => { const [hm,ap]=label.split(' '); let [h,m]=hm.split(':').map(Number); if(ap==='PM'&&h!==12)h+=12; if(ap==='AM'&&h===12)h=0; return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:00`; };
  const api = {
    configured, get client(){return client;},
    async session(){ if(!client)return null; const {data}=await client.auth.getSession(); return data.session; },
    async profile(){ const s=await this.session(); if(!s)return null; const {data,error}=await client.from('profiles').select('*').eq('id',s.user.id).single(); if(error)throw error; return data; },
    async oauth(provider){ if(!client)throw new Error('Supabase is not configured. Copy config.example.js to config.js and add your project keys.'); const {error}=await client.auth.signInWithOAuth({provider, options:{redirectTo:location.origin+location.pathname}}); if(error)throw error; },
    async signOut(){ if(client) {const {error}=await client.auth.signOut();if(error)throw error;} },
    async updateContact(phone){const s=await this.session();if(!s)throw new Error('Sign in first.');const {error}=await client.from('profiles').update({phone}).eq('id',s.user.id);if(error)throw error;},
    async saveCourt(id, values){const s=await this.session();if(!s)throw new Error('Sign in first.');const payload={owner_id:s.user.id,name:values.name,sport:values.sport,address:values.location,description:values.description,hourly_rate:Number(values.rate),discounted_rate:values.discount?Number(values.discount):null,opening_time:values.opening_time,closing_time:values.closing_time};const q=id?client.from('courts').update(payload).eq('id',id).eq('owner_id',s.user.id):client.from('courts').insert(payload);const {error}=await q;if(error)throw error;},
    async courts(){ if(!client)return null; const {data,error}=await client.from('courts').select('*').eq('is_active',true).eq('verification_status','verified').order('name'); if(error)throw error; return data.map(c=>({...c,id:c.id,rate:Number(c.hourly_rate),discount:c.discounted_rate?Number(c.discounted_rate):null,location:c.address,hours:`${timeLabel(c.opening_time)} – ${timeLabel(c.closing_time)}`,slots:makeSlots(c.opening_time,c.closing_time),rating:'Verified',accent:'#d8e9d7',kind:'basket',social:''})); },
    async bookings(){ if(!client)return null; const {data,error}=await client.from('bookings').select('*,courts:courts!bookings_court_id_fkey(name,address),profiles:profiles!bookings_player_id_fkey(display_name,phone)').order('starts_at',{ascending:false}); if(error)throw error; return data.map(b=>{const start=new Date(b.starts_at),end=new Date(b.ends_at);const slots=[];for(let t=new Date(start);t<end;t=new Date(t.getTime()+30*60000))slots.push(timeLabel(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t)));return {id:b.id,ref:b.reference,name:b.profiles?.display_name||'Player',contact:b.profiles?.phone||'',courtId:b.court_id,courtName:b.courts?.name||'Court',location:b.courts?.address||'',date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(start),slots,rate:Number(b.hourly_rate),total:Number(b.total),status:b.status==='cancelled'?'Cancelled':'Confirmed',createdAt:b.created_at};}); },
    async bookedSlots(courtId,date){const {data,error}=await client.rpc('get_court_day_availability',{p_court_id:courtId,p_booking_date:date});if(error)throw error;const slots=data?.is_closed?[]:makeSlots(data.opens_at,data.closes_at);return {slots,booked:(data?.booked_slots||[]).map(t=>timeLabel(t)),closed:!!data?.is_closed};},
    async createBooking(courtId,date,slotLabels){ if(!client)throw new Error('Backend is not configured.'); const s=await this.session();if(!s)throw new Error('Please sign in before booking.');const times=slotLabels.map(parseTime);const {data,error}=await client.rpc('create_booking',{p_court_id:courtId,p_booking_date:date,p_start_times:times,p_player_note:null});if(error)throw error;return data; },
    async cancelBooking(id){const {error}=await client.from('bookings').update({status:'cancelled'}).eq('id',id);if(error)throw error;},
    async updateBookingStatus(id,status){if(status!=='cancelled')throw new Error('Unsupported booking status.');const {error}=await client.from('bookings').update({status}).eq('id',id);if(error)throw error;},
    async ownerCourts(){const p=await this.profile();if(!p||!['owner','admin'].includes(p.role))throw new Error('Court-owner access is required.');const {data,error}=await client.from('courts').select('*').eq('owner_id',p.id);if(error)throw error;return data;}
  };
  window.SportSpotBackend=api;
})();
