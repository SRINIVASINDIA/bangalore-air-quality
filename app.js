/* global L, AqiCore */
'use strict';

const API = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const GEOCODE_API = 'https://nominatim.openstreetmap.org/search';
const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const REFRESH_MS = 30 * 60 * 1000;
const ALERT_GAP_MS = 3 * 60 * 60 * 1000;
const STORE_KEY = 'aq-alert-v2';

const AREAS = [
  { name: 'City Center (Majestic)', lat: 12.9767, lon: 77.5713 },
  { name: 'Whitefield', lat: 12.9698, lon: 77.7500 },
  { name: 'Electronic City', lat: 12.8452, lon: 77.6602 },
  { name: 'Koramangala', lat: 12.9352, lon: 77.6245 },
  { name: 'Hebbal', lat: 13.0358, lon: 77.5970 },
  { name: 'Yelahanka', lat: 13.1007, lon: 77.5963 },
  { name: 'Jayanagar', lat: 12.9250, lon: 77.5938 },
  { name: 'Peenya Industrial Area', lat: 13.0285, lon: 77.5197 },
  { name: 'Kengeri', lat: 12.9174, lon: 77.4833 },
  { name: 'Marathahalli', lat: 12.9591, lon: 77.6974 }
];

const $ = (id) => document.getElementById(id);
const formatNum = (v) => (v == null ? '--' : Math.round(v));

const hubs = AREAS.map((area) => ({ ...area, data: null, marker: null }));
let activeHub = hubs[0];
let customPin = null;

let config = { on: false, area: 0, thr: 100, last: 0, scale: 'IN' };
try { config = { ...config, ...JSON.parse(localStorage.getItem(STORE_KEY)) }; } catch (_) {}

function saveConfig() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(config)); } catch (_) {}
}

function getEffectiveAqi(data) {
  if (!data || !data.current) return { aqi: null, prominent: null };
  if (config.scale === 'US') return { aqi: data.current.us_aqi ?? null, prominent: null };
  return AqiCore.computeIndianAqi(data.current);
}

const map = L.map('map').setView([12.9716, 77.5946], 11);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

async function fetchPoints(points) {
  const params = new URLSearchParams({
    latitude: points.map((p) => p.lat).join(','),
    longitude: points.map((p) => p.lon).join(','),
    current: 'us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone',
    hourly: 'us_aqi',
    forecast_days: '2',
    timezone: 'Asia/Kolkata'
  });
  const res = await fetch(`${API}?${params.toString()}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const json = await res.json();
  return Array.isArray(json) ? json : [json];
}

function renderMarker(hub) {
  const { aqi } = getEffectiveAqi(hub.data);
  const bandInfo = aqi == null ? { color: '#888888', fg: '#ffffff' } : AqiCore.getAqiBand(aqi, config.scale);
  const badge = document.createElement('span');
  badge.style.background = bandInfo.color;
  badge.style.color = bandInfo.fg;
  badge.textContent = formatNum(aqi);
  const icon = L.divIcon({ className: 'pin', html: badge.outerHTML, iconSize: [36, 36] });

  if (hub.marker) {
    hub.marker.setIcon(icon);
  } else {
    hub.marker = L.marker([hub.lat, hub.lon], { icon, title: hub.name }).addTo(map).on('click', () => renderHubPanel(hub));
  }
}

function renderCitySummary() {
  const readings = hubs.map((h) => ({ name: h.name, aqi: getEffectiveAqi(h.data).aqi }));
  const summary = AqiCore.summarizeCityRankings(readings);
  if (!summary.cleanest || !summary.worst) { $('citySummary').textContent = ''; return; }
  $('citySummary').textContent = `Bengaluru Avg: ${summary.average} | Cleanest: ${summary.cleanest.name} (${Math.round(summary.cleanest.aqi)}) | Highest: ${summary.worst.name} (${Math.round(summary.worst.aqi)})`;
}

function renderHubPanel(hub) {
  activeHub = hub;
  $('place').textContent = hub.name;
  $('scaleLabel').textContent = config.scale === 'IN' ? 'CPCB NAQI right now' : 'US EPA AQI right now';
  const cur = hub.data && hub.data.current;
  const { aqi, prominent } = getEffectiveAqi(hub.data);

  if (!cur || aqi == null) {
    $('aqi').textContent = '--';
    $('cat').textContent = 'No data';
    $('advice').textContent = 'Could not load a reading for this location.';
    $('best').textContent = '';
    return;
  }

  const bandInfo = AqiCore.getAqiBand(aqi, config.scale);
  $('aqi').textContent = Math.round(aqi);
  $('aqi').style.background = bandInfo.color;
  $('aqi').style.color = bandInfo.fg;
  $('cat').textContent = prominent ? `${bandInfo.name} · Primary: ${prominent}` : bandInfo.name;
  $('advice').textContent = bandInfo.advice;
  $('needle').style.left = `${Math.min(aqi, 500) / 5}%`;

  $('pm25').textContent = formatNum(cur.pm2_5);
  $('pm10').textContent = formatNum(cur.pm10);
  $('no2').textContent = formatNum(cur.nitrogen_dioxide);
  $('o3').textContent = formatNum(cur.ozone);

  const best = AqiCore.findCleanestHour(hub.data);
  if (best) {
    const isTomorrow = best.time.slice(0, 10) !== cur.time.slice(0, 10);
    $('best').textContent = `Cleanest window in next 24h: ${best.time.slice(11, 16)}${isTomorrow ? ' tomorrow' : ''} (US AQI ${Math.round(best.value)}).`;
  } else {
    $('best').textContent = '';
  }
}

function generateLocalGroundedSynthesis(question, ctx) {
  const qLower = question.toLowerCase();
  const isSensitive = /asthma|child|kid|elder|senior|heart|lung|pregnant|breath/.test(qLower);
  const isOutdoor = /run|jog|cycl|walk|outdoor|exercise|sport|play|commut|bike/.test(qLower);
  const aqiVal = ctx.aqi != null ? Math.round(ctx.aqi) : null;

  if (aqiVal == null) {
    return `Live sensor telemetry for ${ctx.location} is currently unavailable. Please select an active hub on the map before asking for a tailored recommendation.`;
  }

  const riskNote = aqiVal > 200
    ? `At ${ctx.scale} ${aqiVal} (${ctx.category}) driven by ${ctx.prominent || 'particulates'} (${ctx.pollutants.pm2_5 ?? '--'} µg/m³ PM2.5), outdoor exposure poses high respiratory strain.`
    : aqiVal > 100
      ? `In ${ctx.location}, current ${ctx.scale} is ${aqiVal} (${ctx.category}) with ${ctx.prominent || 'PM2.5'} at ${ctx.pollutants.pm2_5 ?? '--'} µg/m³.`
      : `${ctx.location} currently has favorable air quality at ${ctx.scale} ${aqiVal} (${ctx.category}).`;

  const actionNote = isSensitive && aqiVal > 100
    ? 'Because you mentioned respiratory sensitivity, keep exertion light, carry rescue medication, and wear a fitted N95 mask outdoors.'
    : isOutdoor && aqiVal > 150
      ? 'Shift vigorous cardio indoors or reschedule for your cleanest 24-hour window.'
      : isOutdoor
        ? 'Moderate outdoor activity is reasonable right now, though pacing intensity near main traffic corridors is recommended.'
        : 'Keep cross-ventilation open during cleaner hours and monitor threshold alerts if pollution rises.';

  const timingNote = ctx.cleanestWindow ? ` Best upcoming outdoor slot: ${ctx.cleanestWindow}.` : '';
  return `${riskNote} ${actionNote}${timingNote}`;
}

$('aiForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const question = $('aiQuestion').value.trim();
  const box = $('aiResponse');
  if (!question) {
    box.hidden = false;
    box.textContent = 'Please enter a health, commute, or outdoor activity question first.';
    return;
  }

  const cur = activeHub.data && activeHub.data.current;
  const { aqi, prominent } = getEffectiveAqi(activeHub.data);
  const bandInfo = aqi != null ? AqiCore.getAqiBand(aqi, config.scale) : { name: 'Unavailable' };
  const ctx = {
    location: activeHub.name,
    aqi,
    scale: config.scale === 'IN' ? 'CPCB NAQI' : 'US EPA AQI',
    category: bandInfo.name,
    prominent,
    pollutants: cur || {},
    cleanestWindow: $('best').textContent.replace('Cleanest window in next 24h: ', '')
  };

  box.hidden = false;
  box.textContent = 'Analyzing live telemetry with GenAI Advisor...';
  $('aiAskBtn').disabled = true;

  const apiKey = $('geminiKey').value.trim();
  try {
    if (apiKey) {
      const prompt = AqiCore.buildGenAiPrompt(question, ctx);
      const res = await fetch(`${GEMINI_API}?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}`);
      const payload = await res.json();
      const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty response from Gemini');
      box.textContent = `Gemini AI (${ctx.location}): ${text.trim()}`;
    } else {
      await new Promise((r) => setTimeout(r, 400));
      box.textContent = `AI Advisor (${ctx.location}): ${generateLocalGroundedSynthesis(question, ctx)}`;
    }
  } catch (err) {
    console.error(err);
    box.textContent = `AI Advisor (${ctx.location} — fallback): ${generateLocalGroundedSynthesis(question, ctx)}`;
  } finally {
    $('aiAskBtn').disabled = false;
  }
});

function runAlertCheck() {
  const bar = $('alertBar');
  bar.hidden = true;
  const targetHub = hubs[config.area];
  if (!targetHub) return;
  const { aqi } = getEffectiveAqi(targetHub.data);
  const result = AqiCore.evaluateAlert(config, aqi, targetHub.name, Date.now(), ALERT_GAP_MS, config.scale);
  if (!result.active) return;

  bar.textContent = `Alert: ${result.message}`;
  bar.hidden = false;
  if (result.shouldNotify && 'Notification' in window && Notification.permission === 'granted') {
    new Notification('Bengaluru Air Quality Alert', { body: result.message });
    config.last = Date.now();
    saveConfig();
  }
}

async function inspectCoordinates(label, lat, lon) {
  const point = { name: label, lat, lon, data: null, marker: null };
  try {
    point.data = (await fetchPoints([point]))[0];
    if (customPin && customPin.marker) map.removeLayer(customPin.marker);
    customPin = point;
    renderMarker(point);
    renderHubPanel(point);
    map.setView([lat, lon], 13);
  } catch (err) {
    console.error(err);
    $('updated').textContent = 'Could not check that location.';
  }
}

async function refreshAll() {
  $('updated').textContent = 'Updating...';
  try {
    const results = await fetchPoints(hubs);
    hubs.forEach((hub, idx) => { hub.data = results[idx]; renderMarker(hub); });
    if (customPin) renderMarker(customPin);
    renderCitySummary();
    renderHubPanel(activeHub);
    $('updated').textContent = `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    runAlertCheck();
  } catch (err) {
    console.error(err);
    $('updated').textContent = 'Offline or API unavailable. Will retry.';
  }
}

map.on('click', (e) => inspectCoordinates(`Pinned (${e.latlng.lat.toFixed(3)}, ${e.latlng.lng.toFixed(3)})`, e.latlng.lat, e.latlng.lng));

$('searchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const query = $('searchInput').value.trim();
  if (!query) return;
  $('updated').textContent = 'Searching...';
  try {
    const res = await fetch(`${GEOCODE_API}?format=json&limit=1&q=${encodeURIComponent(`${query}, Bengaluru, India`)}`);
    const matches = await res.json();
    if (!matches.length) { $('updated').textContent = `No match found for "${query}".`; return; }
    const shortName = matches[0].display_name.split(',')[0];
    await inspectCoordinates(shortName, Number(matches[0].lat), Number(matches[0].lon));
    $('updated').textContent = `Showing ${shortName}`;
  } catch (err) {
    console.error(err);
    $('updated').textContent = 'Location search failed.';
  }
});

function syncControls() {
  $('scaleSelect').value = config.scale;
  $('watch').value = String(config.area);
  $('thr').value = config.thr;
  $('enable').textContent = config.on ? 'Turn off alerts' : 'Turn on alerts';
}

hubs.forEach((hub, idx) => {
  const opt = document.createElement('option');
  opt.value = String(idx);
  opt.textContent = hub.name;
  $('watch').appendChild(opt);
});
syncControls();

$('scaleSelect').addEventListener('change', () => {
  config.scale = $('scaleSelect').value;
  saveConfig();
  hubs.forEach(renderMarker);
  if (customPin) renderMarker(customPin);
  renderCitySummary();
  renderHubPanel(activeHub);
  runAlertCheck();
});

$('enable').addEventListener('click', async () => {
  config.on = !config.on;
  config.area = Number($('watch').value);
  config.thr = Number($('thr').value) || 100;
  if (config.on && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
  saveConfig();
  syncControls();
  runAlertCheck();
});

$('watch').addEventListener('change', () => { config.area = Number($('watch').value); saveConfig(); runAlertCheck(); });
$('thr').addEventListener('change', () => { config.thr = Number($('thr').value) || 100; saveConfig(); runAlertCheck(); });

refreshAll();
setInterval(refreshAll, REFRESH_MS);
