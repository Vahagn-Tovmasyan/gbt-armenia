'use strict';
const $ = id => document.getElementById(id);
const YEREVAN = { lat: 40.1792, lon: 44.4991 };
const APPS = {
  'EVUP': { ios: 'https://apps.apple.com/app/evup/id6752422454', android: 'https://play.google.com/store/apps/details?id=app.mimo.it.evup' },
  'EnerGo': { ios: 'https://apps.apple.com/us/app/energo-armenia/id6761921622', android: 'https://play.google.com/store/apps/details?id=am.studioone.energo' },
  'Team Energy': { ios: 'https://apps.apple.com/am/app/team-energy/id6450178270', android: 'https://play.google.com/store/apps/details?id=am.teamenergy' },
  'Amperion': { ios: 'https://apps.apple.com/us/app/amperion/id6737230061', android: 'https://play.google.com/store/apps/details?id=com.armcharge.app' },
  'Electro Am': { ios: 'https://next.ev-armenia.net/en/app/', android: 'https://play.google.com/store/apps/details?id=am.evarmenia.app' },
  'EcoCars': { ios: 'https://apps.apple.com/bg/app/ecocars/id1601091552', android: 'https://play.google.com/store/apps/details?id=ua.com.charge.ecocars' },
  'iCharge': { ios: 'https://apps.apple.com/am/app/icharge-energy/id6746112042', android: 'https://play.google.com/store/apps/details?id=am.icharge.app' },
  'EVAN': { ios: 'https://apps.apple.com/am/app/id6444500388', android: 'https://play.google.com/store/apps/details?id=com.evan.evan' },
};
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};

let listed = [], mine = store.get('mine', []), built = '';
let me = null, filter = store.get('filter', 'all'), company = store.get('company', ''), open = null, watch = null, follow = false;
const pins = new Map();
let meMarker = null;

// tiny element builder: text always goes in as text, never as markup
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n ? n[k] = v : n.setAttribute(k, v);
  n.append(...kids.filter(k => k != null && k !== false));
  return n;
}
const num = n => Number(n).toLocaleString('en', { maximumFractionDigits: 1 });
const all = () => listed.concat(mine);
// speed is set when we know a site is fast (dc) or slow (ac) but not its kW
const has = (s, t) => s[t] > 0 || s.speed === t;
const kind = s => has(s, 'dc') ? 'dc' : has(s, 'ac') ? 'ac' : 'maybe';
const shownKind = s => filter !== 'all' && has(s, filter) ? filter : kind(s);
const shownKw = s => filter === 'ac' ? s.ac : s.dc || s.ac;
function km(a, b) {
  const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const dist = d => d < 1 ? Math.round(d * 100) * 10 + ' m' : d.toFixed(d < 10 ? 1 : 0) + ' km';
const label = s => s.gbt === 'likely' ? (s.speed === 'ac' ? 'Slow AC, GB/T not confirmed' : 'GB/T not confirmed') : s.gbt === 'adapter' ? 'GB/T by adapter, AC' : s.dc && s.ac ? 'GB/T, DC and AC' : has(s, 'dc') ? 'GB/T, fast DC' : 'GB/T, AC';
const shown = () => all().filter(s => (!company || s.op === company) && (filter === 'all' || has(s, filter) || kind(s) === 'maybe') && ($('likely').checked || s.gbt !== 'likely'));

const map = new maplibregl.Map({
  container: 'map', center: [YEREVAN.lon, YEREVAN.lat], zoom: 10.5, attributionControl: false,
  style: 'https://tiles.openfreemap.org/styles/' + (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'positron'),
  dragRotate: false, pitchWithRotate: false, maxBounds: [[42, 38], [48, 42.2]],
});
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-left');
map.on('dragstart', () => { follow = false; });

function kwBox(s) {
  const v = shownKw(s), k = shownKind(s);
  return el('span', { className: 'kw ' + k }, v ? el('span', {}, num(v), el('small', {}, 'kW'))
    : k === 'maybe' ? el('span', {}, '?', el('small', {}, 'kW')) : el('span', {}, k.toUpperCase(), el('small', {}, k === 'dc' ? 'fast' : 'slow')));
}

function draw() {
  const from = me || YEREVAN;
  const rows = shown().map(s => ({ s, d: km(from, s) })).sort((a, b) => a.d - b.d);
  // lead with the closest charger that lists its own GB/T plug, then everything else by distance
  const sure = me ? rows.findIndex(r => r.s.gbt === 'yes' && (filter === 'all' || has(r.s, filter))) : -1;
  if (sure > 0) rows.unshift(...rows.splice(sure, 1));
  $('list').replaceChildren(...rows.map(({ s, d }, i) => el('li', {}, el('button', { type: 'button', className: 'item' + (i === 0 && sure >= 0 ? ' near' : ''), onclick: () => select(s) },
    kwBox(s),
    el('span', {}, i === 0 && sure >= 0 && el('span', { className: 'sub' }, 'Nearest confirmed GB/T'), el('b', {}, s.op), el('span', {}, s.name === s.op ? '' : s.name), el('span', { className: 'sub' }, label(s))),
    el('span', { className: 'km' }, me ? dist(d) : '')))));
  if (!rows.length) $('list').append(el('li', { className: 'fine' }, 'No chargers match this filter.'));

  const keep = new Set(rows.map(r => r.s.id));
  for (const [id, m] of pins) if (!keep.has(id)) { m.remove(); pins.delete(id); }
  for (const { s } of rows) {
    if (!pins.has(s.id)) {
      const b = el('button', { type: 'button', onclick: e => { e.stopPropagation(); select(s); } });
      pins.set(s.id, new maplibregl.Marker({ element: b }).setLngLat([s.lon, s.lat]).addTo(map));
    }
    const b = pins.get(s.id).getElement(), v = shownKw(s), k = shownKind(s);
    b.textContent = v ? num(v) : k === 'maybe' ? '?' : k.toUpperCase();
    b.setAttribute('aria-label', `${s.op}, ${s.name}, ${v ? num(v) + ' kW' : { dc: 'fast DC', ac: 'slow AC', maybe: 'power unknown' }[k]}`);
    b.classList.remove('dc', 'ac', 'maybe'); b.classList.add('pin', k); b.classList.toggle('unsure', s.gbt === 'likely');
    b.classList.toggle('on', open === s.id);
  }
  for (const b of document.querySelectorAll('[data-f]')) b.setAttribute('aria-pressed', b.dataset.f === filter);
}

function view(name) {
  for (const id of ['home', 'detail', 'form']) $(id).hidden = id !== name;
  $('cross').hidden = name !== 'form';
  $('sheet').scrollTop = 0;
}
const wide = matchMedia('(min-width:800px)');
let panel = 'mid';
function setPanel(p) {
  panel = p;
  document.body.classList.toggle('low', p === 'low'); document.body.classList.toggle('tall', p === 'tall');
  document.body.style.removeProperty('--h');
  $('peek').textContent = !$('detail').hidden ? 'Show station' : !$('form').hidden ? 'Show form' : 'Show chargers';
  $('grip').setAttribute('aria-expanded', p !== 'low');
  if (p === 'low') $('sheet').scrollTop = 0;
}
// how much of the map the panel will cover, so a charger is centred in the part you can see
const covered = () => wide.matches || panel === 'low' ? 0 : Math.round(innerHeight * .46);
const lift = () => [0, -covered() / 2];

function select(s) {
  open = s.id; follow = false;
  const app = APPS[s.op], link = app && (IOS ? app.ios : app.android);
  const ll = s.lat + ',' + s.lon;
  const old = !s.mine && Date.now() - new Date(s.checked) > 180 * 864e5;
  $('detail').replaceChildren(...[
    el('p', { className: 'op' }, s.op),
    el('h2', {}, s.name === s.op ? 'Charging station' : s.name),
    el('p', { className: 'addr' }, [me && dist(km(me, s)) + ' away in a straight line', s.addr].filter(Boolean).join(' · ')),
    el('ul', {},
      s.speed === 'dc' && el('li', { className: 'dc' }, el('b', {}, 'Fast'), 'DC, GB/T'),
      s.speed === 'ac' && el('li', { className: 'ac' }, el('b', {}, 'Slow'), 'AC'),
      s.dc > 0 && el('li', { className: 'dc' }, el('b', {}, num(s.dc) + ' kW'), s.nDc > 1 && s.mix ? `Fast DC, ${s.mix}` : `Fast DC${s.nDc ? `, ${s.nDc} × GB/T` : ''}`),
      s.ac > 0 && el('li', { className: 'ac' }, el('b', {}, num(s.ac) + ' kW'), s.gbt === 'adapter' ? 'AC, GB/T by adapter' : `AC${s.nAc ? `, ${s.nAc} × GB/T` : ''}`)),
    s.gbt === 'likely' && el('p', { className: 'warn' }, s.ac || s.dc
      ? 'This GB/T plug is on OpenStreetMap but not in the company’s own list. Check their app before you go.'
      : (s.speed === 'ac' ? `${s.op}’s slow chargers have Type 1, Type 2, GB/T or Tesla plugs, and this site’s plug is not confirmed. `
        : s.op === 'Team Energy' ? 'Team Energy says its fast-charging sites have GB/T at 80 to 240 kW and its AC sites are 7 or 22 kW, but it does not publish which this one is. '
        : `${s.op} has a charger here, but its plugs and power are not published. `) + 'Check their app before you go.'),
    s.gbt === 'adapter' && el('p', { className: 'warn' }, 'No GB/T cable here: the company says an adapter is available. The power shown is for its Type 2 plug.'),
    s.approx && el('p', { className: 'warn' }, `This pin is approximate and can be up to about 1 km off. Get the exact spot from the ${s.op} app before you go.`),
    old && el('p', { className: 'warn' }, `This entry was last checked in ${s.checked.slice(0, 4)}, so it may have changed.`),
    s.ids && el('div', { className: 'ids' }, el('p', {}, `Copy an ID, then paste it into the search box in the ${s.op} app.`),
      ...s.ids.slice().sort((a, b) => parseInt(b[1]) - parseInt(a[1])).map(([id, kw]) => el('button', { type: 'button', onclick: e => copyId(id, e.currentTarget) },
        el('b', {}, 'ID ' + id), el('span', {}, kw.replace(/x(\d)/g, ' kW × $1').replace('+', ' + ') + (/x/.test(kw) ? '' : ' kW')), el('i', {}, 'Copy')))),
    link ? el('a', { className: 'btn main', href: link, target: '_blank', rel: 'noopener' }, `Check it in the ${s.op} app`)
         : el('p', { className: 'fine' }, `Open the ${s.op} app to check whether it is free.`),
    el('div', { className: 'row' },
      el('a', { className: 'btn', href: `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving`, target: '_blank', rel: 'noopener' }, 'Google Maps'),
      el('a', { className: 'btn', href: `https://yandex.com/maps/?rtext=~${ll}&rtt=auto`, target: '_blank', rel: 'noopener' }, 'Yandex Maps')),
    el('button', { className: 'btn', type: 'button', onclick: back }, 'Back to the list'),
    s.mine ? el('button', { className: 'btn', type: 'button', onclick: () => remove(s) }, 'Remove this charger')
           : el('p', { className: 'fine' }, 'Source: ', s.src === 'app' ? `${s.op} app` : el('a', { href: s.src, target: '_blank', rel: 'noopener' }, new URL(s.src).hostname.replace('www.', '')), `, ${s.checked}`)].filter(Boolean));
  view('detail'); setPanel('mid'); draw();
  map.easeTo({ offset: lift(), center: [s.lon, s.lat], zoom: Math.max(map.getZoom(), 13) });
}
async function copyId(id, b) {
  let ok = false;
  try { await navigator.clipboard.writeText(id); ok = true; } catch { /* older phones: use the hidden-field way below */ }
  if (!ok) {
    const t = el('textarea', { value: id, readOnly: true }); t.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove();
  }
  for (const o of b.parentNode.querySelectorAll('i')) o.textContent = 'Copy';
  b.querySelector('i').textContent = ok ? 'Copied' : 'Copy failed';
}
function back() { open = null; view('home'); draw(); }
function remove(s) {
  mine = mine.filter(x => x.id !== s.id); store.set('mine', mine); companies(); back();
  $('note').replaceChildren(`Removed ${s.name}. `, el('button', { type: 'button', className: 'btn', onclick: () => { mine.push(s); store.set('mine', mine); $('note').textContent = ''; companies(); draw(); } }, 'Undo'));
}

// show the user together with the closest few chargers
function frame() {
  const near = shown().map(s => ({ s, d: km(me, s) })).sort((a, b) => a.d - b.d).slice(0, 3);
  const box = new maplibregl.LngLatBounds([me.lon, me.lat], [me.lon, me.lat]);
  near.forEach(({ s }) => box.extend([s.lon, s.lat]));
  map.fitBounds(box, { padding: { top: 90, left: 60, right: 60, bottom: 60 + covered() }, maxZoom: 14.5 });
}
function locate() {
  if (!navigator.geolocation) { $('note').textContent = 'This phone does not share its location with the app. Showing Yerevan.'; return; }
  follow = true;
  if (me) frame(); else $('note').textContent = 'Finding your location…';
  if (watch != null) navigator.geolocation.clearWatch(watch);
  watch = navigator.geolocation.watchPosition(p => {
    const now = { lat: p.coords.latitude, lon: p.coords.longitude }, first = !me;
    const moved = first || km(me, now) > 0.05;
    $('note').textContent = '';
    if (!moved) return;
    me = now;
    if (!meMarker) meMarker = new maplibregl.Marker({ element: el('div', { className: 'me' }) }).setLngLat([me.lon, me.lat]).addTo(map);
    meMarker.setLngLat([me.lon, me.lat]);
    draw();
    if (follow && !open && $('form').hidden) frame();
  }, e => {
    if (me) return;
    $('note').textContent = e.code === 1
      ? 'Location is off for this app. Allow it in your phone’s settings, then tap the target button. Showing Yerevan.'
      : 'Could not get your location. Tap the target button to try again. Showing Yerevan.';
  }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
}

for (const b of document.querySelectorAll('[data-f]')) b.addEventListener('click', () => { filter = b.dataset.f; store.set('filter', filter); draw(); if (me) frame(); });
$('company').addEventListener('change', e => { company = e.target.value; store.set('company', company); draw(); if (me) frame(); });
const size = () => document.body.classList.toggle('far', map.getZoom() < 12.5);
map.on('zoom', size); size();
function companies() {
  const n = {}; for (const s of all()) n[s.op] = (n[s.op] || 0) + 1;
  if (!n[company]) company = '';
  $('company').replaceChildren(el('option', { value: '' }, 'All companies'), ...Object.keys(n).sort((a, b) => a.localeCompare(b)).map(o => el('option', { value: o }, `${o} (${n[o]})`)));
  $('company').value = company;
}
$('likely').checked = store.get('likely', true);
$('likely').addEventListener('change', e => { store.set('likely', e.target.checked); draw(); });
$('locate').addEventListener('click', () => { if (open) back(); locate(); });
$('grip').addEventListener('click', () => setPanel(panel === 'mid' ? 'tall' : 'mid'));
// Drag the panel: by its handle in either direction, or pull anywhere on it down once its content is at the top.
{
  const sheet = $('sheet');
  let t = null;
  const stops = () => { const H = document.documentElement.clientHeight; return { low: 62, mid: H * .46 + 18, tall: H * .86 }; };
  sheet.addEventListener('touchstart', e => {
    t = wide.matches || e.touches.length > 1 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY, h: sheet.offsetHeight, grip: !!e.target.closest('#grip'), mode: '', trail: [] };
  }, { passive: true });
  sheet.addEventListener('touchmove', e => {
    if (!t) return;
    const dx = e.touches[0].clientX - t.x, dy = e.touches[0].clientY - t.y;
    if (!t.mode) {
      if (Math.abs(dx) + Math.abs(dy) < 4) return;
      t.mode = t.grip || panel === 'low' || (dy > 0 && dy > Math.abs(dx) && sheet.scrollTop <= 0) ? 'drag' : 'scroll';
      if (t.mode === 'drag') document.body.classList.add('drag');
    }
    if (t.mode !== 'drag') return;
    e.preventDefault();
    const s = stops();
    document.body.style.setProperty('--h', Math.min(s.tall, Math.max(s.low, t.h - dy)) + 'px');
    t.trail.push([e.timeStamp, e.touches[0].clientY]); if (t.trail.length > 6) t.trail.shift();
  }, { passive: false });
  const end = e => {
    if (t && t.mode === 'drag') {
      const s = stops(), h = sheet.offsetHeight, a = t.trail[0], b = t.trail[t.trail.length - 1];
      const still = !b || e.timeStamp - b[0] > 120, v = still || b[0] === a[0] ? 0 : (b[1] - a[1]) / (b[0] - a[0]);   // px per ms, down is positive
      const names = ['low', 'mid', 'tall'];
      let to = names.reduce((p, n) => Math.abs(s[n] - h) < Math.abs(s[p] - h) ? n : p);
      if (v > .35) to = [...names].reverse().find(n => s[n] < h) || 'low';
      if (v < -.35) to = names.find(n => s[n] > h) || 'tall';
      document.body.classList.remove('drag'); setPanel(to);
    }
    t = null;
  };
  sheet.addEventListener('touchend', end); sheet.addEventListener('touchcancel', end);
}
$('add').addEventListener('click', () => { follow = false; $('form').reset(); view('form'); setPanel('mid'); });
$('cancel').addEventListener('click', () => view('home'));
$('form').addEventListener('submit', e => {
  e.preventDefault();
  const m = $('map').getBoundingClientRect(), k = $('cross').getBoundingClientRect();
  const c = map.unproject([k.left + k.width / 2 - m.left, k.top + k.height / 2 - m.top]), type = $('f-type').value, kw = Number($('f-kw').value);
  const s = { id: 'mine-' + Date.now(), mine: true, op: $('f-op').value.trim(), name: $('f-name').value.trim(), addr: 'Added by you', lat: c.lat, lon: c.lng, dc: 0, ac: 0, nDc: 0, nAc: 0, gbt: 'yes' };
  if (!s.op || !s.name) return;
  s[type] = kw; mine.push(s); company = ''; companies();
  $('note').textContent = store.set('mine', mine) ? '' : 'This phone did not let the app save. The charger will be gone when you close it.';
  if (filter !== 'all' && filter !== type) filter = 'all';
  select(s);
});
$('ops').append(...Object.keys(APPS).map(o => el('option', { value: o })));

fetch('stations.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
  listed = d.stations; built = d.built; companies();
  const sure = listed.filter(s => s.gbt !== 'likely').length;
  $('about').textContent = `${sure} locations with GB/T or a GB/T adapter, plus ${listed.length - sure} where GB/T is not confirmed. List updated ${built}. It does not show whether a charger is free right now. Station data: EVAN, EVUP, EnerGo, Electro Am, Team Energy, iCharge, Open Charge Map and © OpenStreetMap contributors.`;
  draw(); if (me) frame();
}).catch(() => { $('note').textContent = 'The charger list did not load. Check your connection and open the app again.'; });
map.easeTo({ center: [YEREVAN.lon, YEREVAN.lat], offset: lift(), duration: 0 });
locate();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
