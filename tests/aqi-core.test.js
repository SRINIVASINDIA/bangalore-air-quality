const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeCpcbSubIndex,
  computeIndianAqi,
  getAqiBand,
  findCleanestHour,
  evaluateAlert,
  summarizeCityRankings,
  buildGenAiPrompt
} = require('../aqi-core.js');

test('computeCpcbSubIndex calculates official CPCB breakpoints accurately', () => {
  assert.equal(computeCpcbSubIndex('pm2_5', 0), 0);
  assert.equal(computeCpcbSubIndex('pm2_5', 30), 50);
  assert.equal(computeCpcbSubIndex('pm2_5', 45), 76);
  assert.equal(computeCpcbSubIndex('pm2_5', 150), 324);
  assert.equal(computeCpcbSubIndex('pm2_5', 600), 500);
  assert.equal(computeCpcbSubIndex('pm2_5', null), null);
  assert.equal(computeCpcbSubIndex('pm2_5', -5), null);
});

test('computeIndianAqi selects highest pollutant sub-index and prominent pollutant', () => {
  const result = computeIndianAqi({ pm2_5: 75, pm10: 90, nitrogen_dioxide: 40, ozone: 30 });
  assert.equal(result.prominent, 'PM2.5');
  assert.ok(result.aqi >= 150 && result.aqi <= 152);
});

test('computeIndianAqi handles empty or malformed sensor payloads gracefully', () => {
  const empty = computeIndianAqi(null);
  assert.equal(empty.aqi, null);
  assert.equal(empty.prominent, null);
});

test('getAqiBand maps both Indian NAQI and US AQI scales properly', () => {
  assert.equal(getAqiBand(42, 'IN').name, 'Good');
  assert.equal(getAqiBand(85, 'IN').name, 'Satisfactory');
  assert.equal(getAqiBand(160, 'IN').name, 'Moderately Polluted');
  assert.equal(getAqiBand(450, 'IN').name, 'Severe');
  assert.equal(getAqiBand(85, 'US').name, 'Moderate');
  assert.equal(getAqiBand(135, 'US').name, 'Unhealthy for Sensitive Groups');
});

test('findCleanestHour finds minimum AQI in the next 24 hours across midnight', () => {
  const mockData = {
    current: { time: '2026-11-29T20:00' },
    hourly: {
      time: ['2026-11-29T19:00', '2026-11-29T20:00', '2026-11-29T23:00', '2026-11-30T04:00', '2026-11-30T09:00'],
      us_aqi: [20, 110, 95, 48, 125]
    }
  };
  assert.deepEqual(findCleanestHour(mockData), { time: '2026-11-30T04:00', value: 48 });
});

test('findCleanestHour ignores null hourly values and caps window at 24 hours', () => {
  const times = Array.from({ length: 30 }, (_, i) => `2026-11-30T${String(i % 24).padStart(2, '0')}:00`);
  const values = Array(30).fill(90);
  values[2] = null;
  values[26] = 10;
  const best = findCleanestHour({ current: { time: '2026-11-30T00:00' }, hourly: { time: times, us_aqi: values } });
  assert.equal(best.value, 90);
});

test('evaluateAlert respects threshold and 3-hour notification cooldown', () => {
  const cooldown = 3 * 60 * 60 * 1000;
  const now = 1_700_000_000_000;
  assert.equal(evaluateAlert({ on: true, area: 1, thr: 100, last: 0 }, 85, 'Whitefield', now, cooldown, 'IN').active, false);
  const trigger = evaluateAlert({ on: true, area: 1, thr: 100, last: 0 }, 165, 'Whitefield', now, cooldown, 'IN');
  assert.equal(trigger.active, true);
  assert.equal(trigger.shouldNotify, true);
  const throttled = evaluateAlert({ on: true, area: 1, thr: 100, last: now - 1000 }, 165, 'Whitefield', now, cooldown, 'IN');
  assert.equal(throttled.active, true);
  assert.equal(throttled.shouldNotify, false);
});

test('summarizeCityRankings identifies cleanest, worst, and citywide average', () => {
  const summary = summarizeCityRankings([
    { name: 'Cubbon Park', aqi: 54 },
    { name: 'Peenya', aqi: 178 },
    { name: 'Whitefield', aqi: 112 },
    { name: 'Offline Sensor', aqi: null }
  ]);
  assert.equal(summary.cleanest.name, 'Cubbon Park');
  assert.equal(summary.worst.name, 'Peenya');
  assert.equal(summary.average, 115);
});

test('buildGenAiPrompt grounds user questions in live pollutant telemetry', () => {
  const prompt = buildGenAiPrompt('Is it safe to cycle now?', {
    location: 'Whitefield',
    aqi: 142,
    scale: 'CPCB NAQI',
    category: 'Moderately Polluted',
    prominent: 'PM2.5',
    pollutants: { pm2_5: 72, pm10: 110, nitrogen_dioxide: 35, ozone: 40 },
    cleanestWindow: '04:00 tomorrow (US AQI 52)'
  });
  assert.match(prompt, /Location: Whitefield/);
  assert.match(prompt, /142/);
  assert.match(prompt, /PM2\.5=72/);
  assert.match(prompt, /Is it safe to cycle now\?/);
});
