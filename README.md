# Bangalore air quality assistant

A static web app (Leaflet + Open-Meteo) that shows modeled air quality around Bangalore, suggests the cleanest hour in the next 24 hours, and raises an alert when the AQI crosses a limit you choose.

## Run locally

Open `index.html` in a browser, or run `python -m http.server` in this folder and visit http://localhost:8000.

## Data

Air quality data by Open-Meteo.com, based on CAMS (Copernicus Atmosphere Monitoring Service) forecasts. Values are modeled on a coarse grid, not ground-station readings. Open-Meteo's free API is for non-commercial and small-scale use.
Map tiles: OpenStreetMap contributors.

## Next steps

- Add real station readings from OpenAQ through a small serverless proxy, so the API key stays off the client.
- Alerts only fire while the page is open. Push alerts when the page is closed need a backend.
