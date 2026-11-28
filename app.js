const API = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const REFRESH_MS = 30 * 60 * 1000;
const ALERT_GAP_MS = 3 * 60 * 60 * 1000;
const STORE_KEY = 'aq-alert-v1';

const AREAS = [
  { name: 'City Center', lat: 12.9767, lon: 77.5713 },
  { name: 'Whitefield', lat: 12.9698, lon: 77.7500 },
  { name: 'Electronic City', lat: 12.8452, lon: 77.6602 },
  { name: 'Koramangala', lat: 12.9352, lon: 77.6245 },
  { name: 'Hebbal', lat: 13.0358, lon: 77.5970 },
  { name: 'Yelahanka', lat: 13.1007, lon: 77.5963 },
  { name: 'Jayanagar', lat: 12.9250, lon: 77.5938 },
  { name: 'Peenya', lat: 13.0285, lon: 77.5197 },
  { name: 'Kengeri', lat: 12.9174, lon: 77.4833 },
  { name: 'Marathahalli', lat: 12.9591, lon: 77.6974 }
];

const BANDS = [
  { max: 50, name: 'Good', color: '#2e9e4f', fg: '#ffffff', advice: 'Air is clean. Outdoor exercise is fine.' },
  { max: 100, name: 'Moderate', color: '#e6b800', fg: '#14202b', advice: 'Fine for most people. If you are unusually sensitive, go easy on long, hard workouts outdoors.' },
  { max: 150, name: 'Unhealthy for sensitive groups', color: '#f08a24', fg: '#14202b', advice: 'Children, older adults and people with asthma or heart or lung conditions should cut back on outdoor exertion.' },
  { max: 200, name: 'Unhealthy', color: '#d93a3a', fg: '#ffffff', advice: 'Everyone should reduce long outdoor exertion. Move workouts indoors, and wear a fitted N95 mask if you must be out.' },
  { max: 300, name: 'Very unhealthy', color: '#8f3f97', fg: '#ffffff', advice: 'Avoid outdoor exercise and keep windows closed.' },
  { max: Infinity, name: 'Hazardous', color: '#7e0023', fg: '#ffffff', advice: 'Stay indoors. Use an air purifier if you have one.' }
];

const $ = (id) => document.getElementById(id);
const band = (v) => BANDS.find((b) => v <= b.max);
const num = (v) => (v == null ? '--' : Math.round(v));

const items = AREAS.map((a) => ({ ...a, d: null, marker: null }));
let shown = items[0];
let dropped = null;

let cfg = { on: false, area: 0, thr: 100, last: 0 };
try { cfg = { ...cfg, ...JSON.parse(localStorage.getItem(STORE_KEY)) }; } catch (err) { /* storage unavailable */ }
const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (err) { /* ignore */ } };

const map = L.map('map').setView([12.9716, 77.5946], 11);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

async function fetchPoints(points) {
  const q = new URLSearchParams({
    latitude: points.map((p) => p.lat).join(','),
    longitude: points.map((p) => p.lon).join(','),
    current: 'us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone',
    hourly: 'us_aqi',
    forecast_days: '2',
    timezone: 'Asia/Kolkata'
  });
  const res = await fetch(API + '?' + q.toString());
  if (!res.ok) throw new Error('Open-Meteo returned HTTP ' + res.status);
  const json = await res.json();
  return Array.isArray(json) ? json : [json];
}

function pin(item) {
  const v = item.d && item.d.current ? item.d.current.us_aqi : null;
  const b = v == null ? { color: '#888', fg: '#fff' } : band(v);
  const icon = L.divIcon({
    className: 'pin',
    html: '<span style="background:' + b.color + ';color:' + b.fg + '">' + num(v) + '</span>',
    iconSize: [36, 36]
  });
  if (item.marker) {
    item.marker.setIcon(icon);
  } else {
    item.marker = L.marker([item.lat, item.lon], { icon, title: item.name })
      .addTo(map)
      .on('click', () => show(item));
  }
}

function bestHour(d) {
  const t = d.hourly.time, v = d.hourly.us_aqi;
  const from = d.current.time.slice(0, 13);
  let best = null, n = 0;
  for (let i = 0; i < t.length && i < v.length; i++) {
    if (t[i] < from || v[i] == null) continue;
    if (++n > 24) break;
    if (!best || v[i] < best.v) best = { t: t[i], v: v[i] };
  }
  return best;
}

function show(item) {
  shown = item;
  $('place').textContent = item.name;
  const cur = item.d && item.d.current;
  if (!cur || cur.us_aqi == null) {
    $('aqi').textContent = '--';
    $('cat').textContent = 'No data';
    $('advice').textContent = 'Could not load a reading for this spot.';
    $('best').textContent = '';
    return;
  }
  const b = band(cur.us_aqi);
  $('aqi').textContent = Math.round(cur.us_aqi);
  $('aqi').style.background = b.color;
  $('aqi').style.color = b.fg;
  $('cat').textContent = b.name;
  $('advice').textContent = b.advice;
  $('needle').style.left = Math.min(cur.us_aqi, 500) / 5 + '%';
  $('pm25').textContent = num(cur.pm2_5);
  $('pm10').textContent = num(cur.pm10);
  $('no2').textContent = num(cur.nitrogen_dioxide);
  $('o3').textContent = num(cur.ozone);
  const best = item.d.hourly ? bestHour(item.d) : null;
  if (best) {
    const day = best.t.slice(0, 10) === cur.time.slice(0, 10) ? '' : ' tomorrow';
    $('best').textContent = 'Cleanest hour in the next 24 hours: ' + best.t.slice(11, 16) + day + ' (AQI ' + Math.round(best.v) + ').';
  } else {
    $('best').textContent = '';
  }
}

function checkAlert() {
  const bar = $('alertBar');
  bar.hidden = true;
  if (!cfg.on) return;
  const it = items[cfg.area];
  const v = it && it.d && it.d.current ? it.d.current.us_aqi : null;
  if (v == null || v < cfg.thr) return;
  const msg = it.name + ' AQI is ' + Math.round(v) + ' (' + band(v).name + '), at or above your limit of ' + cfg.thr + '.';
  bar.textContent = 'Alert: ' + msg;
  bar.hidden = false;
  if ('Notification' in window && Notification.permission === 'granted' && Date.now() - cfg.last > ALERT_GAP_MS) {
    new Notification('Air quality alert', { body: msg });
    cfg.last = Date.now();
    save();
  }
}

async function refresh() {
  $('updated').textContent = 'Updating...';
  try {
    const res = await fetchPoints(items);
    items.forEach((it, i) => { it.d = res[i]; pin(it); });
    show(shown);
    $('updated').textContent = 'Updated ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    checkAlert();
  } catch (err) {
    console.error(err);
    $('updated').textContent = 'Could not load data. Will retry.';
  }
}

map.on('click', async (e) => {
  const item = { name: 'Dropped pin (' + e.latlng.lat.toFixed(3) + ', ' + e.latlng.lng.toFixed(3) + ')', lat: e.latlng.lat, lon: e.latlng.lng, d: null, marker: null };
  try {
    item.d = (await fetchPoints([item]))[0];
    if (dropped && dropped.marker) map.removeLayer(dropped.marker);
    dropped = item;
    pin(item);
    show(item);
  } catch (err) {
    console.error(err);
    $('updated').textContent = 'Could not check that spot.';
  }
});

function syncAlertUI() {
  $('watch').value = String(cfg.area);
  $('thr').value = cfg.thr;
  $('enable').textContent = cfg.on ? 'Turn off alerts' : 'Turn on alerts';
}

items.forEach((it, i) => {
  const o = document.createElement('option');
  o.value = String(i);
  o.textContent = it.name;
  $('watch').appendChild(o);
});
syncAlertUI();

$('enable').addEventListener('click', async () => {
  cfg.on = !cfg.on;
  cfg.area = Number($('watch').value);
  cfg.thr = Number($('thr').value) || 100;
  if (cfg.on && 'Notification' in window && Notification.permission === 'default') {
    await Notification.requestPermission();
  }
  save();
  syncAlertUI();
  checkAlert();
});
$('watch').addEventListener('change', () => { cfg.area = Number($('watch').value); save(); checkAlert(); });
$('thr').addEventListener('change', () => { cfg.thr = Number($('thr').value) || 100; save(); checkAlert(); });

refresh();
setInterval(refresh, REFRESH_MS);
