(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AqiCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const US_BANDS = [
    { max: 50, name: 'Good', color: '#2e9e4f', fg: '#ffffff', advice: 'Air is clean. Outdoor exercise and open-window ventilation are ideal.' },
    { max: 100, name: 'Moderate', color: '#e6b800', fg: '#14202b', advice: 'Acceptable for most people. Unusually sensitive individuals should pace prolonged outdoor workouts.' },
    { max: 150, name: 'Unhealthy for Sensitive Groups', color: '#f08a24', fg: '#14202b', advice: 'Children, older adults, and people with asthma or heart/lung conditions should reduce prolonged outdoor exertion.' },
    { max: 200, name: 'Unhealthy', color: '#d93a3a', fg: '#ffffff', advice: 'Everyone should reduce outdoor exertion. Move workouts indoors and wear a fitted N95 mask in traffic.' },
    { max: 300, name: 'Very Unhealthy', color: '#8f3f97', fg: '#ffffff', advice: 'Avoid outdoor exercise, keep windows closed, and run indoor air filtration.' },
    { max: Infinity, name: 'Hazardous', color: '#7e0023', fg: '#ffffff', advice: 'Health warning: stay indoors with sealed windows and an air purifier.' }
  ];

  const IN_BANDS = [
    { max: 50, name: 'Good', color: '#2e9e4f', fg: '#ffffff', advice: 'Minimal health impact. Ideal for outdoor commuting and exercise.' },
    { max: 100, name: 'Satisfactory', color: '#7cb342', fg: '#14202b', advice: 'May cause minor breathing discomfort to sensitive people.' },
    { max: 200, name: 'Moderately Polluted', color: '#e6b800', fg: '#14202b', advice: 'May cause breathing discomfort to people with asthma, lung/heart disease, children, and older adults.' },
    { max: 300, name: 'Poor', color: '#f08a24', fg: '#14202b', advice: 'Breathing discomfort on prolonged exposure; keep windows shut during peak traffic hours.' },
    { max: 400, name: 'Very Poor', color: '#d93a3a', fg: '#ffffff', advice: 'Respiratory illness risk on prolonged exposure. Avoid outdoor workouts and wear an N95 mask.' },
    { max: Infinity, name: 'Severe', color: '#7e0023', fg: '#ffffff', advice: 'Affects healthy people and seriously impacts those with existing conditions. Stay indoors.' }
  ];

  const CPCB_BREAKPOINTS = {
    pm2_5: [[0, 30, 0, 50], [30, 60, 51, 100], [60, 90, 101, 200], [90, 120, 201, 300], [120, 250, 301, 400], [250, 500, 401, 500]],
    pm10: [[0, 50, 0, 50], [50, 100, 51, 100], [100, 250, 101, 200], [250, 350, 201, 300], [350, 430, 301, 400], [430, 1000, 401, 500]],
    nitrogen_dioxide: [[0, 40, 0, 50], [40, 80, 51, 100], [80, 180, 101, 200], [180, 280, 201, 300], [280, 400, 301, 400], [400, 1000, 401, 500]],
    ozone: [[0, 50, 0, 50], [50, 100, 51, 100], [100, 168, 101, 200], [168, 208, 201, 300], [208, 748, 301, 400], [748, 1500, 401, 500]]
  };

  const POLLUTANT_LABELS = { pm2_5: 'PM2.5', pm10: 'PM10', nitrogen_dioxide: 'NO2', ozone: 'Ozone' };

  function computeCpcbSubIndex(pollutant, concentration) {
    if (concentration == null || Number.isNaN(Number(concentration)) || concentration < 0) return null;
    const table = CPCB_BREAKPOINTS[pollutant];
    if (!table) return null;
    const c = Number(concentration);
    for (const [bLow, bHigh, iLow, iHigh] of table) {
      if (c <= bHigh) {
        const sub = iLow + ((c - bLow) * (iHigh - iLow)) / (bHigh - bLow);
        return Math.min(500, Math.round(sub));
      }
    }
    return 500;
  }

  function computeIndianAqi(current) {
    if (!current || typeof current !== 'object') return { aqi: null, prominent: null, subIndices: {} };
    let maxAqi = null;
    let prominent = null;
    const subIndices = {};
    for (const key of Object.keys(CPCB_BREAKPOINTS)) {
      const sub = computeCpcbSubIndex(key, current[key]);
      if (sub != null) {
        subIndices[key] = sub;
        if (maxAqi == null || sub > maxAqi) {
          maxAqi = sub;
          prominent = POLLUTANT_LABELS[key];
        }
      }
    }
    return { aqi: maxAqi, prominent, subIndices };
  }

  function getAqiBand(value, scale = 'IN') {
    const bands = scale === 'US' ? US_BANDS : IN_BANDS;
    return bands.find((b) => value <= b.max) || bands[bands.length - 1];
  }

  function findCleanestHour(data) {
    if (!data || !data.hourly || !Array.isArray(data.hourly.time) || !Array.isArray(data.hourly.us_aqi)) return null;
    const times = data.hourly.time;
    const values = data.hourly.us_aqi;
    const fromPrefix = data.current && data.current.time ? data.current.time.slice(0, 13) : '';
    let best = null;
    let inspected = 0;
    for (let i = 0; i < times.length && i < values.length; i++) {
      if (fromPrefix && times[i] < fromPrefix) continue;
      if (values[i] == null || Number.isNaN(Number(values[i]))) continue;
      if (++inspected > 24) break;
      if (!best || values[i] < best.value) best = { time: times[i], value: Number(values[i]) };
    }
    return best;
  }

  function evaluateAlert(cfg, currentAqi, areaName, nowMs, cooldownMs, scale = 'IN') {
    if (!cfg || !cfg.on || currentAqi == null || currentAqi < cfg.thr) {
      return { active: false, shouldNotify: false, message: '' };
    }
    const bandInfo = getAqiBand(currentAqi, scale);
    const label = scale === 'IN' ? 'CPCB NAQI' : 'US AQI';
    const message = `${areaName} ${label} is ${Math.round(currentAqi)} (${bandInfo.name}), at or above your limit of ${cfg.thr}.`;
    const shouldNotify = nowMs - (cfg.last || 0) > cooldownMs;
    return { active: true, shouldNotify, message };
  }

  function summarizeCityRankings(readings) {
    const valid = readings.filter((r) => r.aqi != null && !Number.isNaN(r.aqi));
    if (valid.length === 0) return { cleanest: null, worst: null, average: null };
    const sorted = [...valid].sort((a, b) => a.aqi - b.aqi);
    const sum = valid.reduce((acc, r) => acc + r.aqi, 0);
    return { cleanest: sorted[0], worst: sorted[sorted.length - 1], average: Math.round(sum / valid.length) };
  }

  /**
   * Builds a structured prompt grounding Gemini in real-time Bengaluru telemetry.
   */
  function buildGenAiPrompt(userQuestion, context) {
    const { location, aqi, scale, category, prominent, pollutants, cleanestWindow } = context;
    return [
      'You are an Urban Air Quality & Health Advisor for Bengaluru, India.',
      `Location: ${location}`,
      `Current AQI (${scale}): ${aqi ?? 'Unavailable'} (${category || 'Unknown'})`,
      `Primary Pollutant: ${prominent || 'N/A'}`,
      `Pollutant Concentrations (µg/m³): PM2.5=${pollutants?.pm2_5 ?? '--'}, PM10=${pollutants?.pm10 ?? '--'}, NO2=${pollutants?.nitrogen_dioxide ?? '--'}, O3=${pollutants?.ozone ?? '--'}`,
      `Cleanest 24h Window: ${cleanestWindow || 'Not available'}`,
      `User Question: "${userQuestion}"`,
      'Provide a concise, practical, personalized 3-sentence recommendation referencing the exact numbers above.'
    ].join('\n');
  }

  return {
    US_BANDS,
    IN_BANDS,
    CPCB_BREAKPOINTS,
    computeCpcbSubIndex,
    computeIndianAqi,
    getAqiBand,
    findCleanestHour,
    evaluateAlert,
    summarizeCityRankings,
    buildGenAiPrompt
  };
}));
