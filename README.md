# Bangalore Air Quality Assistant

An interactive, **GenAI-powered Urban Air Quality Assistant** for Bengaluru built with vanilla JavaScript, Leaflet, Open-Meteo Atmospheric API, and Google Gemini. It monitors 10 major residential and industrial hubs across the city, computes official **Indian CPCB National Air Quality Index (NAQI)** and **US EPA AQI** scores, identifies the cleanest 24-hour outdoor window, supports neighborhood geocoding search, provides context-grounded AI health/commute advice, and triggers customizable threshold alerts.

## Key Features
- **GenAI Health & Commute Advisor:** Grounds natural-language user questions in real-time neighborhood pollutant telemetry (PM2.5, PM10, NO2, O3, CPCB NAQI, and 24-hour forecast windows) via Gemini `gemini-2.5-flash` with deterministic offline fallback.
- **Dual Index Engine (CPCB NAQI & US AQI):** Linear sub-index interpolation across PM2.5, PM10, NO2, and Ozone with automatic prominent-pollutant identification.
- **City-Wide & Neighborhood Intelligence:** Live telemetry across 10 Bengaluru hubs (Whitefield, Electronic City, Peenya, Koramangala, Hebbal, etc.), city-wide cleanest/worst hub summary, neighborhood search via OpenStreetMap Nominatim, and tap-anywhere map inspection.
- **24-Hour Cleanest Window Advisor:** Scans hourly forecasts to recommend the best time of day for outdoor exercise or ventilation.
- **Threshold Alerting:** Configurable AQI limit per neighborhood with persistent `localStorage` settings, visual alert banner, and throttled browser notifications.

## Run Locally
```bash
python -m http.server 8000
# Open http://localhost:8000
```

## Run Automated Tests
Zero external dependencies required (uses Node.js built-in test runner):
```bash
npm test
```

## Data Attribution
- Air quality concentrations & hourly forecasts: [Open-Meteo Air Quality API](https://open-meteo.com/) (Copernicus CAMS model).
- Geocoding & Map Tiles: OpenStreetMap Nominatim & OpenStreetMap contributors.
