# Zypp Pilot & Hub Friction Radar

A static, mobile-friendly, single-page executive dashboard built from public data for **Zypp Electric (BycyShare Technologies Pvt. Ltd.)** — prepared as a cold-outreach demo for the CEO / CBO / Ops leadership team.

- **Prepared by:** Lakshay Papneja
- **Affiliation notice:** Independent public-data analysis. Not affiliated with, sponsored by, or endorsed by Zypp Electric.
- **Stack:** Plain HTML, CSS, vanilla JavaScript with Chart.js and Leaflet — zero backend, reads local JSON from `data/`.
- **Verified official support referenced:** `011-41071407`, `help@zypp.app`, and `com.zyppdelivery` on Google Play.

## Tabs Included

1. **Zypp Pilot App Friction (Live Play Store Data):** 800 latest public Google Play reviews for `com.zyppdelivery`, headline vs. recent rating gap, monthly rating & 1★ surge trend with version markers, 5 rider pain themes, version release impact table, and searchable/filterable anonymised 1★–2★ quotes.
2. **Gurgaon & NCR Hub Audit (Interactive Map):** 30-hub audit across Gurgaon, Delhi, Noida, Faridabad, and Ghaziabad with city filter, interactive Leaflet map, swap-station coverage gap flags, phone/pin mismatch flags, and Bottom 15 hubs table. Clearly badged **Sample** unless `GOOGLE_PLACES_API_KEY` is provided.
3. **Cross-Channel Complaints & Fleet Impact:** App vs. Hub 1★ breakdown with Fleet Utilization Leakage framing and 3 anonymised quotes per theme.
4. **Top 5 Quick Fixes + Interactive Previews (The Cure):** 5 prioritized fixes plus a clickable **Hindi WhatsApp Rider Bot** simulator (Breakdown SOS / Nearest Swap / Weekly UPI Renewal) and a **Gurgaon & NCR Pin-Code Swap Finder** prototype.

## Run Locally

```bash
cd zypp-cx-risk-radar
python3 -m http.server 8080
# Open http://localhost:8080
```

Click **Download PDF Summary** in the header to export a clean, multi-section executive PDF via print-to-PDF.

## Refresh Live Data (Python Collector)

```bash
cd zypp-cx-risk-radar
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Refresh live Play Store reviews + sample NCR hubs:
python scripts/collect_data.py --max-reviews 800

# Optional: add GOOGLE_PLACES_API_KEY in .env for live NCR hub data
```

## Deploy to Vercel or Netlify

```bash
# Vercel
cd zypp-cx-risk-radar
npx vercel --prod

# Netlify
npx netlify deploy --prod --dir=.
```
