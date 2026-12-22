const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
// Preserve the original homepage before page navigation replaces #app content.
const HOME_CONTENT = $('#app').innerHTML;
const money = n => new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP',maximumFractionDigits:0}).format(n);
const isLive=()=>!!window.SportSpotBackend?.configured;
function toggleMenu(){$('.main-nav').classList.toggle('open')}
const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const addDays = n => {const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const demoCourts = [
 {id:'court-1',name:"Ampayon Sports Hub",sport:'Basketball',location:'Brgy. Ampayon, Butuan City',description:'A spacious outdoor court for friendly games, team practice, and weekend leagues.',rate:500,discount:450,hours:'6:00 AM – 10:00 PM',rating:'4.8',accent:'#d8e9d7',kind:'basket',social:'https://facebook.com/',slots:['7:00 AM','7:30 AM','8:00 AM','8:30 AM','9:00 AM','9:30 AM','10:00 AM','10:30 AM','1:00 PM','1:30 PM','2:00 PM','2:30 PM','4:00 PM','4:30 PM','5:00 PM','5:30 PM']},
 {id:'court-2',name:"Norgam's Pickleball Court",sport:'Pickleball',location:'Brgy. Ampayon, Butuan City',description:'A welcoming pickleball space with marked playing lines and flexible time slots.',rate:350,discount:null,hours:'7:00 AM – 9:00 PM',rating:'4.9',accent:'#e9e8c9',kind:'pickle',social:'https://facebook.com/',slots:['7:00 AM','7:30 AM','8:00 AM','8:30 AM','9:00 AM','9:30 AM','10:00 AM','10:30 AM','1:00 PM','1:30 PM','2:00 PM','2:30 PM','4:00 PM','4:30 PM','5:00 PM','5:30 PM']},
 {id:'court-3',name:'Ampayon Badminton Center',sport:'Badminton',location:'Brgy. Ampayon, Butuan City',description:'Indoor badminton court suited for casual rallies, coaching, and focused practice.',rate:250,discount:225,hours:'8:00 AM – 9:00 PM',rating:'4.7',accent:'#dce8ee',kind:'badminton',social:'https://facebook.com/',slots:['8:00 AM','8:30 AM','9:00 AM','9:30 AM','10:00 AM','10:30 AM','11:00 AM','11:30 AM','1:00 PM','1:30 PM','2:00 PM','2:30 PM','4:00 PM','4:30 PM','5:00 PM','5:30 PM']}
];
let courts = window.SportSpotBackend?.configured ? [] : load('ss-courts',demoCourts);
let bookings = window.SportSpotBackend?.configured ? [] : load('ss-bookings',[]);
let activeFilter='all', selectedCourt=null, selectedDate=today(), selectedSlots=[], merchandise=false, ownerTab='overview';
function load(k,f){try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}}
function save(){localStorage.setItem('ss-courts',JSON.stringify(courts));localStorage.setItem('ss-bookings',JSON.stringify(bookings))}
function toast(msg,type=''){const t=document.createElement('div');t.className='toast '+type;t.textContent=msg;$('#toast-region').append(t);setTimeout(()=>t.remove(),3200)}
function escapeHTML(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function courtArt(c){let bg=c.accent||'#e5eee3';let inner=c.kind==='basket'?'<circle cx="160" cy="105" r="48"/><path d="M112 105h96M160 57v96M112 105a48 48 0 0 0 96 0" />':c.kind==='pickle'?'<rect x="65" y="40" width="190" height="130" rx="4"/><path d="M160 40v130M65 105h190M90 40v130M230 40v130"/><path d="M65 105h190" />':'<rect x="70" y="35" width="180" height="140" rx="3"/><path d="M160 35v140M70 105h180M70 60h180M70 150h180"/>';return `<svg viewBox="0 0 320 205" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="320" height="205" fill="${bg}"/><circle cx="275" cy="22" r="55" fill="#ffffff" opacity=".24"/><path d="M0 175L320 135V205H0Z" fill="#ffffff" opacity=".18"/><g fill="none" stroke="#fff" stroke-width="3" opacity=".9">${inner}</g><path d="M0 190 Q80 160 160 184 T320 170" fill="none" stroke="#fff" stroke-width="2" opacity=".5"/></svg>`}
function courtVisual(c){
  const url=c.images&&c.images[0];
  return courtArt(c)+(url?`<img class="court-img" src="${escapeHTML(url)}" alt="${escapeHTML(c.name)}" loading="lazy" decoding="async" onerror="this.style.display='none'">`:'');
}
function courtGallery(c){
  const imgs=c.images||[];
  if(!imgs.length)return courtArt(c);
  return courtArt(c)+`<img class="court-img" id="gallery-main" src="${escapeHTML(imgs[0])}" alt="${escapeHTML(c.name)} photo 1" decoding="async" onerror="this.style.display='none'">`+(imgs.length>1?`<div class="gallery-thumbs">${imgs.map((u,i)=>`<button type="button" class="gallery-thumb${i?'':' active'}" data-gallery="${i}" aria-label="Show photo ${i+1}"><img src="${escapeHTML(u)}" alt="" loading="lazy"></button>`).join('')}</div>`:'');
}
function bindGallery(c){
  const btns=$$('[data-gallery]');if(!btns.length)return;
  btns.forEach(btn=>btn.addEventListener('click',()=>{
    const i=Number(btn.dataset.gallery),m=$('#gallery-main');
    if(m&&c.images[i]){m.style.display='';m.src=c.images[i];m.alt=`${c.name} photo ${i+1}`}
    btns.forEach(x=>x.classList.toggle('active',x===btn));
  }));
}
function setupPhotos(c){
  try{
    if(!window.SportSpotImages)throw new Error('images.js missing');
    return setupPhotosInner(c);
  }catch(e){
    console.error('SportSpot photo tools unavailable:',e);
    const grid=$('#photo-grid'),input=$('#photo-input');
    if(grid)grid.innerHTML='<p class="muted" style="margin:6px 0;color:#a3544b">The photo tools did not load, so photos cannot be added right now. Refresh the page (Ctrl+F5) and try again. If it keeps happening, make sure images.js was uploaded together with the other site files.</p>';
    if(input)input.disabled=true;
    return {original:[...(c.imagePaths||[])],keep:[...(c.imagePaths||[])],added:[]};
  }
}
function setupPhotosInner(c){
  const st={original:[...(c.imagePaths||[])],keep:[...(c.imagePaths||[])],added:[]};
  const grid=$('#photo-grid'),input=$('#photo-input'),max=SportSpotImages.MAX_PHOTOS;
  const draw=()=>{
    const n=st.keep.length+st.added.length;
    grid.innerHTML=n?[...st.keep.map((p,i)=>`<div class="photo-thumb"><img src="${escapeHTML(SportSpotBackend.imageUrl(p))}" alt="Court photo ${i+1}"><button type="button" class="photo-remove" data-keep="${i}" aria-label="Remove photo">×</button></div>`),...st.added.map((a,i)=>`<div class="photo-thumb"><img src="${a.url}" alt="New court photo"><button type="button" class="photo-remove" data-added="${i}" aria-label="Remove photo">×</button></div>`)].join(''):'<p class="muted" style="margin:6px 0">No photos yet.</p>';
    input.disabled=n>=max;
  };
  grid.addEventListener('click',e=>{
    const k=e.target.closest('[data-keep]'),a=e.target.closest('[data-added]');
    if(k)st.keep.splice(Number(k.dataset.keep),1);
    if(a){const [x]=st.added.splice(Number(a.dataset.added),1);URL.revokeObjectURL(x.url)}
    if(k||a)draw();
  });
  input.addEventListener('change',async()=>{
    const files=[...input.files];input.value='';
    for(const f of files){
      if(st.keep.length+st.added.length>=max){toast(`You can add up to ${max} photos.`,'error');break}
      try{const blob=await SportSpotImages.prepare(f);st.added.push({blob,url:URL.createObjectURL(blob)});draw()}catch(err){toast(err.message,'error')}
    }
  });
  draw();return st;
}
async function saveLiveCourt(id,payload,photos,btn){
  if(btn)btn.disabled=true;
  const uploaded=[];
  try{
    if(id){
      for(const a of photos.added)uploaded.push(await SportSpotBackend.uploadCourtImage(id,a.blob));
      await SportSpotBackend.saveCourt(id,{...payload,imagePaths:[...photos.keep,...uploaded]});
      SportSpotBackend.removeCourtImages(photos.original.filter(p=>!photos.keep.includes(p)));
      closeModal();toast('Court details updated.');renderOwner();return;
    }
    const courtId=await SportSpotBackend.saveCourt(null,payload);
    let note='Court submitted for verification.';
    if(photos.added.length){
      try{
        let failed=0;
        for(const a of photos.added){try{uploaded.push(await SportSpotBackend.uploadCourtImage(courtId,a.blob))}catch{failed++}}
        if(uploaded.length)await SportSpotBackend.setCourtImages(courtId,uploaded);
        if(failed)note=`Court submitted, but ${failed} photo${failed===1?'':'s'} could not be uploaded. Edit the court to add ${failed===1?'it':'them'} again.`;
      }catch{
        SportSpotBackend.removeCourtImages(uploaded);
        note='Court submitted, but the photos could not be saved. Edit the court to add them again.';
      }
    }
    closeModal();toast(note);renderOwner();
  }catch(err){
    if(id&&uploaded.length)SportSpotBackend.removeCourtImages(uploaded);
    toast(err.message||'Could not save court.','error');
    if(btn)btn.disabled=false;
  }
}
function renderCourts(){const q=$('#search-input').value.toLowerCase().trim(),sport=$('#sport-filter').value,sort=$('#sort-filter').value;let list=courts.filter(c=>(activeFilter==='all'||c.sport===activeFilter)&&(sport==='all'||c.sport===sport)&&(!q||`${c.name} ${c.sport} ${c.location} ${c.description}`.toLowerCase().includes(q)));if(sort==='low')list.sort((a,b)=>(a.discount||a.rate)-(b.discount||b.rate));if(sort==='high')list.sort((a,b)=>(b.discount||b.rate)-(a.discount||a.rate));$('#result-count').innerHTML=`${list.length} ${list.length===1?'court':'courts'} <span>in Ampayon</span>`;$('#court-grid').innerHTML=list.map(c=>`<article class="court-card"><div class="court-photo">${courtVisual(c)}<span class="sport-pill">${c.sport}</span><span class="availability-pill">● ${window.SportSpotBackend?.configured?'Live availability':'Demo slots'}</span></div><div class="court-body"><div class="court-location">⌖ ${escapeHTML(c.location)}</div><h3>${escapeHTML(c.name)}</h3><p class="court-desc">${escapeHTML(c.description)}</p><div class="card-meta"><div class="price">${money(c.discount||c.rate)} <small>/ hour${c.discount?` · <s>${money(c.rate)}</s>`:''}</small></div><div class="rating"><b>★</b> ${c.rating||'New'}</div></div><div class="card-actions"><button class="btn btn-outline" data-details="${c.id}">View details</button><button class="btn btn-primary" data-book="${c.id}">Book now <span>→</span></button></div></div></article>`).join('');$('#empty-state').classList.toggle('hidden',list.length>0);$('#court-grid').classList.toggle('hidden',!list.length)}
let currentPage='home',_navToken=0,publicCourts=[];
const bookingsSig=list=>JSON.stringify((list||[]).map(b=>[b.id,b.status]));
async function setPage(page){
  currentPage=page;const token=++_navToken;
  if(page==='home'){
    if(isLive())courts=publicCourts;
    location.hash='';$('#app').innerHTML=HOME_CONTENT;bindMain();renderCourts();
    const root=document.documentElement;root.style.scrollBehavior='auto';window.scrollTo(0,0);root.style.scrollBehavior='';
    bootBackend();
    return;
  }
  if(page==='my-bookings'){
    renderMyBookings();
    if(isLive()){
      try{
        const before=bookingsSig(bookings),fresh=await SportSpotBackend.bookings()||[];
        if(token===_navToken){const changed=bookingsSig(fresh)!==before;bookings=fresh;if(changed)renderMyBookings()}
      }catch(e){if(token===_navToken)toast(e.message||'Could not load live data.','error')}
    }
    return;
  }
  if(page==='owner'){renderOwner();return}
}
function bindMain(){ $$('.nav-link').forEach(b=>b.classList.toggle('active',b.dataset.page==='home'));$('#search-input')?.addEventListener('input',renderCourts);$('#sport-filter')?.addEventListener('change',renderCourts);$('#sort-filter')?.addEventListener('change',renderCourts);$('#search-button')?.addEventListener('click',()=>{renderCourts();$('#browse-section').scrollIntoView({behavior:'smooth'})});$('#quick-filters')?.addEventListener('click',e=>{let b=e.target.closest('[data-filter]');if(!b)return;activeFilter=b.dataset.filter;$$('.chip').forEach(x=>x.classList.toggle('selected',x===b));renderCourts()});$('#clear-filters')?.addEventListener('click',()=>{$('#search-input').value='';$('#sport-filter').value='all';activeFilter='all';$$('.chip').forEach(x=>x.classList.toggle('selected',x.dataset.filter==='all'));renderCourts()});$('#court-grid')?.addEventListener('click',e=>{let d=e.target.closest('[data-details]'),b=e.target.closest('[data-book]');if(d)showDetails(d.dataset.details);if(b)startBooking(b.dataset.book)});$('#report-open')?.addEventListener('click',openReport);$('#account-open')?.addEventListener('click',openAccount);$('#mobile-menu')?.addEventListener('click',toggleMenu)}
function showModal(content){$('#modal-content').innerHTML=content;$('#modal-backdrop').classList.remove('hidden');$('#modal-close').onclick=closeModal}
function closeModal(){$('#modal-backdrop').classList.add('hidden')}
function showDetails(id){let c=courts.find(x=>x.id===id);if(!c)return;showModal(`<div class="eyebrow dark">COURT DETAILS</div><h2>${escapeHTML(c.name)}</h2><p class="modal-sub">${escapeHTML(c.description)}</p><div class="detail-layout"><div class="detail-art">${courtGallery(c)}</div><div class="detail-facts"><div class="fact"><small>LOCATION</small><b>⌖ ${escapeHTML(c.location)}</b></div><div class="fact"><small>OPERATING HOURS</small><b>${escapeHTML(c.hours)}</b></div><div class="fact"><small>HOURLY RATE</small><b>${money(c.discount||c.rate)} ${c.discount?`<s>${money(c.rate)}</s>`:''}</b></div><div class="fact"><small>SPORT</small><b>${escapeHTML(c.sport)}</b></div></div></div><p class="modal-sub" style="margin-top:15px">${c.social?`Social media: <a href="${escapeHTML(c.social)}" target="_blank" rel="noopener">Court social page ↗</a> · `:''}${isLive()?'':'Demo listing; '}Confirm details with the court owner.</p><button class="btn btn-primary block" id="details-book">Check time slots <span>→</span></button>`);$('#details-book').onclick=()=>startBooking(id);bindGallery(c)}
async function startBooking(id){
  const court=courts.find(c=>c.id===id);if(!court)return;
  selectedCourt=court;selectedDate=today();selectedSlots=[];merchandise=false;window._liveReservedSlots=[];
  if(isLive()){
    showModal('<div class="stepper"><span class="step active"><b>1</b> Choose time</span><span class="step"><b>2</b> Review</span><span class="step"><b>3</b> Confirm</span></div><h2>Checking availability…</h2><p class="modal-sub">Loading the latest open times for '+escapeHTML(court.name)+'.</p>');
    try{
      const av=await SportSpotBackend.bookedSlots(id,selectedDate);
      if(selectedCourt!==court||$('#modal-backdrop').classList.contains('hidden'))return;
      window._liveReservedSlots=av.booked;court.slots=av.slots;
      if(av.closed){closeModal();toast('This court is closed on the selected date.','error');return}
    }catch(e){if(selectedCourt===court)closeModal();toast(e.message||'Could not check availability.','error');return}
  }
  renderChooseTime();
}
function reservedSlots(courtId,date){
  const local=bookings.filter(b=>b.courtId===courtId&&b.date===date&&b.status==='Confirmed').flatMap(b=>b.slots);
  const liveSlots=isLive()&&courtId===selectedCourt?.id&&date===selectedDate?(window._liveReservedSlots||[]):[];
  return [...new Set([...local,...liveSlots])];
}
function requestedSlots(courtId,date){
  return [...new Set(bookings.filter(b=>b.courtId===courtId&&b.date===date&&b.status==='Pending'&&b.isMine!==false).flatMap(b=>b.slots))];
}
function renderChooseTime(){let c=selectedCourt;let reserved=reservedSlots(c.id,selectedDate),requested=requestedSlots(c.id,selectedDate);showModal(`<div class="stepper"><span class="step active"><b>1</b> Choose time</span><span class="step"><b>2</b> Review</span><span class="step"><b>3</b> Confirm</span></div><div class="eyebrow dark">RESERVE A COURT</div><h2>Choose your date & time</h2><p class="modal-sub">${escapeHTML(c.name)} · ${money(c.discount||c.rate)} per hour. Each selected slot is 30 minutes.</p><label class="modal-label" for="booking-date">SELECT DATE</label><input type="date" id="booking-date" min="${today()}" value="${selectedDate}"><div class="modal-label">AVAILABLE TIME SLOTS <span style="font-weight:400;letter-spacing:0">(select consecutive slots)</span></div><div class="slot-grid" id="slot-grid">${c.slots.map((s,i)=>{let unavailable=reserved.includes(s)||requested.includes(s);return `<button class="slot ${selectedSlots.includes(s)?'selected':''}" data-slot="${s}" ${unavailable?'disabled':''}>${s}<br><small>${reserved.includes(s)?'Booked':requested.includes(s)?'Requested':'Available'}</small></button>`}).join('')}</div><p class="modal-sub" id="slot-feedback">Select one or more 30-minute slots. Greyed-out times are already booked (confirmed by the court owner) or already requested by you.</p><button class="btn btn-primary block" id="to-review">Review booking <span>→</span></button>`);$('#booking-date').onchange=async e=>{selectedDate=e.target.value;selectedSlots=[];if(window.SportSpotBackend?.configured){const restoreGrid=()=>{const g=$('#slot-grid');if(g){g.style.opacity='';g.style.pointerEvents=''}};$('#slot-grid').style.opacity='.45';$('#slot-grid').style.pointerEvents='none';$('#slot-feedback').textContent='Checking availability…';try{const av=await SportSpotBackend.bookedSlots(c.id,selectedDate);window._liveReservedSlots=av.booked;c.slots=av.slots;if(av.closed){restoreGrid();toast('This court is closed on that date.','error');return}}catch(err){restoreGrid();toast(err.message||'Availability check failed.','error');return}}renderChooseTime()};$('#slot-grid').onclick=e=>{let b=e.target.closest('[data-slot]');if(!b||b.disabled)return;let s=b.dataset.slot;selectedSlots=selectedSlots.includes(s)?selectedSlots.filter(x=>x!==s):[...selectedSlots,s];selectedSlots.sort((a,b)=>c.slots.indexOf(a)-c.slots.indexOf(b));$$('.slot').forEach(x=>x.classList.toggle('selected',selectedSlots.includes(x.dataset.slot)));$('#slot-feedback').textContent=selectedSlots.length?`${selectedSlots.length} slot(s) selected · ${selectedSlots.length*30} minutes`:'Select one or more 30-minute slots.'};$('#to-review').onclick=()=>{if(!selectedDate||selectedDate<today()){toast('Please choose a valid date.','error');return}if(!selectedSlots.length){toast('Select at least one available time slot.','error');return}if(selectedSlots.length>1){let indexes=selectedSlots.map(s=>c.slots.indexOf(s));if(Math.max(...indexes)-Math.min(...indexes)!==indexes.length-1){toast('Choose consecutive time slots for one booking.','error');return}}renderReview()}}
async function renderReview(){
  const c=selectedCourt,live=isLive();
  const minutes=selectedSlots.length*30,hours=minutes/60,rate=c.discount||c.rate,subtotal=rate*hours,discount=c.discount?((c.rate-c.discount)*hours):0,total=subtotal;
  let user=null,profile=null;
  if(live){
    try{
      user=await SportSpotBackend.user();
      if(!user){toast('Please sign in or create an account to reserve a court.','error');openAccount();return}
      profile=await SportSpotBackend.profile();
    }catch(e){toast(e.message||'Could not load your account.','error');return}
  }
  const accountEmail=user?.email||'';
  const savedName=String(profile?.display_name||user?.user_metadata?.full_name||user?.user_metadata?.name||localStorage.getItem('ss-name')||'').trim();
  showModal(`<div class="stepper"><span class="step"><b>✓</b> Choose time</span><span class="step active"><b>2</b> Review</span><span class="step"><b>3</b> Confirm</span></div><div class="eyebrow dark">ALMOST THERE</div><h2>Review your booking</h2><p class="modal-sub">Check your court, date, selected time, and estimated cost before sending your request.</p><div class="summary-box"><div class="summary-row"><span>Court</span><strong>${escapeHTML(c.name)}</strong></div><div class="summary-row"><span>Location</span><strong>${escapeHTML(c.location)}</strong></div><div class="summary-row"><span>Date</span><strong>${new Date(selectedDate+'T00:00:00').toLocaleDateString('en-PH',{weekday:'short',month:'long',day:'numeric',year:'numeric'})}</strong></div><div class="summary-row"><span>Time</span><strong>${selectedSlots[0]} – ${endTime(selectedSlots[selectedSlots.length-1])}</strong></div><div class="summary-row"><span>Duration</span><strong>${hours} hour(s)</strong></div><div class="summary-row"><span>Rate</span><strong>${money(rate)} / hour</strong></div>${discount?`<div class="summary-row"><span>Owner discount</span><strong>− ${money(discount)}</strong></div>`:''}<div class="summary-row total"><span>Estimated total</span><strong>${money(total)}</strong></div></div>${live?'':`<label class="modal-label" style="display:flex;gap:9px;align-items:center;font-weight:500;letter-spacing:0"><input type="checkbox" id="merchandise-toggle" style="width:auto" ${merchandise?'checked':''}> Add demo sports merchandise (+ ₱150)</label><div class="summary-row total"><span>Updated total</span><strong id="updated-total">${money(total+(merchandise?150:0))}</strong></div>`}<label class="modal-label" for="customer-name">YOUR NAME</label><input id="customer-name" maxlength="80" autocomplete="name" placeholder="Enter your name" value="${escapeHTML(savedName)}"><label class="modal-label" for="customer-email">EMAIL${accountEmail?' (FROM YOUR ACCOUNT)':''}</label><input id="customer-email" type="email" inputmode="email" autocomplete="email" maxlength="254" placeholder="example@example.com" value="${escapeHTML(accountEmail)}" ${accountEmail?'readonly aria-readonly="true"':''}><div class="field-hint">${accountEmail?'Your booking uses the email you signed in with.':'Use the format example@example.com.'}</div>${SportSpotForms.phoneFieldHTML('booking-phone',profile?.phone||'')}<div class="notice">${live?'Your request goes to the court owner. The time slots stay open until the owner confirms them; once confirmed they close to other players automatically. Track the status under My bookings.':'This is a front-end class prototype. Your request is saved in this browser only; no real payment or SMS/email notification is sent. Use the Owner portal to confirm it.'}</div><button class="btn btn-outline" id="change-time">← Change time</button> <button class="btn btn-primary" id="confirm-booking">Send booking request <span>→</span></button>`);
  SportSpotForms.bindPhoneField('booking-phone');
  $('#merchandise-toggle')?.addEventListener('change',e=>{merchandise=e.target.checked;$('#updated-total').textContent=money(total+(merchandise?150:0))});
  $('#change-time').onclick=renderChooseTime;
  $('#confirm-booking').onclick=async()=>{
    const btn=$('#confirm-booking');
    const name=$('#customer-name').value.trim().replace(/\s+/g,' '),email=$('#customer-email').value.trim();
    if(name.length<2||name.length>80){toast('Please enter your name (2 to 80 characters).','error');return}
    if(!SportSpotForms.isValidEmail(email)){toast('Enter a valid email address, such as example@example.com.','error');return}
    const phone=SportSpotForms.readPhoneField('booking-phone');
    if(!phone.ok){toast(phone.message,'error');return}
    btn.disabled=true;
    if(live){
      try{
        if(!await SportSpotBackend.session()){toast('Sign in before sending your request.','error');openAccount();return}
        const created=await SportSpotBackend.createBooking(c.id,selectedDate,selectedSlots,{name,email,phone:phone.e164});
        localStorage.setItem('ss-name',name);
        const booking={id:created.id,ref:created.reference,name,contact:phone.e164,email,courtId:c.id,courtName:c.name,location:c.location,date:selectedDate,slots:[...selectedSlots],rate:c.discount||c.rate,total:Number(created.total),status:'Pending',createdAt:created.created_at,isMine:true};
        bookings=[...bookings.filter(x=>x.id!==booking.id),booking];
        renderConfirmation(booking);
        SportSpotBackend.bookings().then(list=>{if(list)bookings=list}).catch(()=>{});
      }catch(err){
        toast(err.message||'Booking failed.','error');
        if(err.code==='23P01'){try{await refreshLiveData();const av=await SportSpotBackend.bookedSlots(c.id,selectedDate);window._liveReservedSlots=av.booked;c.slots=av.slots}catch{}renderChooseTime()}
      }finally{btn.disabled=false}
      return;
    }
    if(reservedSlots(c.id,selectedDate).some(s=>selectedSlots.includes(s))){btn.disabled=false;toast('A selected slot was just booked. Please choose another time.','error');renderChooseTime();return}
    if(requestedSlots(c.id,selectedDate).some(s=>selectedSlots.includes(s))){btn.disabled=false;toast('You already have a request for part of this time.','error');return}
    localStorage.setItem('ss-name',name);
    const ref='SS-'+Date.now().toString().slice(-7);
    const booking={id:ref,ref,name,contact:phone.e164,email,courtId:c.id,courtName:c.name,location:c.location,date:selectedDate,slots:[...selectedSlots],rate:c.discount||c.rate,merchandise,total:(c.discount||c.rate)*(selectedSlots.length/2)+(merchandise?150:0),status:'Pending',createdAt:new Date().toISOString()};
    bookings.push(booking);save();renderConfirmation(booking);
  };
}
function endTime(start){let [time,ampm]=start.split(' '),[h,m]=time.split(':').map(Number);let hour=h%12,mins=m+30;if(mins>=60){hour++;mins-=60}hour%=12;return `${hour||12}:${String(mins).padStart(2,'0')} ${ampm}`}
function renderConfirmation(b){
  const live=isLive(),pending=b.status==='Pending';
  showModal(`<div class="success-mark">${pending?'◷':'✓'}</div><div class="eyebrow dark">${pending?'REQUEST SENT':'RESERVATION CONFIRMED'}</div><h2>${pending?'Waiting for the court owner':'Your game is on!'}</h2><p class="modal-sub">${pending?'Your booking request was sent to the court owner. These time slots stay open to other players until the owner confirms your request; once confirmed they close automatically.':'Your reservation is confirmed.'} ${live?'It is saved to the shared SportSpot database.':'It is saved in this browser only.'} Keep this reference number for your records.</p><div class="reference">BOOKING REFERENCE<b>${escapeHTML(b.ref)}</b></div><div class="summary-box"><div class="summary-row"><span>Status</span><strong>${escapeHTML(b.status)}</strong></div><div class="summary-row"><span>Court</span><strong>${escapeHTML(b.courtName)}</strong></div><div class="summary-row"><span>Date</span><strong>${new Date(b.date+'T00:00:00').toLocaleDateString('en-PH',{month:'long',day:'numeric',year:'numeric'})}</strong></div><div class="summary-row"><span>Time</span><strong>${b.slots[0]} – ${endTime(b.slots[b.slots.length-1])}</strong></div><div class="summary-row"><span>Location</span><strong>${escapeHTML(b.location)}</strong></div><div class="summary-row total"><span>Estimated total</span><strong>${money(b.total)}</strong></div></div><p class="modal-sub">${live?'Email/SMS updates are sent when the notification services are active. You can always check the status under My bookings.':'A real SMS/email acknowledgement requires a connected notification service. This prototype does not send messages or collect payment.'}</p><button class="btn btn-primary block" id="done-booking">Done · Back to courts</button>`);
  $('#done-booking').onclick=()=>{closeModal();toast(pending?'Booking request sent to the court owner.':'Reservation saved.')}
}
async function renderMyBookings(){
  $$('.nav-link').forEach(b=>b.classList.toggle('active',b.dataset.page==='my-bookings'));
  const live=isLive();
  let signedIn=true;
  if(live){try{signedIn=!!await SportSpotBackend.session()}catch{signedIn=false}}
  const mine=bookings.filter(b=>b.isMine!==false);
  const body=!signedIn?'<div class="empty-state"><div class="empty-icon">◷</div><h3>Sign in to see your bookings</h3><p>Your booking requests and reservations are saved to your account.</p><button class="btn btn-primary" id="signin-now">Sign in</button></div>':mine.length?mine.slice().reverse().map(bookingCard).join(''):'<div class="empty-state"><div class="empty-icon">◷</div><h3>No bookings yet</h3><p>Your booking requests and reservations will appear here.</p><button class="btn btn-primary" id="browse-now">Find a court</button></div>';
  $('#app').innerHTML=`<section class="content-section" style="padding-top:55px;min-height:65vh"><div class="eyebrow dark">YOUR ACTIVITY</div><h2 style="font:800 34px Manrope;margin:12px 0">My bookings<span class="green-period">.</span></h2><p class="muted">${live?'Requests stay pending until the court owner confirms them. Everything is stored in the shared SportSpot database.':'View your reservation details and booking receipts saved on this device.'}</p><div style="margin-top:25px;max-width:760px">${body}</div></section>`;
  $('#browse-now')?.addEventListener('click',()=>setPage('home'));
  $('#signin-now')?.addEventListener('click',openAccount);
  $('#app').onclick=e=>{let cancel=e.target.closest('[data-cancel]'),receipt=e.target.closest('[data-receipt]');if(cancel){cancel.disabled=true;cancelBooking(cancel.dataset.cancel).finally(()=>{cancel.disabled=false})}if(receipt)showReceipt(receipt.dataset.receipt)}
}
function statusClass(s){return s==='Cancelled'||s==='Declined'?'cancelled':s==='Pending'?'pending':''}
function bookingCard(b){
  const canCancel=b.status==='Pending'||b.status==='Confirmed';
  return `<div class="booking-item"><div><b>${escapeHTML(b.courtName)}</b><small>${b.date} · ${b.slots[0]} – ${endTime(b.slots[b.slots.length-1])} · ${money(b.total)}</small><small>Ref: ${escapeHTML(b.ref)}</small></div><div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;justify-content:flex-end"><span class="status ${statusClass(b.status)}">${b.status}</span><button class="btn btn-outline btn-small" data-receipt="${b.id}">Receipt</button>${canCancel?`<button class="btn btn-ghost btn-small" data-cancel="${b.id}">${b.status==='Pending'?'Cancel request':'Cancel'}</button>`:''}</div></div>`;
}
async function cancelBooking(id){
  const b=bookings.find(x=>x.id===id);if(!b)return;
  const wasPending=b.status==='Pending';
  if(!confirm(wasPending?'Cancel this booking request?':'Cancel this reservation? Its time slots will open up again.'))return;
  try{
    if(isLive()){await SportSpotBackend.cancelBooking(id);bookings=await SportSpotBackend.bookings()||[]}
    else{b.status='Cancelled';save()}
    renderMyBookings();toast(wasPending?'Booking request cancelled.':'Reservation cancelled.');
  }catch(e){toast(e.message||'Could not cancel booking.','error')}
}
function showReceipt(id){
  const b=bookings.find(x=>x.id===id);if(!b)return;const live=isLive();
  showModal(`<div class="eyebrow dark">SPORTSPOT · BOOKING RECEIPT</div><h2>Reservation receipt</h2><p class="modal-sub">Reference ${escapeHTML(b.ref)}</p><div class="summary-box"><div class="summary-row"><span>Status</span><strong>${escapeHTML(b.status)}</strong></div><div class="summary-row"><span>Customer</span><strong>${escapeHTML(b.name)}</strong></div>${b.email?`<div class="summary-row"><span>Email</span><strong>${escapeHTML(b.email)}</strong></div>`:''}${b.contact?`<div class="summary-row"><span>Mobile</span><strong>${escapeHTML(b.contact)}</strong></div>`:''}<div class="summary-row"><span>Court</span><strong>${escapeHTML(b.courtName)}</strong></div><div class="summary-row"><span>Date & time</span><strong>${b.date}, ${b.slots[0]} – ${endTime(b.slots[b.slots.length-1])}</strong></div><div class="summary-row"><span>Booking cost</span><strong>${money(b.rate*(b.slots.length/2))}</strong></div>${live?'':`<div class="summary-row"><span>Merchandise</span><strong>${b.merchandise?'₱150':'₱0'}</strong></div>`}<div class="summary-row total"><span>Total estimate</span><strong>${money(b.total)}</strong></div></div><div class="notice">${live?'This is a booking record, not proof of payment.':'Demo receipt only — not proof of payment.'}</div><button class="btn btn-primary block" onclick="window.print()">Print receipt</button>`);
}
function ownerBookings(){
  if(!isLive())return bookings;
  const ids=new Set(courts.map(c=>c.id));
  return bookings.filter(b=>ids.has(b.courtId));
}
async function ownerRespond(id,action){
  const b=bookings.find(x=>x.id===id);if(!b)return;
  if(action==='decline'&&!confirm('Decline this booking request?'))return;
  const overlaps=(x)=>x.id!==b.id&&x.courtId===b.courtId&&x.date===b.date&&x.slots.some(s=>b.slots.includes(s));
  try{
    if(isLive()){
      await SportSpotBackend.respondToBooking(id,action);
      bookings=await SportSpotBackend.bookings()||[];
    }else{
      if(b.status!=='Pending')throw new Error('This request has already been answered.');
      if(action==='confirm'){
        if(bookings.some(x=>x.status==='Confirmed'&&overlaps(x)))throw new Error('Another confirmed booking already holds this time. Decline this request.');
        b.status='Confirmed';
        bookings.forEach(x=>{if(x.status==='Pending'&&overlaps(x))x.status='Declined'});
      }else b.status='Declined';
      save();
    }
    renderOwnerView();
    toast(action==='confirm'?'Booking confirmed. Its time slots are now closed to other players.':'Request declined.');
  }catch(err){
    toast(err.message||'Could not update the booking.','error');
    if(isLive()){try{bookings=await SportSpotBackend.bookings()||[];renderOwnerView()}catch{}}
  }
}
function ownerGate(title,text,withSignIn){
  $$('.nav-link').forEach(b=>b.classList.toggle('active',b.dataset.page==='owner'));
  $('#app').innerHTML=`<section class="content-section" style="padding-top:48px;min-height:68vh"><div class="eyebrow dark">OWNER PORTAL</div><h2 style="font:800 30px Manrope;margin:12px 0 8px">${escapeHTML(title)}<span class="green-period">.</span></h2><p class="muted" style="max-width:560px">${escapeHTML(text)}</p>${withSignIn?'<button class="btn btn-primary" id="gate-signin">Sign in</button>':''}</section>`;
  const b=$('#gate-signin');if(b)b.addEventListener('click',openAccount);
  $('#app').onclick=null;
}
async function renderOwner(){
  const live=isLive(),navAt=_navToken;
  if(live){
    if(!$('#owner-content'))ownerGate('Loading your owner portal','One moment…',false);
    try{
      const user=await SportSpotBackend.user();
      if(navAt!==_navToken)return;
      if(!user){ownerGate('Sign in required','Sign in with your court-owner account to manage courts and booking requests.',true);return}
      const profile=await SportSpotBackend.profile(true);
      if(navAt!==_navToken)return;
      if(!profile||!['owner','admin'].includes(profile.role)){ownerGate('Owner account required','The owner portal is restricted to approved court-owner accounts. Contact the SportSpot administrator to verify your ownership and enable this role.',false);return}
      const [rows,list]=await Promise.all([SportSpotBackend.ownerCourts(),SportSpotBackend.bookings()]);
      if(navAt!==_navToken)return;
      courts=rows.map(c=>({...c,id:c.id,name:c.name,sport:c.sport,rate:Number(c.hourly_rate),discount:c.discounted_rate?Number(c.discounted_rate):null,location:c.address,hours:`${SportSpotBackend.timeLabel(c.opening_time)} – ${SportSpotBackend.timeLabel(c.closing_time)}`,slots:demoCourts[0].slots,description:c.description,imagePaths:c.images||[],images:(c.images||[]).map(p=>SportSpotBackend.imageUrl(p))}));
      bookings=list||[];
    }catch(e){if(navAt===_navToken){ownerGate('Could not load the owner portal',e.message||'Please try again.',false);toast(e.message||'Owner access check failed.','error')}return}
  }
  renderOwnerView();
}
function renderOwnerView(){
  const live=isLive();
  $$('.nav-link').forEach(b=>b.classList.toggle('active',b.dataset.page==='owner'));
  const ob=ownerBookings(),confirmed=ob.filter(b=>b.status==='Confirmed'),pending=ob.filter(b=>b.status==='Pending');
  $('#app').innerHTML=`<section class="content-section" style="padding-top:48px;min-height:68vh"><div class="eyebrow dark">COURT MANAGEMENT</div><div style="display:flex;justify-content:space-between;align-items:end;gap:15px;flex-wrap:wrap"><div><h2 style="font:800 34px Manrope;margin:12px 0 7px">Owner portal<span class="green-period">.</span></h2><p class="muted">Manage your court listings and answer booking requests.</p></div><button class="btn btn-primary" id="add-court">＋ Add court</button></div><div class="notice">${live?'Live owner data. New listings are verified and published by the SportSpot administrator. Booking requests need your confirmation; confirming one closes its time slots to other players automatically.':'Demo owner portal: changes are stored in this browser only. Confirm a pending request to close its time slots.'}</div><div class="owner-tabs"><button class="owner-tab ${ownerTab==='overview'?'active':''}" data-owner-tab="overview">Overview</button><button class="owner-tab ${ownerTab==='reservations'?'active':''}" data-owner-tab="reservations">Reservations${pending.length?` (${pending.length})`:''}</button><button class="owner-tab ${ownerTab==='courts'?'active':''}" data-owner-tab="courts">My courts</button></div><div id="owner-content">${ownerTab==='overview'?ownerOverview(confirmed,pending):ownerTab==='reservations'?ownerReservations():ownerCourts()}</div></section>`;
  $('#app').onclick=async e=>{
    const tab=e.target.closest('[data-owner-tab]'),status=e.target.closest('[data-owner-status]'),respond=e.target.closest('[data-owner-respond]'),edit=e.target.closest('[data-edit-court]'),del=e.target.closest('[data-delete-court]');
    if(tab){ownerTab=tab.dataset.ownerTab;renderOwnerView();return}
    if(respond){const label=respond.textContent;respond.disabled=true;respond.textContent='Working…';try{await ownerRespond(respond.dataset.ownerRespond,respond.dataset.action)}finally{respond.disabled=false;respond.textContent=label}return}
    if(status){
      const b=bookings.find(x=>x.id===status.dataset.ownerStatus);
      if(b){
        if(!confirm('Cancel this confirmed booking? Its time slots will open up again.'))return;
        try{
          if(isLive()){await SportSpotBackend.updateBookingStatus(b.id,'cancelled');bookings=await SportSpotBackend.bookings()||[]}
          else{b.status=status.dataset.next;save()}
          renderOwnerView();toast('Booking cancelled. Its time slots are open again.');
        }catch(err){toast(err.message||'Could not cancel booking.','error')}
      }
      return;
    }
    if(edit)editCourt(edit.dataset.editCourt);
    if(del)deleteCourt(del.dataset.deleteCourt);
  };
  $('#add-court').onclick=()=>editCourt(null);
}
function ownerOverview(confirmed,pending){return `<div class="owner-stat-grid"><div class="stat-card"><small>COURT LISTINGS</small><b>${courts.length}</b></div><div class="stat-card"><small>CONFIRMED BOOKINGS</small><b>${confirmed.length}</b></div><div class="stat-card"><small>BOOKING VALUE*</small><b>${money(confirmed.reduce((s,b)=>s+b.total,0))}</b></div></div>${pending.length?`<div class="notice">You have ${pending.length} booking request${pending.length===1?'':'s'} waiting for your response. <button class="link-btn" data-owner-tab="reservations">Review requests</button></div>`:''}<h3 style="font:800 16px Manrope;margin:27px 0 10px">Recent reservations</h3>${confirmed.length?confirmed.slice(-5).reverse().map(b=>`<div class="booking-item"><div><b>${escapeHTML(b.courtName)}</b><small>${escapeHTML(b.name)} · ${b.date} · ${b.slots[0]}</small></div><span class="status">${b.status}</span></div>`).join(''):'<p class="muted">No confirmed reservations yet.</p>'}<p class="muted" style="margin-top:14px">*Booking value is an estimate, not collected revenue.</p>`}
function ownerReservations(){
  const order={Pending:0,Confirmed:1,Declined:2,Cancelled:3};
  const list=ownerBookings().slice().reverse().sort((a,b)=>(order[a.status]??9)-(order[b.status]??9));
  if(!list.length)return '<p class="muted">No reservations have been submitted.</p>';
  return list.map(b=>{
    const actions=b.status==='Pending'?`<button class="btn btn-primary btn-small" data-owner-respond="${b.id}" data-action="confirm">Confirm</button><button class="btn btn-outline btn-small" data-owner-respond="${b.id}" data-action="decline">Decline</button>`:b.status==='Confirmed'?`<button class="btn btn-outline btn-small" data-owner-status="${b.id}" data-next="Cancelled">Cancel</button>`:'';
    return `<div class="booking-item"><div><b>${escapeHTML(b.courtName)}</b><small>${escapeHTML(b.name)} · ${escapeHTML(b.contact||'')}${b.email?' · '+escapeHTML(b.email):''}</small><small>${b.date} · ${b.slots[0]} – ${endTime(b.slots[b.slots.length-1])} (${b.slots.length*30} min)</small><small>${escapeHTML(b.ref)} · ${money(b.total)}</small></div><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end"><span class="status ${statusClass(b.status)}">${b.status}</span>${actions}</div></div>`;
  }).join('');
}
function ownerCourts(){
  const live=isLive();
  if(!courts.length)return '<p class="muted">You have no court listings yet. Use “Add court” to submit one for verification.</p>';
  const state=c=>!live?'demo':c.verification_status==='verified'&&c.is_active?'published':c.verification_status==='rejected'?'rejected':'awaiting verification';
  return courts.map(c=>`<div class="booking-item"><div style="display:flex;align-items:center">${c.images&&c.images[0]?`<img class="owner-thumb" src="${escapeHTML(c.images[0])}" alt="">`:''}<div><b>${escapeHTML(c.name)}</b><small>${escapeHTML(c.sport)} · ${money(c.rate)}/hour · ${escapeHTML(c.hours)} · ${state(c)}</small></div></div><div style="display:flex;gap:6px"><button class="btn btn-outline btn-small" data-edit-court="${c.id}">Edit</button>${live?'':`<button class="btn btn-ghost btn-small" data-delete-court="${c.id}">Delete</button>`}</div></div>`).join('');
}
function editCourt(id){let c=id?courts.find(x=>x.id===id):{name:'',sport:'Basketball',location:'Brgy. Ampayon, Butuan City',description:'',rate:300,discount:'',hours:'7:00 AM – 9:00 PM',slots:['7:00 AM','7:30 AM','8:00 AM','8:30 AM','9:00 AM','9:30 AM','10:00 AM','10:30 AM','1:00 PM','1:30 PM','2:00 PM','2:30 PM'],accent:'#dce9d8',kind:'basket'};showModal(`<div class="eyebrow dark">COURT INFORMATION</div><h2>${id?'Edit court':'Add a court'}</h2><p class="modal-sub">Keep the listing information accurate for players and coaches.</p><form id="court-form"><div class="owner-form-grid"><div><label class="modal-label">COURT NAME</label><input name="name" required value="${escapeHTML(c.name)}"></div><div><label class="modal-label">SPORT</label><select name="sport">${['Basketball','Badminton','Pickleball','Volleyball'].map(s=>`<option ${c.sport===s?'selected':''}>${s}</option>`).join('')}</select></div><div><label class="modal-label">HOURLY RATE (₱)</label><input name="rate" type="number" min="1" required value="${c.rate}"></div><div><label class="modal-label">DISCOUNTED RATE (OPTIONAL)</label><input name="discount" type="number" min="1" value="${c.discount||''}"></div></div><label class="modal-label">LOCATION</label><input name="location" required value="${escapeHTML(c.location)}"><label class="modal-label">DESCRIPTION</label><textarea name="description" required>${escapeHTML(c.description)}</textarea><div class="owner-form-grid"><div><label class="modal-label">OPENING TIME</label><input name="opening_time" type="time" required value="${c.opening_time||'06:00'}"></div><div><label class="modal-label">CLOSING TIME</label><input name="closing_time" type="time" required value="${c.closing_time||'22:00'}"></div></div>${isLive()?'<label class="modal-label">COURT PHOTOS (UP TO 5)</label><div id="photo-grid" class="photo-grid"></div><input id="photo-input" type="file" accept="image/*" multiple><div class="field-hint">JPG, PNG or WebP. Photos are resized automatically and location data is removed. Only upload photos you have the right to use.</div><div class="notice">Listings are reviewed by the SportSpot administrator before players can see them. Changing a rate or hours does not affect existing bookings.</div>':'<label class="modal-label">OPERATING HOURS (DEMO)</label><input name="hours" required value="'+escapeHTML(c.hours)+'">'}<button class="btn btn-primary block" type="submit">Save court details</button></form>`);const photos=isLive()?setupPhotos(c):null;$('#court-form').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),data={...c,id:id||'court-'+Date.now(),name:f.get('name').trim(),sport:f.get('sport'),rate:Number(f.get('rate')),discount:f.get('discount')?Number(f.get('discount')):null,location:f.get('location').trim(),description:f.get('description').trim(),hours:String(f.get('hours')||c.hours||'').trim(),rating:c.rating||'New',social:c.social||'',kind:c.kind||'basket',accent:c.accent||'#dce9d8',slots:c.slots||demoCourts[0].slots};if(data.discount&&data.discount>=data.rate){toast('Discounted rate must be lower than regular rate.','error');return}if(f.get('closing_time')<=f.get('opening_time')){toast('Closing time must be later than opening time.','error');return}if(window.SportSpotBackend?.configured){saveLiveCourt(id,{...data,opening_time:f.get('opening_time'),closing_time:f.get('closing_time')},photos,e.target.querySelector('button[type=submit]'));return}if(id)courts=courts.map(x=>x.id===id?data:x);else courts.push(data);save();closeModal();renderOwner();toast('Court details saved.')}}
function deleteCourt(id){if(!confirm('Delete this court listing? Existing reservations remain in booking history.'))return;courts=courts.filter(c=>c.id!==id);save();renderOwner();toast('Court listing deleted.')}
function openReport(){
  const live=isLive();
  showModal(`<div class="eyebrow dark">HELP US IMPROVE</div><h2>Report a bug or discrepancy</h2><p class="modal-sub">Tell us what went wrong or which court information needs correction.</p><form id="report-form" novalidate><label class="modal-label" for="report-type">REPORT TYPE</label><select id="report-type" name="type"><option>Incorrect court information</option><option>Availability or schedule issue</option><option>Booking problem</option><option>Website bug</option><option>Other</option></select><label class="modal-label" for="report-message">YOUR MESSAGE</label><textarea id="report-message" name="message" maxlength="2000" placeholder="Describe the issue..."></textarea><label class="modal-label" for="report-contact">CONTACT (OPTIONAL)</label><input id="report-contact" name="contact" maxlength="200" placeholder="Email or phone number"><button class="btn btn-primary block" id="report-submit" type="submit">Submit report</button></form>`);
  $('#report-form').onsubmit=async e=>{
    e.preventDefault();
    const f=new FormData(e.target),type=String(f.get('type')||''),message=String(f.get('message')||'').trim(),contact=String(f.get('contact')||'').trim();
    if(message.length<5){toast('Please describe the issue in a little more detail.','error');return}
    if(contact&&!SportSpotForms.isValidEmail(contact)&&!/^\+?[\d][\d\s().-]{5,24}$/.test(contact)){toast('Enter a valid email or phone number, or leave the contact blank.','error');return}
    const btn=$('#report-submit');btn.disabled=true;btn.textContent='Sending…';
    try{
      if(live){await SportSpotBackend.submitReport({type,message,contact})}
      else{let reports=load('ss-reports',[]);reports.push({type,message,contact,createdAt:new Date().toISOString()});localStorage.setItem('ss-reports',JSON.stringify(reports))}
      closeModal();toast(live?'Thank you. Your report was sent to the SportSpot team.':'Thank you. Your demo report was saved locally.');
    }catch(err){toast(err.message||'Could not send your report. Please try again.','error');btn.disabled=false;btn.textContent='Submit report'}
  };
}
async function openAccount(){
  if(!isLive()){
    showModal(`<div class="eyebrow dark">WELCOME TO SPORTSPOT</div><h2>Demo player profile</h2><p class="modal-sub">The live account system is not configured yet. Add your Supabase settings to enable secure sign-in.</p><label class="modal-label">DISPLAY NAME</label><input id="profile-name" value="${escapeHTML(localStorage.getItem('ss-name')||'')}" placeholder="Your name"><div class="notice">This local profile is only for preview. It is not a secure account.</div><button class="btn btn-primary block" id="save-profile">Save demo profile</button>`);
    $('#save-profile').onclick=()=>{localStorage.setItem('ss-name',$('#profile-name').value.trim());closeModal();toast('Demo profile saved on this device.')};
    return;
  }
  let user=null,profile=null;
  try{user=await SportSpotBackend.user();profile=user?await SportSpotBackend.profile():null}catch(e){toast(e.message||'Could not load your account.','error')}
  if(!user){renderAuthForm('signin');return}
  showModal(`<div class="eyebrow dark">SPORTSPOT ACCOUNT</div><h2>Your account</h2><p class="modal-sub">Signed in as <b>${escapeHTML(user.email||profile?.display_name||'your account')}</b>${profile?.role&&profile.role!=='player'?` · ${escapeHTML(profile.role)} account`:''}.</p>${SportSpotForms.phoneFieldHTML('account-phone',profile?.phone||'',{label:'MOBILE NUMBER FOR SMS UPDATES'})}<button class="btn btn-outline block" id="save-contact" style="margin-top:12px">Save mobile number</button><button class="btn btn-ghost block" id="logout-button">Sign out</button>`);
  SportSpotForms.bindPhoneField('account-phone');
  $('#save-contact').onclick=async()=>{const r=SportSpotForms.readPhoneField('account-phone');if(!r.ok){toast(r.message,'error');return}try{await SportSpotBackend.updateContact(r.e164);toast('Mobile number saved.')}catch(e){toast(e.message,'error')}};
  $('#logout-button').onclick=()=>SportSpotBackend.signOut().then(()=>{closeModal();toast('Signed out.')}).catch(e=>toast(e.message,'error'));
}
function showAuthNotice(title,text){showModal(`<div class="eyebrow dark">SPORTSPOT ACCOUNT</div><h2>${escapeHTML(title)}</h2><p class="modal-sub">${escapeHTML(text)}</p><button class="btn btn-primary block" id="notice-close">OK</button>`);$('#notice-close').onclick=closeModal}
function renderAuthForm(mode){
  const signup=mode==='signup',reset=mode==='reset';
  showModal(`<div class="eyebrow dark">SPORTSPOT ACCOUNT</div><h2>${reset?'Reset your password':signup?'Create an account':'Sign in'}</h2><p class="modal-sub">${reset?'Enter your account email and we will send you a reset link.':'Use your email, or continue with Google or Facebook. Court-owner access is granted only after owner verification.'}</p><form id="auth-form" novalidate>${signup?'<label class="modal-label" for="auth-name">FULL NAME</label><input id="auth-name" autocomplete="name" maxlength="80">':''}<label class="modal-label" for="auth-email">EMAIL</label><input id="auth-email" type="email" inputmode="email" autocomplete="email" maxlength="254" placeholder="example@example.com">${reset?'':`<label class="modal-label" for="auth-password">PASSWORD</label><input id="auth-password" type="password" autocomplete="${signup?'new-password':'current-password'}" maxlength="72">${signup?'<div class="field-hint">At least 8 characters.</div>':''}`}<button class="btn btn-primary block" type="submit" id="auth-submit" style="margin-top:16px">${reset?'Send reset link':signup?'Create account':'Sign in'}</button></form>${reset?'':'<div class="auth-divider"><span>or</span></div><button class="btn btn-outline block" id="google-login" style="margin-top:0">Continue with Google</button><button class="btn btn-outline block" id="facebook-login" style="margin-top:10px">Continue with Facebook</button>'}<p class="modal-sub" style="margin:16px 0 0">${reset?'<button class="link-btn" id="auth-back">Back to sign in</button>':signup?'Already have an account? <button class="link-btn" id="auth-switch">Sign in</button>':'New here? <button class="link-btn" id="auth-switch">Create an account</button> · <button class="link-btn" id="auth-forgot">Forgot password?</button>'}</p>`);
  $('#auth-switch')?.addEventListener('click',()=>renderAuthForm(signup?'signin':'signup'));
  $('#auth-forgot')?.addEventListener('click',()=>renderAuthForm('reset'));
  $('#auth-back')?.addEventListener('click',()=>renderAuthForm('signin'));
  $('#google-login')?.addEventListener('click',()=>SportSpotBackend.oauth('google').catch(e=>toast(e.message,'error')));
  $('#facebook-login')?.addEventListener('click',()=>SportSpotBackend.oauth('facebook').catch(e=>toast(e.message,'error')));
  $('#auth-form').onsubmit=async e=>{
    e.preventDefault();
    const email=$('#auth-email').value.trim(),password=$('#auth-password')?.value||'',name=($('#auth-name')?.value||'').trim().replace(/\s+/g,' ');
    if(!SportSpotForms.isValidEmail(email)){toast('Enter a valid email address, such as example@example.com.','error');return}
    if(signup&&(name.length<2||name.length>80)){toast('Please enter your full name.','error');return}
    if(!reset&&signup&&password.length<8){toast('Use a password of at least 8 characters.','error');return}
    if(!reset&&!signup&&!password){toast('Enter your password.','error');return}
    const btn=$('#auth-submit');btn.disabled=true;
    try{
      if(reset){await SportSpotBackend.resetPassword(email);showAuthNotice('Check your email','If an account exists for that address, a password reset link is on its way.')}
      else if(signup){
        const r=await SportSpotBackend.signUpEmail(name,email,password);
        if(r.exists){toast('This email is already registered. Please sign in.','error');renderAuthForm('signin')}
        else if(r.session){closeModal();toast('Account created. You are signed in.')}
        else showAuthNotice('Confirm your email','We sent a confirmation link to '+email+'. Open it to finish creating your account, then sign in.');
      }else{await SportSpotBackend.signInEmail(email,password);closeModal();toast('Signed in.')}
    }catch(err){toast(err.message||'Something went wrong.','error');btn.disabled=false}
  };
}
function renderNewPassword(){
  showModal(`<div class="eyebrow dark">SPORTSPOT ACCOUNT</div><h2>Choose a new password</h2><p class="modal-sub">Use at least 8 characters.</p><form id="newpw-form" novalidate><label class="modal-label" for="newpw-1">NEW PASSWORD</label><input id="newpw-1" type="password" autocomplete="new-password" maxlength="72"><label class="modal-label" for="newpw-2">CONFIRM PASSWORD</label><input id="newpw-2" type="password" autocomplete="new-password" maxlength="72"><button class="btn btn-primary block" type="submit" style="margin-top:16px">Update password</button></form>`);
  $('#newpw-form').onsubmit=async e=>{
    e.preventDefault();
    const a=$('#newpw-1').value,b=$('#newpw-2').value;
    if(a.length<8){toast('Use a password of at least 8 characters.','error');return}
    if(a!==b){toast('The two passwords do not match.','error');return}
    try{await SportSpotBackend.updatePassword(a);closeModal();toast('Password updated.')}catch(err){toast(err.message||'Could not update password.','error')}
  };
}
async function refreshLiveData(){if(!window.SportSpotBackend?.configured)return;const [c,b]=await Promise.all([SportSpotBackend.courts(),SportSpotBackend.bookings()]);publicCourts=c||[];if(currentPage==="home")courts=publicCourts;bookings=b||[]}
let _authBound=false,_bootedOnce=false;
async function updateAvatar(){
  const el=$('#account-open');if(!el||!isLive())return;
  try{
    const user=await SportSpotBackend.user();
    if(!user){el.textContent='JD';return}
    let label='';try{label=String((await SportSpotBackend.profile())?.display_name||'').trim()}catch{}
    label=label||user.user_metadata?.full_name||user.email||'?';
    const parts=label.split(/[\s@._-]+/).filter(Boolean);
    el.textContent=(parts.length>1?parts[0][0]+parts[1][0]:(parts[0]||'?').slice(0,2)).toUpperCase();
  }catch{}
}
async function bootBackend(){
  if(!isLive())return;
  try{
    const beforeSig=JSON.stringify(publicCourts);
    await refreshLiveData();
    if($('#court-grid')&&(JSON.stringify(publicCourts)!==beforeSig||!_bootedOnce))renderCourts();
    _bootedOnce=true;
    updateAvatar();
    if(!_authBound){
      _authBound=true;
      SportSpotBackend.onAuthChange((event)=>{
        if(event==='INITIAL_SESSION')return;
        // Deferred: awaiting Supabase calls directly inside this callback can deadlock the auth lock.
        setTimeout(async()=>{
          try{
            await refreshLiveData();
            if($('#court-grid'))renderCourts();
            updateAvatar();
            if(event==='PASSWORD_RECOVERY')renderNewPassword();
          }catch(e){toast('Could not refresh account data.','error')}
        },0);
      });
    }
    const hero=$('#home-hero p');if(hero)hero.textContent='Discover verified sports courts, check shared availability, and send your booking request in a few clicks.';
    const proof=$('.hero-proof');if(proof)proof.innerHTML='<span class="proof-icon">✓</span> Verified listings <span class="proof-dot">·</span> Owner-confirmed bookings <span class="proof-dot">·</span> No double-booking';
  }catch(e){courts=[];bookings=[];if($('#court-grid'))renderCourts();toast('Live backend connection failed: '+(e.message||'check configuration'),'error')}
}
$('#report-open').addEventListener('click',openReport);$('#account-open').addEventListener('click',openAccount);$('#mobile-menu').addEventListener('click',toggleMenu);$('#modal-close').addEventListener('click',closeModal);$('#modal-backdrop').addEventListener('click',e=>{if(e.target.id==='modal-backdrop')closeModal()});document.addEventListener('click',e=>{let p=e.target.closest('[data-page]');if(p){e.preventDefault();setPage(p.dataset.page)}});bindMain();if(isLive()){courts=[];$('#court-grid').innerHTML='<p class="muted" style="grid-column:1/-1;padding:30px 0">Loading courts…</p>';$('#result-count').textContent='Loading…'}else renderCourts();bootBackend();
