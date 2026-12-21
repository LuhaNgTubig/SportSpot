/* SportSpot form validation: e-mail format and country-specific mobile numbers.
   The same rules are enforced again inside the database (public.is_valid_email / public.is_valid_phone),
   so changing a country here means changing it in supabase/schema.sql too. */
(() => {
  // iso, name, dial (calling code), pattern (national mobile number, no leading 0),
  // example (placeholder), max (most national digits), trunk (a leading 0 is dropped when typed)
  const COUNTRIES = [
    {iso:"PH",name:"Philippines",dial:"63",pattern:"9\\d{9}",example:"917 123 4567",max:10,trunk:true},
    {iso:"AU",name:"Australia",dial:"61",pattern:"4\\d{8}",example:"412 345 678",max:9,trunk:true},
    {iso:"CN",name:"China",dial:"86",pattern:"1[3-9]\\d{9}",example:"131 2345 6789",max:11,trunk:false},
    {iso:"FR",name:"France",dial:"33",pattern:"[67]\\d{8}",example:"6 12 34 56 78",max:9,trunk:true},
    {iso:"DE",name:"Germany",dial:"49",pattern:"1[567]\\d{8,9}",example:"151 23456789",max:11,trunk:true},
    {iso:"HK",name:"Hong Kong",dial:"852",pattern:"[569]\\d{7}",example:"5123 4567",max:8,trunk:false},
    {iso:"IN",name:"India",dial:"91",pattern:"[6-9]\\d{9}",example:"81234 56789",max:10,trunk:true},
    {iso:"ID",name:"Indonesia",dial:"62",pattern:"8\\d{8,11}",example:"812 3456 7890",max:12,trunk:true},
    {iso:"IT",name:"Italy",dial:"39",pattern:"3\\d{8,9}",example:"312 345 6789",max:10,trunk:false},
    {iso:"JP",name:"Japan",dial:"81",pattern:"[789]0\\d{8}",example:"90 1234 5678",max:10,trunk:true},
    {iso:"MY",name:"Malaysia",dial:"60",pattern:"1\\d{8,9}",example:"12 345 6789",max:10,trunk:true},
    {iso:"NZ",name:"New Zealand",dial:"64",pattern:"2\\d{7,9}",example:"21 234 5678",max:10,trunk:true},
    {iso:"SA",name:"Saudi Arabia",dial:"966",pattern:"5\\d{8}",example:"51 234 5678",max:9,trunk:true},
    {iso:"SG",name:"Singapore",dial:"65",pattern:"[89]\\d{7}",example:"8123 4567",max:8,trunk:false},
    {iso:"KR",name:"South Korea",dial:"82",pattern:"1\\d{8,9}",example:"10 1234 5678",max:10,trunk:true},
    {iso:"ES",name:"Spain",dial:"34",pattern:"[67]\\d{8}",example:"612 345 678",max:9,trunk:false},
    {iso:"TW",name:"Taiwan",dial:"886",pattern:"9\\d{8}",example:"912 345 678",max:9,trunk:true},
    {iso:"TH",name:"Thailand",dial:"66",pattern:"[689]\\d{8}",example:"81 234 5678",max:9,trunk:true},
    {iso:"AE",name:"United Arab Emirates",dial:"971",pattern:"5\\d{8}",example:"50 123 4567",max:9,trunk:true},
    {iso:"GB",name:"United Kingdom",dial:"44",pattern:"7[1-57-9]\\d{8}",example:"7912 345678",max:10,trunk:true},
    {iso:"US",name:"United States / Canada",dial:"1",pattern:"[2-9]\\d{2}[2-9]\\d{6}",example:"202 555 0123",max:10,trunk:false},
    {iso:"VN",name:"Vietnam",dial:"84",pattern:"[35789]\\d{8}",example:"912 345 678",max:9,trunk:true}
  ];
  const byIso = Object.fromEntries(COUNTRIES.map(c => [c.iso, c]));
  const rx = c => new RegExp('^(?:' + c.pattern + ')$');
  const digits = s => String(s || '').replace(/\D/g, '');
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  // ---------- e-mail ----------
  const EMAIL_RE = /^[a-z0-9._%+-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;
  function isValidEmail(value) {
    const s = String(value || '').trim();
    return s.length <= 254 && EMAIL_RE.test(s) && !/\.\./.test(s) && !/^\./.test(s) && !/\.@/.test(s);
  }

  // ---------- phone ----------
  // "+<dial><national digits>" -> { country, national } (dial codes are prefix-free, so this is unambiguous)
  function detect(raw) {
    const d = digits(raw);
    for (const len of [3, 2, 1]) {
      const dial = d.slice(0, len);
      if (dial.length !== len) continue;
      const country = COUNTRIES.find(c => c.dial === dial);
      if (country) return { country, national: d.slice(len) };
    }
    return null;
  }
  const capDigits = (c, d) => d.slice(0, c.max + (c.trunk && d.startsWith('0') ? 1 : 0));

  function toE164(iso, input) {
    const c = byIso[iso];
    if (!c) return { ok: false, message: 'Choose your country.' };
    const raw = String(input || '').trim();
    if (!raw) return { ok: false, message: 'Enter your mobile number.' };
    if (!/^[\d\s().-]+$/.test(raw.replace(/^\+/, ''))) return { ok: false, message: 'Use digits only in the mobile number.' };
    let national;
    if (raw.startsWith('+')) {
      const det = detect(raw);
      if (!det || det.country.iso !== iso) return { ok: false, message: 'This number does not match the selected country (+' + c.dial + ').' };
      national = det.national;
    } else {
      national = digits(raw);
      if (c.trunk && national.startsWith('0')) national = national.slice(1);
    }
    if (!rx(c).test(national)) {
      return { ok: false, message: 'Enter a valid ' + c.name + ' mobile number, for example ' + c.example + ' (without +' + c.dial + ').' };
    }
    return { ok: true, e164: '+' + c.dial + national };
  }

  function splitE164(value) {
    const s = String(value || '').trim();
    if (!/^\+\d+$/.test(s)) return null;
    const det = detect(s);
    if (!det || !rx(det.country).test(det.national)) return null;
    return { iso: det.country.iso, national: det.national };
  }
  const isValidPhone = value => !!splitE164(value);

  // ---------- phone field (country list + number box) ----------
  const hintText = c => 'Mobile number for ' + c.name + ', without the country code (+' + c.dial + '). Example: ' + c.example + '.';

  function phoneFieldHTML(id, e164, opts) {
    const o = opts || {};
    const sp = e164 ? splitE164(e164) : null;
    const iso = sp ? sp.iso : 'PH';
    const c = byIso[iso];
    const options = COUNTRIES.map(x => '<option value="' + x.iso + '"' + (x.iso === iso ? ' selected' : '') + '>' + esc(x.name) + ' (+' + x.dial + ')</option>').join('');
    return '<label class="modal-label" for="' + id + '-national">' + esc(o.label || 'CONTACT NUMBER') + '</label>' +
      '<div class="phone-row"><select id="' + id + '-country" aria-label="Country">' + options + '</select>' +
      '<input id="' + id + '-national" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="' + esc(c.example) + '" value="' + (sp ? sp.national : '') + '"></div>' +
      '<div class="field-hint" id="' + id + '-hint">' + esc(hintText(c)) + '</div>';
  }

  function bindPhoneField(id) {
    const sel = document.getElementById(id + '-country');
    const inp = document.getElementById(id + '-national');
    const hint = document.getElementById(id + '-hint');
    if (!sel || !inp) return;
    const refresh = () => {
      const c = byIso[sel.value];
      inp.placeholder = c.example;
      if (hint) hint.textContent = hintText(c);
    };
    sel.addEventListener('change', () => {
      refresh();
      inp.value = capDigits(byIso[sel.value], digits(inp.value));
    });
    inp.addEventListener('input', () => {
      const v = inp.value;
      if (v.trim().startsWith('+')) {            // pasted or autofilled international number
        const det = detect(v.trim());
        if (det) { sel.value = det.country.iso; refresh(); inp.value = capDigits(det.country, det.national); return; }
        inp.value = ('+' + digits(v)).slice(0, 5); // still typing the country code
        return;
      }
      inp.value = capDigits(byIso[sel.value], digits(v));
    });
  }

  function readPhoneField(id) {
    const sel = document.getElementById(id + '-country');
    const inp = document.getElementById(id + '-national');
    if (!sel || !inp) return { ok: false, message: 'Enter your mobile number.' };
    return toE164(sel.value, inp.value);
  }

  window.SportSpotForms = { COUNTRIES, isValidEmail, isValidPhone, toE164, splitE164, phoneFieldHTML, bindPhoneField, readPhoneField };
})();
