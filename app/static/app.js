/* VYTA — pemantau gizi makan siang MBG (Makan Bergizi Gratis).
 * Satu catatan = satu porsi makan siang MBG di sekolah.
 * Kecukupan dinilai terhadap 30–35% AKG harian (standar makan siang MBG dari BGN),
 * dengan AKG menurut usia & jenis kelamin (PMK 28/2019), dikoreksi berat badan aktual.
 * Server: POST /analyze, GET /foods, POST /dataset/new-menu.
 * Riwayat dan profil disimpan di perangkat ini (localStorage).
 */
'use strict';

const STORE_KEY = 'vyta.v1';
const NUTRIENTS = ['kcal', 'protein_g', 'carb_g', 'fat_g', 'fiber_g'];
const LUNCH_MIN = 0.30;      // batas bawah porsi makan siang MBG (% AKG harian)
const LUNCH_MAX = 0.35;      // batas atas
const ALMOST = 0.9;          // ≥ 90% dari batas bawah = "hampir memenuhi"
const ABOVE_SHARE = 0.45;    // energi/lemak > 45% AKG harian = berlebih untuk sekali makan
const WEIGHT_ADJ = [0.75, 1.25]; // batas koreksi berat badan
const MANUAL_COLOR = '#1f8a8a';

// AKG 2019 (PMK 28/2019) per orang per hari. bb = berat badan acuan (kg), tb = tinggi acuan (cm).
const AKG = [
  { min: 4, max: 6, sex: 'any', label: '4–6 years', bb: 19, tb: 113, kcal: 1400, protein_g: 25, fat_g: 50, carb_g: 220, fiber_g: 20 },
  { min: 7, max: 9, sex: 'any', label: '7–9 years', bb: 27, tb: 130, kcal: 1650, protein_g: 40, fat_g: 55, carb_g: 250, fiber_g: 23 },
  { min: 10, max: 12, sex: 'm', label: 'boys 10–12 years', bb: 36, tb: 145, kcal: 2000, protein_g: 50, fat_g: 65, carb_g: 300, fiber_g: 28 },
  { min: 10, max: 12, sex: 'f', label: 'girls 10–12 years', bb: 38, tb: 147, kcal: 1900, protein_g: 55, fat_g: 65, carb_g: 280, fiber_g: 27 },
  { min: 13, max: 15, sex: 'm', label: 'boys 13–15 years', bb: 50, tb: 163, kcal: 2400, protein_g: 70, fat_g: 80, carb_g: 350, fiber_g: 34 },
  { min: 13, max: 15, sex: 'f', label: 'girls 13–15 years', bb: 48, tb: 156, kcal: 2050, protein_g: 65, fat_g: 70, carb_g: 300, fiber_g: 29 },
  { min: 16, max: 18, sex: 'm', label: 'boys 16–18 years', bb: 60, tb: 168, kcal: 2650, protein_g: 75, fat_g: 85, carb_g: 400, fiber_g: 37 },
  { min: 16, max: 18, sex: 'f', label: 'girls 16–18 years', bb: 52, tb: 159, kcal: 2100, protein_g: 65, fat_g: 70, carb_g: 300, fiber_g: 29 },
];
const NUT = {
  kcal: { label: 'Energy', unit: 'kcal', color: 'var(--primary)', track: '#efeafb' },
  protein_g: { label: 'Protein', unit: 'g', color: 'var(--protein)', track: '#e7edf7' },
  carb_g: { label: 'Carbohydrates', unit: 'g', color: 'var(--carb)', track: '#f1eee6' },
  fat_g: { label: 'Fat', unit: 'g', color: 'var(--fat)', track: '#f6e8e4' },
  fiber_g: { label: 'Fiber', unit: 'g', color: 'var(--fiber)', track: '#e4f2e9' },
};
const ROLES = [
  { id: 'student', label: 'Student', text: 'See whether your MBG lunch gave you the nutrition you need.' },
  { id: 'parent', label: 'Parent', text: 'Know what nutrition your child gets from the MBG lunch at school.' },
  { id: 'school', label: 'School', text: 'Check MBG menus against the lunch standard and send feedback to the MBG kitchen (SPPG).' },
];
const ROLE_MIGRATE = { siswa: 'student', ortu: 'parent', sekolah: 'school' };
const STATUS = {
  met: { label: 'Meets lunch needs', badge: 'ok', dot: 'var(--primary)' },
  almost: { label: 'Almost meets lunch needs', badge: 'warn', dot: '#c98a12' },
  notmet: { label: 'Does not meet lunch needs yet', badge: 'danger', dot: 'var(--danger)' },
};
// Saran bila zat gizi kurang, per peran.
const ADVICE_LOW = {
  protein_g: {
    student: 'Protein helps you grow and stay strong. Try to eat egg, fish, chicken, tempeh, or tofu at dinner.',
    parent: 'Add a protein-rich dish at home today, such as egg, fish, chicken, tempeh, or tofu.',
    school: 'Ask the MBG kitchen (SPPG) to add or enlarge the protein side dish (egg, chicken, fish, tempeh, or tofu).',
  },
  fiber_g: {
    student: 'Eat your vegetables and fruit. They keep your tummy healthy.',
    parent: 'Offer vegetables or fruit at home today to make up the fiber.',
    school: 'Ask the MBG kitchen to add more vegetables or include a portion of fruit.',
  },
  kcal: {
    student: 'This lunch may not give you enough energy for the afternoon. Have a healthy snack after school.',
    parent: 'The lunch was low in energy. A healthy snack after school can help.',
    school: 'The portion looks too small for this age group. Ask the MBG kitchen to check portion sizes against the standard.',
  },
  carb_g: {
    student: 'Finish your rice. Carbohydrates give you energy to learn and play.',
    parent: 'Carbohydrates were low. Make sure dinner includes rice, potatoes, or another staple food.',
    school: 'Ask the MBG kitchen to check the staple food portion (rice or a substitute).',
  },
};
const ADVICE_HIGH = {
  kcal: {
    student: 'This lunch was quite large. Eat slowly and stop when you are full.',
    parent: 'The lunch was higher in energy than needed. Keep dinner lighter today.',
    school: 'Energy is above the lunch range. Ask the MBG kitchen to review portion sizes.',
  },
  fat_g: {
    student: 'This lunch had a lot of fat, probably from fried food.',
    parent: 'The lunch was high in fat. Choose steamed or boiled dishes at home.',
    school: 'Fat is above the lunch range. Suggest the MBG kitchen fry less and steam, boil, or stir-fry more.',
  },
};
const TIPS = [
  'A balanced MBG lunch has a staple food, a protein side dish, vegetables, and fruit.',
  'Fill half your plate with vegetables and fruit. The fiber keeps you full longer.',
  'Tempeh and tofu are affordable, nutritious sources of plant protein.',
  'Drink enough water, about 8 glasses a day.',
  'Breakfast at home helps you focus before the MBG lunch.',
];

/* ---------- ikon ---------- */
const I = (d, w = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  home: I('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>'),
  history: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  chart: I('<path d="M3 21h18"/><path d="M6 17v-6"/><path d="M12 17V5"/><path d="M18 17v-9"/>'),
  user: I('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  camera: I('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  image: I('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'),
  back: I('<path d="m15 5-7 7 7 7"/>', 2),
  next: I('<path d="m9 5 7 7-7 7"/>', 2.2),
  check: I('<path d="m5 12 4.5 4.5L19 7"/>', 2.4),
  plus: I('<path d="M12 5v14M5 12h14"/>', 2.2),
  minus: I('<path d="M5 12h14"/>', 2.4),
  edit: I('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>', 2),
  refresh: I('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>', 2),
  search: I('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 2),
  bulb: I('<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'),
  info: I('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>'),
  alert: I('<path d="M12 3 2 20h20z"/><path d="M12 10v4"/><path d="M12 17h.01"/>'),
  save: I('<path d="M6 3h12v18l-6-4-6 4z"/>', 2),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>'),
  down: I('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 20h16"/>'),
  landscape: I('<rect x="2" y="6" width="20" height="12" rx="2.5"/><path d="M18 10v4"/>'),
  rotate: I('<rect x="7" y="2" width="10" height="16" rx="2" opacity=".45"/><rect x="2" y="9" width="16" height="10" rx="2"/><path d="M19 4a4 4 0 0 1 3 4"/><path d="m22 5 0 3-3 0"/>'),
  copy: I('<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v1"/>'),
  upload: I('<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 20h16"/>'),
  tray: I('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 12h18M9 5v7M15 5v7"/>'),
};

/* ---------- utilitas ---------- */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt0 = (v) => Math.round(v || 0).toLocaleString('en-US');
const fmt1 = (v) => (Math.round((v || 0) * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtN = (k, v) => (k === 'kcal' ? fmt0(v) : fmt1(v));
const pct = (v, t) => (t > 0 ? Math.round((v / t) * 100) : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtDate = (d) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
const fmtDateLong = (d) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const listWords = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
let uidCounter = 0;
const uid = () => `${Date.now().toString(36)}${(uidCounter++).toString(36)}`;

function dayLabel(key) {
  const today = new Date();
  const yest = new Date(); yest.setDate(today.getDate() - 1);
  const d = new Date(`${key}T12:00:00`);
  if (key === dayKey(today)) return `Today · ${fmtDate(d)}`;
  if (key === dayKey(yest)) return `Yesterday · ${fmtDate(d)}`;
  return fmtDate(d);
}

/* ---------- penyimpanan di perangkat ---------- */
function defaultProfile() { return { name: '', role: 'student', sex: 'm', age: 11, weight: null, height: null, school: '' }; }

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      const p = Object.assign(defaultProfile(), d.profile || {});
      p.role = ROLE_MIGRATE[p.role] || p.role;
      if (!ROLES.some((r) => r.id === p.role)) p.role = 'student';
      delete p.targets; // versi lama: target harian manual
      return { profile: p, meals: Array.isArray(d.meals) ? d.meals : [] };
    }
  } catch (e) { /* data rusak atau storage diblokir: mulai kosong */ }
  return { profile: defaultProfile(), meals: [] };
}
function saveStore() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(DB)); return true; } catch (e) { return false; }
}
const DB = loadStore();

/* ---------- kebutuhan gizi makan siang ---------- */
function akgRow(p) {
  const age = clamp(Math.round(Number(p.age) || 11), 4, 18);
  return AKG.find((r) => age >= r.min && age <= r.max && (r.sex === 'any' || r.sex === p.sex)) || AKG[2];
}
function needs(p = DB.profile) {
  const row = akgRow(p);
  const w = Number(p.weight);
  const ratio = w > 0 ? clamp(w / row.bb, WEIGHT_ADJ[0], WEIGHT_ADJ[1]) : 1;
  const daily = {}, min = {}, max = {};
  NUTRIENTS.forEach((k) => { daily[k] = row[k] * ratio; min[k] = daily[k] * LUNCH_MIN; max[k] = daily[k] * LUNCH_MAX; });
  return { row, ratio, weighted: w > 0, daily, min, max };
}
function assess(totals, need = needs()) {
  const per = {};
  NUTRIENTS.forEach((k) => {
    const v = totals[k] || 0;
    const share = v / need.daily[k];
    let status = 'meets';
    if ((k === 'kcal' || k === 'fat_g') && share > ABOVE_SHARE) status = 'above';
    else if (v < need.min[k] * ALMOST) status = 'below';
    else if (v < need.min[k]) status = 'almost';
    per[k] = { v, share, status };
  });
  // Lemak yang rendah bukan masalah untuk anak; yang dinilai adalah lemak berlebih.
  const counted = NUTRIENTS.filter((k) => !(k === 'fat_g' && per[k].status !== 'above'));
  const low = counted.filter((k) => per[k].status === 'below');
  const almost = counted.filter((k) => per[k].status === 'almost');
  const high = counted.filter((k) => per[k].status === 'above');
  const overall = low.length || high.length ? 'notmet' : almost.length ? 'almost' : 'met';
  return { per, low, almost, high, overall };
}
const nameOf = (k) => NUT[k].label.toLowerCase();
const BADGE = {
  meets: ['ok', 'Meets'], almost: ['warn', 'Almost'], below: ['danger', 'Low'], above: ['info', 'High'],
};

/* ---------- gizi ---------- */
const nutrOf = (item) => {
  const out = {};
  NUTRIENTS.forEach((k) => { out[k] = ((item.per100 && item.per100[k]) || 0) * item.grams / 100; });
  return out;
};
function totalsOf(items) {
  const t = { berat_g: 0, kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0, fiber_g: 0 };
  items.forEach((it) => { const n = nutrOf(it); t.berat_g += it.grams; NUTRIENTS.forEach((k) => { t[k] += n[k]; }); });
  return t;
}

/* ---------- state aplikasi ---------- */
const S = {
  route: 'home', arg: null,
  foods: [],
  photo: null,        // { file, url, portrait }
  draft: null,        // hasil analisis yang sedang diperiksa
  editing: null, adding: false,
  reporting: false, reported: false, reportOpen: false,
  error: null,
  histQ: '', histFilter: 'all',
  period: 'week',
  msgRole: null,
  savedMealId: null,
  toast: '',
};
const foodById = (id) => S.foods.find((f) => f.id === id);
const foodName = (it) => (foodById(it.id) || {}).nama || it.nama;

async function loadFoods() {
  try {
    const r = await fetch('/foods');
    if (r.ok) S.foods = (await r.json()).foods || [];
  } catch (e) { S.foods = []; }
}
function showToast(msg) {
  S.toast = msg;
  render();
  clearTimeout(showToast.t);
  showToast.t = setTimeout(() => { S.toast = ''; render(); }, 4000);
}
// Clipboard API hanya tersedia di HTTPS; di jaringan lokal (http) pakai cara lama.
async function copyText(text) {
  try {
    if (window.isSecureContext && navigator.clipboard) { await navigator.clipboard.writeText(text); return true; }
  } catch (e) { /* lanjut ke cara lama */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}

/* ---------- navigasi ---------- */
function go(route) { location.hash = `#/${route}`; }
function readHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  S.route = parts[0] || 'home';
  S.arg = parts[1] ? decodeURIComponent(parts[1]) : null;
  if (['recognition', 'portion', 'analysis'].includes(S.route) && !S.draft) S.route = 'home';
  if (S.route === 'loading' && !S.photo) S.route = 'scan';
  if (S.route === 'error' && !S.error) S.route = 'scan';
  if (S.route === 'meal' && !DB.meals.find((m) => m.id === S.arg)) S.route = 'history';
}

/* ---------- potongan tampilan bersama ---------- */
function tabbar(active) {
  const tab = (route, icon, label) => `<a href="#/${route}" ${active === route ? 'aria-current="page"' : ''}>${icon}${label}</a>`;
  return `<nav class="tabbar" aria-label="Main navigation">
    ${tab('home', ICON.home, 'Home')}${tab('history', ICON.history, 'History')}
    ${tab('dashboard', ICON.chart, 'Dashboard')}${tab('profile', ICON.user, 'Profile')}</nav>`;
}
// Maskot dekoratif di kanan atas layar alur scan (pose 1–4)
function mascot(pose) { return `<img class="mascot" src="/static/mascot_pose${pose}_web.png" alt="" aria-hidden="true">`; }
function flowHead(title, step, back, pose) {
  const steps = [1, 2, 3, 4].map((n) => `<span class="${n <= step ? 'on' : ''}"></span>`).join('');
  const names = ['Photo', 'Identify foods', 'Check portions', 'Lunch nutrition'];
  return `<header class="flow-head">
    <div class="between"><div class="row" style="min-width:0"><a class="icon-btn" href="#/${back}" aria-label="Back">${ICON.back}</a>
      <div style="min-width:0"><h1 class="h1" style="font-size:18px" tabindex="-1">${esc(title)}</h1>
      <p class="muted" style="font-size:12.5px">Step ${step} of 4 · ${names[step - 1]}</p></div></div>${mascot(pose)}</div>
    <div class="steps" role="progressbar" aria-label="Scan progress" aria-valuemin="1" aria-valuemax="4" aria-valuenow="${step}">${steps}</div>
  </header>`;
}
function statusBadge(overall) { const s = STATUS[overall]; return `<span class="badge ${s.badge}">${s.label}</span>`; }
function mealCard(m, need) {
  const at = new Date(m.at);
  const a = assess(m.totals, need);
  return `<button type="button" class="meal" data-action="open-meal" data-arg="${esc(m.id)}">
    <div class="row" style="width:100%">
      ${m.thumb ? `<img class="thumb" src="${esc(m.thumb)}" alt="">` : '<span class="thumb"></span>'}
      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">
        <span class="meal-title">${esc(dayLabel(dayKey(at)))}</span>
        <span class="meal-foods">${esc(m.items.map(foodName).join(', '))}</span>
        <span>${statusBadge(a.overall)}</span>
      </div>
      <span class="meal-kcal">${fmt0(m.totals.kcal)}<small>kcal</small></span>
    </div>
    ${a.low.length || a.high.length ? `<p class="tiny" style="color:var(--danger);font-weight:600">${esc([...a.low.map((k) => `Low ${nameOf(k)}`), ...a.high.map((k) => `High ${nameOf(k)}`)].join(' · '))}</p>` : ''}
  </button>`;
}
function credit(compact) {
  return `<footer class="credit${compact ? ' compact' : ''}">
    <img src="/static/logo_liberika_academy.png" alt="Liberika Academy Indonesia logo" width="${compact ? 76 : 176}" height="${compact ? 57 : 132}">
    <p>Developed by <strong>VYTA Team</strong><br>from <strong>Liberika Academy</strong></p>
  </footer>`;
}
const todaysMeal = () => DB.meals.find((m) => dayKey(new Date(m.at)) === dayKey(new Date()));
function subjectName(p = DB.profile) { return p.name.trim() || 'your child'; }
function profileIncomplete(p = DB.profile) { return !(Number(p.weight) > 0) || !(Number(p.height) > 0); }

/* ---------- pesan per peran ---------- */
function roleMessage(role, a, need) {
  const who = subjectName();
  const group = need.row.label;
  const lows = a.low.map(nameOf), almost = a.almost.map(nameOf), highs = a.high.map(nameOf);
  const problems = (sep) => [lows.length ? `low in ${listWords(lows)}` : '', highs.length ? `high in ${listWords(highs)}` : ''].filter(Boolean).join(sep);
  const verb = (arr, one, many) => (arr.length > 1 ? many : one);
  let summary;
  if (role === 'student') {
    summary = a.overall === 'met' ? 'Great! Your MBG lunch today gave you the nutrition you need for lunch.'
      : a.overall === 'almost' ? `Your MBG lunch was almost enough. ${listWords(almost)} ${verb(almost, 'was', 'were')} a little low.`
        : `Your MBG lunch today was ${problems(' and ')}.`;
  } else if (role === 'parent') {
    summary = a.overall === 'met' ? `Today’s MBG lunch met ${who}’s lunch nutrition needs.`
      : a.overall === 'almost' ? `Today’s MBG lunch almost met ${who}’s lunch needs; ${listWords(almost)} ${verb(almost, 'was', 'were')} slightly low.`
        : `Today’s MBG lunch did not fully meet ${who}’s lunch needs: it was ${problems(', and ')}.`;
  } else {
    summary = a.overall === 'met' ? `This MBG menu meets the lunch standard (30–35% of AKG) for ${group}.`
      : a.overall === 'almost' ? `This MBG menu almost meets the lunch standard for ${group}; ${listWords(almost)} ${verb(almost, 'is', 'are')} just under 30% of AKG.`
        : `This MBG menu does not meet the lunch standard for ${group}: ${[lows.length ? `${listWords(lows)} below 30% of AKG` : '', highs.length ? `${listWords(highs)} above the range` : ''].filter(Boolean).join('; ')}.`;
  }
  const tips = [...a.low, ...a.almost].filter((k) => ADVICE_LOW[k]).map((k) => ADVICE_LOW[k][role])
    .concat(a.high.filter((k) => ADVICE_HIGH[k]).map((k) => ADVICE_HIGH[k][role]));
  return { summary, tips };
}
function kitchenReport(meals, need) {
  const p = DB.profile;
  const lines = ['VYTA · MBG lunch nutrition report'];
  if (p.school.trim()) lines.push(`School: ${p.school.trim()}`);
  lines.push(`Reference: AKG ${need.row.label}${need.weighted ? `, adjusted to ${fmt1(Number(p.weight))} kg body weight` : ''}`);
  lines.push('Lunch standard: 30–35% of daily AKG', '');
  meals.forEach((m) => {
    const a = assess(m.totals, need);
    lines.push(`${fmtDateLong(new Date(m.at))}: ${STATUS[a.overall].label}`);
    lines.push(`Menu: ${m.items.map(foodName).join(', ')}`);
    NUTRIENTS.forEach((k) => {
      const r = a.per[k];
      lines.push(`- ${NUT[k].label}: ${fmtN(k, r.v)} ${NUT[k].unit} (${Math.round(r.share * 100)}% of AKG) · ${BADGE[r.status][1]}`);
    });
    const recs = roleMessage('school', a, need).tips;
    if (recs.length) lines.push('Recommendation for the MBG kitchen (SPPG):', ...recs.map((t) => `- ${t}`));
    lines.push('');
  });
  lines.push('Values are photo-based estimates (20–40% error is possible).');
  return lines.join('\n');
}

/* ---------- Beranda ---------- */
function viewHome() {
  const now = new Date();
  const h = now.getHours();
  const greet = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const p = DB.profile;
  const name = p.name.trim();
  const need = needs();
  const today = todaysMeal();
  const start = new Date(now.getFullYear(), 0, 0);
  const tip = TIPS[Math.floor((now - start) / 864e5) % TIPS.length];

  let todayCard;
  if (today) {
    const a = assess(today.totals, need);
    const msg = roleMessage(p.role, a, need);
    todayCard = `<section class="card stack" aria-labelledby="hari-ini" style="gap:12px">
      <div class="between" style="flex-wrap:wrap;gap:8px"><h2 class="h2" id="hari-ini">Today’s MBG lunch</h2>${statusBadge(a.overall)}</div>
      <div class="big-num" style="font-size:28px">${fmt0(today.totals.kcal)} <small>of ${fmt0(need.min.kcal)}–${fmt0(need.max.kcal)} kcal</small></div>
      <p class="small" style="line-height:1.5;color:var(--ink-2)">${esc(msg.summary)}</p>
      <div class="grid-2" style="gap:10px">
        <button type="button" class="btn btn-secondary" data-action="open-meal" data-arg="${esc(today.id)}">View details</button>
        <button type="button" class="btn btn-ghost" style="height:54px" data-action="nav" data-arg="scan">${ICON.camera}Scan again</button>
      </div></section>`;
  } else {
    todayCard = `<button type="button" class="hero" data-action="nav" data-arg="scan">
      <span class="between" style="align-items:flex-start">
        <span><span class="hero-title">Scan today’s MBG lunch</span>
        <span class="hero-sub" style="display:block">Hold your phone horizontally and photograph the whole tray from above.</span></span>
        <span class="hero-icon">${ICON.camera}</span></span>
      <span class="hero-cta">${ICON.camera}Scan now</span></button>`;
  }

  // Minggu ini, Senin–Jumat (MBG dibagikan pada hari sekolah)
  const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const days = [0, 1, 2, 3, 4].map((i) => {
    const d = new Date(monday); d.setDate(monday.getDate() + i);
    const m = DB.meals.find((x) => dayKey(new Date(x.at)) === dayKey(d));
    const st = m ? STATUS[assess(m.totals, need).overall] : null;
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    const isToday = dayKey(d) === dayKey(now);
    const inner = `<span class="day-name">${label}</span><span class="day-dot" style="background:${st ? st.dot : 'transparent'};border-color:${st ? st.dot : 'var(--line-strong)'}"></span><span class="day-num">${d.getDate()}</span>`;
    return m ? `<button type="button" class="day-chip${isToday ? ' today' : ''}" data-action="open-meal" data-arg="${esc(m.id)}" aria-label="${esc(fmtDate(d))}: ${esc(st.label)}">${inner}</button>`
      : `<span class="day-chip${isToday ? ' today' : ''}" aria-label="${esc(fmtDate(d))}: not scanned">${inner}</span>`;
  }).join('');

  return `<main class="view">
    <header class="between">
      <div class="row" style="gap:10px;min-width:0">
      <a class="avatar" href="#/profile" aria-label="Open profile">${esc((name[0] || 'V').toUpperCase())}</a>
      <div style="min-width:0"><p class="small muted" style="font-weight:500">${esc(fmtDateLong(now))}</p>
      <h1 class="h1" tabindex="-1">${esc(greet)}${name ? `, ${esc(name)}` : ''}</h1></div></div>
      <img class="home-logo" src="/static/logo_vyta_web.png" alt="VYTA">
    </header>
    ${todayCard}
    <section class="card stack" aria-labelledby="minggu" style="gap:12px">
      <div class="between"><h2 class="h2" id="minggu">This week</h2><a href="#/dashboard" class="small" style="font-weight:700;text-decoration:none;padding:8px 0">View dashboard</a></div>
      <div class="week-row">${days}</div>
      <div class="legend" style="justify-content:flex-start;gap:14px"><span><i style="background:var(--primary);border-radius:5px"></i>Meets</span><span><i style="background:#c98a12;border-radius:5px"></i>Almost</span><span><i style="background:var(--danger);border-radius:5px"></i>Not met</span></div>
    </section>
    <section class="card stack" aria-labelledby="target" style="gap:10px">
      <div class="between"><h2 class="h2" id="target">Lunch target</h2><a href="#/profile" class="small" style="font-weight:700;text-decoration:none;padding:8px 0">Edit profile</a></div>
      <p class="small muted" style="line-height:1.5">30–35% of daily AKG for ${esc(need.row.label)}${need.weighted ? `, adjusted to ${fmt1(Number(p.weight))} kg` : ''}.</p>
      <div class="grid-2" style="gap:8px">
        <div class="mini-stat"><span>Energy</span><strong>${fmt0(need.min.kcal)}–${fmt0(need.max.kcal)} kcal</strong></div>
        <div class="mini-stat"><span>Protein</span><strong>${fmt1(need.min.protein_g)}–${fmt1(need.max.protein_g)} g</strong></div>
      </div>
      ${profileIncomplete() ? `<div class="note-warn" role="note">${ICON.info}<p>Add weight and height in Profile for a more accurate target.</p></div>` : ''}
    </section>
    <section class="tip" aria-labelledby="tips">${ICON.bulb}<div><h2 id="tips">Nutrition tip</h2><p>${esc(tip)}</p></div></section>
    ${credit(true)}
  </main>${tabbar('home')}`;
}

/* ---------- Scan (foto horizontal) ---------- */
function viewScan() {
  const head = `<header class="scan-head"><a class="icon-btn" href="#/home" aria-label="Back to home">${ICON.back}</a>
    <h1 style="font-size:17px;font-weight:700" tabindex="-1">${S.photo ? 'Photo preview' : 'Scan MBG lunch'}</h1>${mascot(4)}</header>`;
  if (!S.photo) {
    return `<main class="view dark no-tabs" style="padding-bottom:28px">${head}
      <div class="viewfinder landscape guide"><div class="tray-guide" aria-hidden="true"></div>
        <p class="vf-hint">${ICON.rotate}Hold your phone <strong>horizontally</strong> and fit the whole tray inside the frame.</p></div>
      <ul class="tips3" aria-label="Photo tips">
        <li>${ICON.landscape}Landscape (horizontal)</li><li>${ICON.down}Straight from above</li><li>${ICON.sun}Bright light, no shadows</li></ul>
      <div class="source-buttons" role="group" aria-label="Choose photo source">
        <label class="btn btn-primary btn-block"><input class="file-input" type="file" accept="image/*" capture="environment" data-change="photo">${ICON.camera}Take photo</label>
        <label class="btn btn-secondary btn-block"><input class="file-input" type="file" accept="image/*" data-change="photo">${ICON.image}Choose from gallery</label>
        <p class="tiny" style="text-align:center;color:#cfc6e6">The camera opens after you tap <strong>Take photo</strong>.</p>
      </div></main>`;
  }
  const portrait = S.photo.portrait;
  return `<main class="view dark no-tabs" style="padding-bottom:28px">${head}
    <div class="viewfinder landscape"><img src="${esc(S.photo.url)}" alt="Tray photo to analyze"></div>
    <section class="sheet" aria-labelledby="pratinjau">
      <div><h2 id="pratinjau" style="font-size:19px;font-weight:800">Is the photo good?</h2>
      <p class="small muted" style="margin-top:4px;line-height:1.45">A clear, horizontal photo gives a more accurate estimate. Make sure:</p></div>
      ${portrait ? `<div class="note-warn" role="alert">${ICON.rotate}<p><strong>This photo is vertical.</strong> Retake it with your phone held horizontally so the whole tray fits.</p></div>` : ''}
      <ul class="check-list"><li><i>${ICON.check}</i>The photo is horizontal and the whole tray is visible</li><li><i>${ICON.check}</i>The image is sharp and bright enough</li></ul>
      <div class="grid-2" style="gap:12px">
        <button type="button" class="btn ${portrait ? 'btn-primary' : 'btn-secondary'}" data-action="retake">${ICON.refresh}Retake</button>
        <button type="button" class="btn ${portrait ? 'btn-secondary' : 'btn-primary'}" data-action="analyze">${ICON.check}${portrait ? 'Use anyway' : 'Analyze'}</button>
      </div></section></main>`;
}

function viewLoading() {
  return `<main class="view no-tabs">
    <img class="result-img" src="${esc(S.photo.url)}" alt="" style="opacity:.6;max-height:300px;object-fit:cover">
    <section class="card stack" style="gap:18px" aria-live="polite">
      <div><h1 class="h1" style="font-size:20px" tabindex="-1">Analyzing photo…</h1>
      <p class="small muted" style="margin-top:4px">This usually takes a few seconds.</p></div>
      <ol class="loading-steps">
        <li><span class="dot-done">${ICON.check}</span>Photo received</li>
        <li><span class="spinner" aria-hidden="true"></span>Identifying foods</li>
        <li class="pending"><span class="dot-pending"></span>Checking lunch nutrition</li>
      </ol></section></main>`;
}

/* Form lapor menu baru: foto disimpan di server untuk ditambahkan ke dataset. */
function newMenuBlock(intro) {
  if (S.reported) {
    return `<div class="note-info" role="status">${ICON.check}<p><strong>Thank you!</strong> The photo was saved to the training dataset so VYTA can learn this menu.</p></div>`;
  }
  if (!S.reportOpen) {
    return `<button type="button" class="dashed-btn" data-action="report-open">${ICON.upload}${esc(intro)}</button>`;
  }
  return `<form class="card stack" data-submit="new-menu" style="gap:10px">
    <div class="field"><label for="nm-names">New menu name(s)</label>
      <input class="input" id="nm-names" name="names" maxlength="200" required placeholder="e.g. Fish balado, Soy milk" autocomplete="off"></div>
    <p class="tiny muted" style="line-height:1.5">Separate several dishes with commas. The photo is saved on the VYTA server so the team can label it and train the AI.</p>
    <div class="grid-2" style="gap:10px">
      <button type="button" class="btn btn-secondary" data-action="report-close">Cancel</button>
      <button type="submit" class="btn btn-primary" ${S.reporting ? 'disabled' : ''}>${S.reporting ? 'Saving…' : 'Save photo'}</button>
    </div></form>`;
}

function viewError() {
  const e = S.error || {};
  return `<main class="view no-tabs" style="padding-top:48px">
    <div class="empty" style="padding:0 8px"><span class="empty-icon danger">${ICON.alert}</span>
      <h1 class="h1" tabindex="-1">${esc(e.title || 'Something went wrong')}</h1><p>${esc(e.message || '')}</p></div>
    ${e.tips ? `<ul class="card stack" style="list-style:none;margin:0">
      <li class="small">1. Hold the phone horizontally (landscape).</li>
      <li class="small">2. Shoot straight down from above the tray.</li>
      <li class="small">3. Find good light and avoid shadows.</li></ul>` : ''}
    ${e.newMenu && S.photo ? newMenuBlock('Is this a new MBG menu? Save the photo for training') : ''}
    <div class="bottom-bar" style="flex-direction:column">
      <button type="button" class="btn btn-primary" data-action="retake">${ICON.camera}Retake photo</button>
      ${e.network ? '<button type="button" class="btn btn-secondary" data-action="analyze">Try again</button>' : ''}
    </div></main>`;
}

/* ---------- Pengenalan AI ---------- */
function viewRecognition() {
  const d = S.draft;
  const list = d.items.map((it) => {
    const hasConf = typeof it.conf === 'number';
    const confPct = hasConf ? Math.round(it.conf * 100) : 0;
    const low = hasConf && confPct < 80;
    const editing = S.editing === it.uid;
    const opts = S.foods.map((f) => `<button type="button" class="chip" aria-pressed="${f.id === it.id}" data-action="relabel" data-arg="${esc(it.uid)}|${esc(f.id)}">${esc(f.nama)}</button>`).join('');
    return `<div class="card stack" style="gap:12px;border-radius:18px">
      <div class="row">
        <span class="food-dot" style="background:${esc(it.color)}" aria-hidden="true"></span>
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px">
          <div class="row" style="gap:8px;flex-wrap:wrap"><span style="font-size:15px;font-weight:700">${esc(foodName(it))}</span>
            ${low ? '<span class="badge warn">Please check</span>' : ''}${hasConf ? '' : '<span class="badge ok">Added manually</span>'}</div>
          ${hasConf ? `<div class="conf"><div class="bar thin"><span style="width:${confPct}%;background:${low ? '#c98a12' : 'var(--primary)'}"></span></div><span>${confPct}% confident</span></div>` : ''}
        </div>
        <button type="button" class="small-btn" data-action="toggle-edit" data-arg="${esc(it.uid)}" aria-expanded="${editing}">${ICON.edit}Edit</button>
      </div>
      ${editing ? `<div class="options"><span class="small muted" style="font-weight:600">Choose the correct food</span>
        <div class="chips">${opts || '<span class="small muted">Food list unavailable.</span>'}</div>
        <button type="button" class="btn-danger-text" style="align-self:flex-start" data-action="remove-item" data-arg="${esc(it.uid)}">Remove, not a food</button></div>` : ''}
    </div>`;
  }).join('');
  const addOpts = S.foods.map((f) => `<button type="button" class="chip" data-action="add-item" data-arg="${esc(f.id)}">${esc(f.nama)}</button>`).join('');

  return `<main class="view no-tabs">${flowHead('Recognition results', 2, 'scan', 3)}
    <img class="result-img" src="${esc(d.image)}" alt="Tray photo with a color marker on each recognized food">
    <div class="note-info" role="note">${ICON.info}<p>AI results are <strong>estimates</strong>. Tap <strong>Edit</strong> if a food was recognized incorrectly.</p></div>
    ${d.unmatched.length ? `<div class="note-warn" role="note">${ICON.alert}<p>Detected but no nutrition data yet: ${esc(d.unmatched.join(', '))}.${d.savedForDataset ? ' The photo was saved to the training dataset.' : ''}</p></div>` : ''}
    <section class="stack" aria-labelledby="terdeteksi">
      <h2 class="h2" id="terdeteksi">${d.items.length} ${d.items.length === 1 ? 'food' : 'foods'} detected</h2>
      ${list}
      ${S.adding ? `<div class="card stack"><span class="small muted" style="font-weight:600">Choose the missing food</span><div class="chips">${addOpts || '<span class="small muted">Food list unavailable.</span>'}</div>
        <button type="button" class="btn-danger-text" style="color:var(--muted);align-self:flex-start" data-action="toggle-add">Cancel</button></div>`
        : `<button type="button" class="dashed-btn" data-action="toggle-add">${ICON.plus}Add a missing food from the list</button>`}
      ${newMenuBlock('Dish not in the list? Report a new menu')}
    </section>
    <div class="bottom-bar"><button type="button" class="btn btn-primary" data-action="nav" data-arg="portion" ${d.items.length ? '' : 'disabled'}>Next: check portions${ICON.next}</button></div>
  </main>`;
}

/* ---------- Atur porsi ---------- */
function viewPortion() {
  const d = S.draft;
  const t = totalsOf(d.items);
  const rows = d.items.map((it) => {
    const n = nutrOf(it);
    const changed = it.aiGrams != null && it.grams !== it.aiGrams;
    const note = it.aiGrams == null ? 'Standard portion' : changed ? `Changed from ${it.aiGrams} g` : 'AI estimate';
    return `<div class="card stack" style="gap:12px;border-radius:18px">
      <div class="row"><span class="food-dot" style="background:${esc(it.color)}" aria-hidden="true"></span>
        <div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:700">${esc(foodName(it))}</div>
        <div class="small muted">${fmt0(n.kcal)} kcal · ${fmt1(n.protein_g)} g protein</div></div></div>
      <div class="between">
        <span class="small" style="font-weight:600;color:${changed ? '#8a5300' : 'var(--muted)'}">${esc(note)}</span>
        <div class="stepper" role="group" aria-label="Weight of ${esc(foodName(it))}">
          <button type="button" data-action="step" data-arg="${esc(it.uid)}|-5" aria-label="Decrease by 5 grams">${ICON.minus}</button>
          <output aria-live="polite">${it.grams} g</output>
          <button type="button" data-action="step" data-arg="${esc(it.uid)}|5" aria-label="Increase by 5 grams">${ICON.plus}</button>
        </div></div></div>`;
  }).join('');
  return `<main class="view no-tabs">${flowHead('Adjust portions', 3, 'recognition', 1)}
    <section class="total-card" aria-label="Running nutrition total" aria-live="polite">
      <div class="between" style="align-items:flex-end"><div><span style="font-size:13px;color:#e2d9f7;font-weight:600">Running total</span>
        <div class="big-num" style="font-size:32px">${fmt0(t.kcal)} <small>kcal</small></div></div><span class="pill">${fmt0(t.berat_g)} g</span></div>
      <div class="grid-3"><div><span>Protein</span><strong>${fmt1(t.protein_g)} g</strong></div>
        <div><span>Carbs</span><strong>${fmt1(t.carb_g)} g</strong></div><div><span>Fiber</span><strong>${fmt1(t.fiber_g)} g</strong></div></div>
    </section>
    <p class="small muted" style="line-height:1.5">The AI estimates each weight from the area the food covers in the photo. Adjust it if it looks off; nutrition updates instantly.</p>
    ${rows}
    <button type="button" class="btn btn-ghost" style="align-self:center" data-action="reset-portions">${ICON.refresh}Reset to AI estimate</button>
    <div class="bottom-bar"><button type="button" class="btn btn-primary" data-action="nav" data-arg="analysis">Check lunch nutrition${ICON.next}</button></div>
  </main>`;
}

/* ---------- Analisis kecukupan makan siang ---------- */
function analysisBody(items, at) {
  const p = DB.profile;
  const need = needs();
  const t = totalsOf(items);
  const a = assess(t, need);
  const role = S.msgRole || p.role;
  const msg = roleMessage(role, a, need);
  const st = STATUS[a.overall];

  const cards = NUTRIENTS.map((k) => {
    const r = a.per[k];
    const [cls, label] = BADGE[r.status];
    const fill = clamp((r.v / need.max[k]) * 100, 0, 100);
    const minPos = (need.min[k] / need.max[k]) * 100;
    return `<div class="card nutrient" style="border-radius:18px${k === 'kcal' ? ';grid-column:1 / -1' : ''}">
      <div class="between"><span class="name">${NUT[k].label}</span><span class="badge ${cls}">${label}</span></div>
      <span class="val">${fmtN(k, r.v)} <small>/ ${fmtN(k, need.min[k])}–${fmtN(k, need.max[k])} ${NUT[k].unit}</small></span>
      <div class="range-bar" style="background:${NUT[k].track}"><span style="width:${fill}%;background:${NUT[k].color}"></span><i style="left:${minPos}%"></i></div>
      <span class="tiny muted">${Math.round(r.share * 100)}% of daily AKG</span>
    </div>`;
  }).join('');

  const contrib = [...items].map((it) => ({ it, k: nutrOf(it).kcal })).sort((x, y) => y.k - x.k).map(({ it, k }) => `
    <div class="meter"><div class="between" style="font-size:13.5px"><span>${esc(foodName(it))} <span class="muted" style="font-weight:500">· ${it.grams} g</span></span><span style="font-weight:700;color:var(--ink)">${fmt0(k)} kcal</span></div>
    <div class="bar thin"><span style="width:${pct(k, t.kcal)}%"></span></div></div>`).join('');

  const roleTabs = ROLES.map((r) => `<button type="button" aria-pressed="${role === r.id}" data-action="msg-role" data-arg="${r.id}">${r.label}</button>`).join('');

  return `<section class="status-banner ${a.overall}" aria-live="polite">
      <span class="status-icon">${a.overall === 'met' ? ICON.check : ICON.alert}</span>
      <div><h2>${st.label}</h2><p>${esc(at ? fmtDateLong(new Date(at)) : '')} · compared with 30–35% of daily AKG for ${esc(need.row.label)}${need.weighted ? ` (${fmt1(Number(p.weight))} kg)` : ''}.</p></div>
    </section>
    <section class="card stack" style="gap:12px" aria-labelledby="pesan">
      <h2 class="h2" id="pesan">What this means</h2>
      <div class="segmented" role="group" aria-label="Show message for">${roleTabs}</div>
      <p style="font-size:14.5px;line-height:1.55;color:var(--ink)">${esc(msg.summary)}</p>
      ${msg.tips.length ? `<div class="stack" style="gap:6px"><span class="tiny muted" style="font-weight:700;text-transform:uppercase;letter-spacing:.04em">${role === 'school' ? 'Recommendation for the MBG kitchen (SPPG)' : 'What you can do'}</span>
        <ul class="advice">${msg.tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
      ${role === 'school' ? `<button type="button" class="btn btn-secondary" data-action="copy-report">${ICON.copy}Copy report for the MBG kitchen</button>` : ''}
    </section>
    <section class="stack" aria-labelledby="zat"><div class="between"><h2 class="h2" id="zat">Lunch nutrients</h2><span class="tiny muted">target = 30–35% of AKG</span></div>
      <div class="grid-2">${cards}</div></section>
    <section class="card stack" style="gap:12px" aria-labelledby="kontribusi"><h2 class="h2" id="kontribusi">Contribution by food</h2>${contrib}</section>
    <p class="tiny muted" style="line-height:1.5">Target: 30–35% of daily AKG (PMK 28/2019) for one MBG lunch${need.weighted ? ', adjusted to actual body weight' : ''}. Values are photo-based estimates; a 20–40% difference is possible. Nutrition data: TKPI.</p>`;
}

function viewAnalysis() {
  const d = S.draft;
  const saved = S.savedMealId ? `<div class="overlay"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="tersimpan">
      <span class="ok-icon">${ICON.check}</span><h2 id="tersimpan" style="font-size:20px;font-weight:800">Saved to history</h2>
      <p class="small muted">MBG lunch for ${esc(fmtDate(new Date(d.at)))} · ${fmt0(totalsOf(d.items).kcal)} kcal.</p>
      <div class="grid-2" style="width:100%;gap:12px;margin-top:8px">
        <button type="button" class="btn btn-secondary" data-action="finish" data-arg="home">Go home</button>
        <button type="button" class="btn btn-primary" data-action="finish" data-arg="history">View history</button></div></div></div>` : '';
  return `<main class="view no-tabs">${flowHead('Lunch nutrition', 4, 'portion', 2)}
    ${analysisBody(d.items, d.at)}
    <div class="bottom-bar"><button type="button" class="btn btn-primary" data-action="save" ${S.savedMealId ? 'disabled' : ''}>${ICON.save}Save today’s MBG lunch</button></div>
  </main>${saved}`;
}

function viewMeal() {
  const m = DB.meals.find((x) => x.id === S.arg);
  return `<main class="view no-tabs">
    <header class="row"><a class="icon-btn" href="#/history" aria-label="Back to history">${ICON.back}</a>
      <div><h1 class="h1" style="font-size:18px" tabindex="-1">MBG lunch</h1><p class="muted" style="font-size:12.5px">${esc(dayLabel(dayKey(new Date(m.at))))}</p></div></header>
    ${m.thumb ? `<img class="result-img" src="${esc(m.thumb)}" alt="Photo of the MBG lunch" style="max-height:220px;object-fit:cover">` : ''}
    ${analysisBody(m.items, m.at)}
    <button type="button" class="btn btn-secondary" style="color:var(--danger)" data-action="delete-meal" data-arg="${esc(m.id)}">Delete from history</button>
  </main>`;
}

/* ---------- Riwayat ---------- */
function viewHistory() {
  const need = needs();
  const q = S.histQ.trim().toLowerCase();
  const all = [...DB.meals].sort((a, b) => b.at.localeCompare(a.at));
  const shown = all.filter((m) => {
    const ov = assess(m.totals, need).overall;
    const okFilter = S.histFilter === 'all' || (S.histFilter === 'met' ? ov === 'met' : ov !== 'met');
    return okFilter && (!q || m.items.map(foodName).join(' ').toLowerCase().includes(q));
  });
  const groups = [];
  shown.forEach((m) => {
    const k = new Date(m.at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    let g = groups.find((x) => x.k === k);
    if (!g) { g = { k, items: [] }; groups.push(g); }
    g.items.push(m);
  });
  const chips = [['all', 'All'], ['met', 'Meets needs'], ['improve', 'Needs improvement']].map(([id, l]) => `<button type="button" class="chip" aria-pressed="${S.histFilter === id}" data-action="hist-filter" data-arg="${id}">${l}</button>`).join('');

  let body;
  if (!all.length) {
    body = `<div class="empty"><span class="empty-icon">${ICON.tray}</span><h2>No MBG lunches yet</h2>
      <p>Scan today’s MBG lunch. Its nutrition check will be saved here.</p>
      <button type="button" class="btn btn-primary" data-action="nav" data-arg="scan">${ICON.camera}Scan MBG lunch</button></div>`;
  } else if (!shown.length) {
    body = `<div class="empty"><span class="empty-icon">${ICON.search}</span><h2>No matching lunches</h2>
      <p>Try another word, or show all history.</p>
      <button type="button" class="btn btn-secondary" data-action="hist-clear">Clear search &amp; filter</button></div>`;
  } else {
    body = groups.map((g) => `<section class="stack"><h2 class="group-label">${esc(g.k)}</h2>${g.items.map((m) => mealCard(m, need)).join('')}</section>`).join('');
  }
  return `<main class="view">
    <header class="stack" style="gap:14px"><div><h1 class="h1" tabindex="-1">MBG lunch history</h1><p class="small muted">${shown.length} ${shown.length === 1 ? 'lunch' : 'lunches'}</p></div>
      ${all.length ? `<label class="search">${ICON.search}<span class="sr-only">Search menu</span>
        <input id="hist-q" type="search" value="${esc(S.histQ)}" placeholder="Search menu, e.g. tempeh" data-input="hist-q" autocomplete="off"></label>
      <div class="chips scroll" role="group" aria-label="Filter by status">${chips}</div>` : ''}
    </header>${body}</main>${tabbar('history')}`;
}

/* ---------- Dashboard ---------- */
function periodMeals(period) {
  const now = new Date();
  let from, label;
  if (period === 'week') {
    from = new Date(now); from.setDate(now.getDate() - ((now.getDay() + 6) % 7)); from.setHours(0, 0, 0, 0);
    const fri = new Date(from); fri.setDate(from.getDate() + 4);
    label = `${from.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${fri.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  } else {
    from = new Date(now.getFullYear(), now.getMonth(), 1);
    label = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }
  const meals = DB.meals.filter((m) => new Date(m.at) >= from).sort((a, b) => a.at.localeCompare(b.at));
  return { meals, label };
}

function viewDashboard() {
  const need = needs();
  const role = DB.profile.role;
  const { meals, label } = periodMeals(S.period);
  const tabs = [['week', 'This week'], ['month', 'This month']].map(([id, l]) => `<button type="button" aria-pressed="${S.period === id}" data-action="period" data-arg="${id}">${l}</button>`).join('');
  const head = `<header class="stack" style="gap:14px"><div><h1 class="h1" tabindex="-1">MBG lunch dashboard</h1><p class="small muted">${esc(label)}</p></div>
    <div class="segmented" role="group" aria-label="Choose period">${tabs}</div></header>`;
  if (!meals.length) {
    return `<main class="view">${head}<div class="empty"><span class="empty-icon">${ICON.chart}</span><h2>No MBG lunches in this period</h2>
      <p>Save your MBG lunch scans to see how well the menus meet lunch needs.</p>
      <button type="button" class="btn btn-primary" data-action="nav" data-arg="scan">${ICON.camera}Scan MBG lunch</button></div></main>${tabbar('dashboard')}`;
  }
  const results = meals.map((m) => ({ m, a: assess(m.totals, need) }));
  const count = { met: 0, almost: 0, notmet: 0 };
  results.forEach(({ a }) => { count[a.overall]++; });
  const n = results.length;
  const ofN = (c) => `${c} of ${n} ${n === 1 ? 'lunch' : 'lunches'}`;

  // grafik energi per makan siang dengan pita target 30–35% AKG
  const top = Math.max(need.max.kcal * 1.35, ...meals.map((m) => m.totals.kcal), 1);
  const H = 128;
  const y = (v) => 22 + Math.round((v / top) * H);
  const bars = results.map(({ m, a }) => {
    const d = new Date(m.at);
    return `<button type="button" class="chart-col" data-action="open-meal" data-arg="${esc(m.id)}" aria-label="${esc(fmtDate(d))}: ${fmt0(m.totals.kcal)} kcal, ${esc(STATUS[a.overall].label)}">
      <b>${fmt0(m.totals.kcal)}</b><i style="height:${Math.max(4, Math.round((m.totals.kcal / top) * H))}px;background:${STATUS[a.overall].dot}"></i>
      <span>${S.period === 'week' ? d.toLocaleDateString('en-US', { weekday: 'short' }) : d.getDate()}</span></button>`;
  }).join('');

  const adequacy = NUTRIENTS.map((k) => {
    const ok = results.filter(({ a }) => a.per[k].status === 'meets' || (k === 'fat_g' && a.per[k].status !== 'above')).length;
    return `<div class="meter"><div class="between"><span>${NUT[k].label}</span><span>${ofN(ok)} OK</span></div>
      <div class="bar" style="background:${NUT[k].track}"><span style="width:${pct(ok, n)}%;background:${NUT[k].color}"></span></div></div>`;
  }).join('');

  // kekurangan yang paling sering
  const freq = {};
  results.forEach(({ a }) => [...a.low, ...a.almost, ...a.high].forEach((k) => { freq[k] = (freq[k] || 0) + 1; }));
  const ranked = Object.entries(freq).sort((x, y2) => y2[1] - x[1]);
  const insights = ranked.slice(0, 3).map(([k, c]) => {
    const isHigh = results.some(({ a }) => a.high.includes(k));
    const advice = (isHigh ? ADVICE_HIGH[k] : ADVICE_LOW[k]) || {};
    return `<div class="insight warn"><i></i><div><strong>${NUT[k].label} ${isHigh ? 'too high' : 'too low'} in ${ofN(c)}</strong><p>${esc(advice[role] || '')}</p></div></div>`;
  }).join('') || '<div class="insight ok"><i></i><div><strong>All lunches met the standard</strong><p>The MBG menus in this period met the lunch nutrition target.</p></div></div>';

  return `<main class="view">${head}
    <section class="card stack" style="gap:12px" aria-labelledby="ringkasan">
      <h2 id="ringkasan" class="small muted" style="font-weight:600">Lunches meeting needs</h2>
      <div class="big-num">${count.met} <small>of ${n} MBG ${n === 1 ? 'lunch' : 'lunches'}</small></div>
      <div class="split" role="img" aria-label="${count.met} meet, ${count.almost} almost, ${count.notmet} do not meet">
        ${count.met ? `<span style="width:${pct(count.met, n)}%;background:var(--primary)"></span>` : ''}${count.almost ? `<span style="width:${pct(count.almost, n)}%;background:#c98a12"></span>` : ''}${count.notmet ? `<span style="width:${pct(count.notmet, n)}%;background:var(--danger)"></span>` : ''}</div>
      <div class="legend" style="justify-content:flex-start;gap:14px"><span><i style="background:var(--primary)"></i>Meets ${count.met}</span><span><i style="background:#c98a12"></i>Almost ${count.almost}</span><span><i style="background:var(--danger)"></i>Not met ${count.notmet}</span></div>
    </section>
    <section class="card stack" style="gap:12px" aria-labelledby="energi"><h2 class="h2" id="energi">Energy per MBG lunch</h2>
      <div class="chart"><div class="target-band" style="bottom:${y(need.min.kcal)}px;height:${Math.max(2, y(need.max.kcal) - y(need.min.kcal))}px" aria-hidden="true"><span>Target ${fmt0(need.min.kcal)}–${fmt0(need.max.kcal)}</span></div>
        <div class="chart-bars">${bars}</div></div>
      <p class="tiny muted">Bar color shows the overall status of each lunch. Tap a bar to open it.</p></section>
    <section class="card stack" style="gap:12px" aria-labelledby="kecukupan"><h2 class="h2" id="kecukupan">Nutrient adequacy</h2>${adequacy}</section>
    <section class="stack" aria-labelledby="wawasan"><h2 class="h2" id="wawasan">Insights &amp; recommendations</h2>${insights}
      ${role === 'school' ? `<button type="button" class="btn btn-secondary" data-action="copy-period">${ICON.copy}Copy report for the MBG kitchen</button>` : ''}</section>
  </main>${tabbar('dashboard')}`;
}

/* ---------- Profil ---------- */
function viewProfile() {
  const p = DB.profile;
  const need = needs();
  const role = ROLES.find((r) => r.id === p.role) || ROLES[0];
  const w = Number(p.weight), h = Number(p.height);
  const bmi = w > 0 && h > 0 ? w / ((h / 100) ** 2) : null;
  const nameLabel = p.role === 'parent' ? 'Child’s name' : p.role === 'school' ? 'Student or class name' : 'Your name';
  const num = (id, label, unit, val, min, max, step) => `<div class="field"><label for="${id}">${label} (${unit})</label>
    <input class="input" id="${id}" type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" value="${val ?? ''}" data-change="${id}"></div>`;
  const targets = NUTRIENTS.map((k) => `<tr><th scope="row">${NUT[k].label}</th><td>${fmtN(k, need.min[k])}–${fmtN(k, need.max[k])} ${NUT[k].unit}</td><td class="muted">${fmtN(k, need.daily[k])}</td></tr>`).join('');
  const rawRatio = w > 0 ? w / need.row.bb : 1;

  return `<main class="view"><h1 class="h1" tabindex="-1">Profile</h1>
    <section class="card stack" aria-labelledby="peran"><h2 class="h2" id="peran" style="font-size:15px">I use VYTA as a</h2>
      <div class="segmented" role="group" aria-label="Choose role">${ROLES.map((r) => `<button type="button" aria-pressed="${p.role === r.id}" data-action="role" data-arg="${r.id}">${r.label}</button>`).join('')}</div>
      <p class="small" style="color:var(--ink-2);line-height:1.5">${esc(role.text)}</p></section>

    <section class="card stack" style="gap:12px" aria-labelledby="anak">
      <h2 class="h2" id="anak" style="font-size:15px">Student details</h2>
      <div class="field"><label for="p-name">${nameLabel}</label>
        <input class="input" id="p-name" type="text" maxlength="40" value="${esc(p.name)}" placeholder="e.g. Rafi" data-change="p-name" autocomplete="off"></div>
      <div class="field"><span id="sex-label" style="font-size:13px;font-weight:600;color:var(--ink-2)">Sex</span>
        <div class="segmented" role="group" aria-labelledby="sex-label">
          <button type="button" aria-pressed="${p.sex === 'm'}" data-action="sex" data-arg="m">Boy</button>
          <button type="button" aria-pressed="${p.sex === 'f'}" data-action="sex" data-arg="f">Girl</button></div></div>
      <div class="grid-2">
        ${num('p-age', 'Age', 'years', p.age, 4, 18, 1)}
        ${num('p-weight', 'Weight', 'kg', p.weight, 10, 150, 0.1)}
        ${num('p-height', 'Height', 'cm', p.height, 80, 200, 0.5)}
        <div class="field"><span style="font-size:13px;font-weight:600;color:var(--ink-2)">BMI</span>
          <div class="input" style="display:flex;align-items:center;background:#f3f0f9">${bmi ? fmt1(bmi) : '–'}</div></div>
      </div>
      <div class="field"><label for="p-school">School (optional, used in reports)</label>
        <input class="input" id="p-school" type="text" maxlength="80" value="${esc(p.school)}" placeholder="e.g. SDN Harapan 1" data-change="p-school" autocomplete="off"></div>
      <p class="tiny muted" style="line-height:1.5">For children, BMI should be read with BMI-for-age charts. Ask a health worker if you are unsure.</p>
    </section>

    <section class="card stack" style="gap:10px" aria-labelledby="target">
      <h2 class="h2" id="target" style="font-size:15px">MBG lunch target</h2>
      <p class="tiny muted" style="line-height:1.5">30–35% of daily AKG for <strong>${esc(need.row.label)}</strong> (PMK 28/2019)${need.weighted ? `, adjusted by actual weight: ${fmt1(w)} kg ÷ ${need.row.bb} kg reference = ×${need.ratio.toFixed(2)}${Math.abs(need.ratio - rawRatio) > 1e-9 ? ' (limited to 0.75–1.25)' : ''}` : '. Add weight for a personal adjustment'}.</p>
      <table class="targets"><thead><tr><th scope="col">Nutrient</th><th scope="col">Per lunch</th><th scope="col">Per day</th></tr></thead><tbody>${targets}</tbody></table>
    </section>

    <section class="card stack" aria-labelledby="data"><h2 class="h2" id="data" style="font-size:15px">Data</h2>
      <p class="small muted" style="line-height:1.5">History and profile are stored only in this device’s browser (${DB.meals.length} ${DB.meals.length === 1 ? 'lunch' : 'lunches'}). They are lost if browser data is cleared. Photos you report as a new menu are saved on the VYTA server for training.</p>
      <button type="button" class="btn btn-secondary" style="color:var(--danger)" data-action="clear-all" ${DB.meals.length ? '' : 'disabled'}>Delete all history</button></section>

    <section class="card stack" aria-labelledby="tentang" style="align-items:center;text-align:center">
      <h2 class="h2" id="tentang" style="font-size:15px;align-self:flex-start">About the app</h2>
      <p class="small muted" style="align-self:flex-start;text-align:left;line-height:1.5"><strong style="color:var(--ink)">VYTA</strong> · Visualize Your Taste &amp; Analyze. AI-powered nutrition checks for Indonesia’s free nutritious meal programme (Makan Bergizi Gratis, MBG).</p>
      ${credit(false)}
    </section>
  </main>${tabbar('profile')}`;
}

/* ---------- render ---------- */
const VIEWS = { home: viewHome, scan: viewScan, loading: viewLoading, error: viewError, recognition: viewRecognition,
  portion: viewPortion, analysis: viewAnalysis, meal: viewMeal, history: viewHistory, dashboard: viewDashboard, profile: viewProfile };

let lastRoute = null;
function render() {
  const view = VIEWS[S.route] || viewHome;
  const root = document.getElementById('app');
  root.innerHTML = view() + (S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : '');
  if (lastRoute !== S.route) {
    window.scrollTo(0, 0);
    const h = root.querySelector('h1');
    if (h && lastRoute !== null) h.focus({ preventScroll: true });
    lastRoute = S.route;
  }
}

/* ---------- aksi ---------- */
function findItem(u) { return S.draft.items.find((i) => i.uid === u); }

async function makeThumb(file) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(320 / Math.max(bmp.width, bmp.height), 1);
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch (e) { return null; }
}

function resetReport() { S.reporting = false; S.reported = false; S.reportOpen = false; }

async function analyze() {
  if (!S.photo) return;
  S.error = null; resetReport();
  go('loading');
  try {
    const fd = new FormData();
    fd.append('file', S.photo.file);
    const [res, thumb] = await Promise.all([fetch('/analyze', { method: 'POST', body: fd }), makeThumb(S.photo.file)]);
    if (!res.ok) {
      let detail = 'The server rejected the request.';
      try { detail = (await res.json()).detail || detail; } catch (e) { /* bukan JSON */ }
      S.error = { title: 'Photo could not be processed', message: detail };
      go('error'); return;
    }
    const data = await res.json();
    if (!S.foods.length) await loadFoods();
    if (!data.items.length) {
      const extra = data.tidak_ada_di_database.length ? ` Detected but no nutrition data yet: ${data.tidak_ada_di_database.join(', ')}.` : '';
      S.error = { title: 'No known food detected', message: `The AI couldn’t find any food it knows in this photo.${extra} If this is a new MBG menu, save the photo so VYTA can learn it.`, tips: true, newMenu: true };
      go('error'); return;
    }
    S.draft = {
      at: new Date().toISOString(), image: `data:image/jpeg;base64,${data.image_base64}`, thumb,
      unmatched: data.tidak_ada_di_database || [], savedForDataset: !!data.saved_for_dataset,
      items: data.items.map((it) => {
        const f = foodById(it.id);
        const per100 = f ? f.per_100g : Object.fromEntries(NUTRIENTS.map((k) => [k, it.berat_g ? (it[k] * 100) / it.berat_g : 0]));
        return { uid: uid(), id: it.id, nama: it.nama, grams: it.berat_g, aiGrams: it.berat_g, conf: it.confidence, color: it.color || '#7c5cc4', per100 };
      }),
    };
    S.editing = null; S.adding = false; S.savedMealId = null; S.msgRole = null;
    location.replace('#/recognition');
  } catch (e) {
    S.error = { title: 'Cannot connect to the server', message: 'Make sure your phone and the VYTA server are on the same Wi-Fi and the server is running.', network: true };
    go('error');
  }
}

async function submitNewMenu(form) {
  if (!S.photo || S.reporting) return;
  const names = form.names.value.trim();
  if (!names) { form.names.focus(); return; }
  S.reporting = true; render();
  try {
    const fd = new FormData();
    fd.append('file', S.photo.file);
    fd.append('names', names);
    if (S.draft) fd.append('note', `Detected: ${S.draft.items.map((i) => i.id).join(', ')}`);
    const res = await fetch('/dataset/new-menu', { method: 'POST', body: fd });
    if (!res.ok) {
      let detail = 'Could not save the photo.';
      try { detail = (await res.json()).detail || detail; } catch (e) { /* bukan JSON */ }
      S.reporting = false; showToast(detail); return;
    }
    S.reporting = false; S.reported = true; render();
  } catch (e) {
    S.reporting = false; showToast('Cannot connect to the server. Try again.');
  }
}

const actions = {
  nav: (route) => go(route),
  retake: () => { if (S.photo) URL.revokeObjectURL(S.photo.url); S.photo = null; S.error = null; resetReport(); go('scan'); render(); },
  analyze: () => analyze(),
  'toggle-edit': (u) => { S.editing = S.editing === u ? null : u; S.adding = false; render(); },
  relabel: (arg) => {
    const [u, id] = arg.split('|');
    const it = findItem(u); const f = foodById(id);
    if (it && f) Object.assign(it, { id: f.id, nama: f.nama, per100: f.per_100g });
    S.editing = null; render();
  },
  'remove-item': (u) => { S.draft.items = S.draft.items.filter((i) => i.uid !== u); S.editing = null; render(); },
  'toggle-add': () => { S.adding = !S.adding; S.editing = null; render(); },
  'add-item': (id) => {
    const f = foodById(id);
    if (f) S.draft.items.push({ uid: uid(), id: f.id, nama: f.nama, grams: f.default_portion_g, aiGrams: null, conf: null, color: MANUAL_COLOR, per100: f.per_100g });
    S.adding = false; render();
  },
  'report-open': () => { S.reportOpen = true; render(); const el = document.getElementById('nm-names'); if (el) el.focus(); },
  'report-close': () => { S.reportOpen = false; render(); },
  step: (arg) => {
    const [u, delta] = arg.split('|');
    const it = findItem(u);
    if (it) it.grams = clamp(it.grams + Number(delta), 0, 1000);
    render();
  },
  'reset-portions': () => { S.draft.items.forEach((i) => { if (i.aiGrams != null) i.grams = i.aiGrams; }); render(); },
  'msg-role': (r) => { S.msgRole = r; render(); },
  'copy-report': async () => {
    const meal = S.route === 'meal' ? DB.meals.find((m) => m.id === S.arg) : { at: S.draft.at, items: S.draft.items, totals: totalsOf(S.draft.items) };
    const ok = await copyText(kitchenReport([meal], needs()));
    showToast(ok ? 'Report copied. Paste it into a message to the MBG kitchen.' : 'Could not copy the report on this browser.');
  },
  'copy-period': async () => {
    const ok = await copyText(kitchenReport(periodMeals(S.period).meals, needs()));
    showToast(ok ? 'Report copied. Paste it into a message to the MBG kitchen.' : 'Could not copy the report on this browser.');
  },
  save: () => {
    const d = S.draft;
    const key = dayKey(new Date(d.at));
    const existing = DB.meals.find((m) => dayKey(new Date(m.at)) === key);
    if (existing && !confirm('Today’s MBG lunch is already saved. Replace it with this scan?')) return;
    const meal = { id: uid(), at: d.at, thumb: d.thumb,
      items: d.items.map(({ id, nama, grams, conf, color, per100 }) => ({ id, nama, grams, conf, color, per100 })), totals: totalsOf(d.items) };
    const before = DB.meals;
    DB.meals = DB.meals.filter((m) => m !== existing).concat(meal);
    if (!saveStore()) {
      meal.thumb = null; // coba lagi tanpa foto kecil
      if (!saveStore()) { DB.meals = before; showToast('Could not save: browser storage is full or blocked.'); return; }
    }
    S.savedMealId = meal.id; render();
  },
  finish: (route) => {
    if (S.photo) URL.revokeObjectURL(S.photo.url);
    S.photo = null; S.draft = null; S.savedMealId = null; resetReport();
    go(route);
  },
  'open-meal': (id) => { S.msgRole = null; go(`meal/${encodeURIComponent(id)}`); },
  'delete-meal': (id) => {
    if (!confirm('Delete this MBG lunch from history?')) return;
    DB.meals = DB.meals.filter((m) => m.id !== id); saveStore(); go('history');
  },
  'hist-filter': (id) => { S.histFilter = id; render(); },
  'hist-clear': () => { S.histQ = ''; S.histFilter = 'all'; render(); },
  period: (p) => { S.period = p; render(); },
  role: (r) => { DB.profile.role = r; saveStore(); render(); },
  sex: (s) => { DB.profile.sex = s; saveStore(); render(); },
  'clear-all': () => {
    if (!confirm('Delete all MBG lunch history on this device? This cannot be undone.')) return;
    DB.meals = []; saveStore(); render();
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el.dataset.arg, el); }
});

document.addEventListener('submit', (e) => {
  if (e.target.dataset.submit === 'new-menu') { e.preventDefault(); submitNewMenu(e.target); }
});

const PROFILE_NUM = { 'p-age': ['age', 4, 18], 'p-weight': ['weight', 10, 150], 'p-height': ['height', 80, 200] };
document.addEventListener('change', async (e) => {
  const el = e.target;
  const kind = el.dataset && el.dataset.change;
  if (kind === 'photo') {
    const file = el.files && el.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('The selected file is not an image.'); return; }
    if (S.photo) URL.revokeObjectURL(S.photo.url);
    S.photo = { file, url: URL.createObjectURL(file), portrait: false };
    resetReport();
    try { const b = await createImageBitmap(file); S.photo.portrait = b.height > b.width; } catch (err) { /* biarkan */ }
    render();
  } else if (kind === 'p-name') {
    DB.profile.name = el.value.trim().slice(0, 40); saveStore(); render();
  } else if (kind === 'p-school') {
    DB.profile.school = el.value.trim().slice(0, 80); saveStore();
  } else if (PROFILE_NUM[kind]) {
    const [key, lo, hi] = PROFILE_NUM[kind];
    if (el.value === '' && key !== 'age') { DB.profile[key] = null; saveStore(); render(); return; }
    const v = Number(el.value);
    if (Number.isFinite(v) && v >= lo && v <= hi) {
      DB.profile[key] = key === 'age' ? Math.round(v) : Math.round(v * 10) / 10; saveStore(); render();
    } else {
      el.value = DB.profile[key] ?? '';
      showToast(`Please enter a value between ${lo} and ${hi}.`);
    }
  }
});

document.addEventListener('input', (e) => {
  if (e.target.dataset && e.target.dataset.input === 'hist-q') {
    S.histQ = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const box = document.getElementById('hist-q');
    if (box) { box.focus(); box.setSelectionRange(pos, pos); }
  }
});

window.addEventListener('hashchange', () => { readHash(); render(); });

readHash();
render();
loadFoods().then(render); // gambar ulang dengan nama makanan terbaru dari server
