# Zypp Pilot App Friction Radar

A focused, 100% live public-data executive dashboard analysing **Zypp Pilot** (`com.zyppdelivery`) Google Play Store reviews for **Zypp Electric** leadership — prepared by **Lakshay Papneja**.

- **Live URL:** https://lakshaypapneja.github.io/zypp-cx-risk-radar/
- **Data Policy:** 100% live public Google Play Store reviews — zero synthetic/sample data. Reviewer handles are anonymised and PII is redacted.
- **Affiliation Notice:** Independent public-data analysis. Not affiliated with, sponsored by, or endorsed by Zypp Electric (BycyShare Technologies Pvt. Ltd.).

## Sections Included

1. **Executive Overview & Pain Themes:** Headline score vs. latest 800-review gap, monthly rating & 1★ surge trend with version labels, 5 rider pain themes, bimodal star distribution, version release impact, and Fleet Utilization Leakage mapping.
2. **Live 1★–2★ Rider Reviews Explorer:** 120 anonymised low-star quotes filterable by pain theme, app version, and keyword.
3. **Top 5 Data-Backed Fixes:** Prioritised 30-day actions tied directly to the highest-frequency complaint clusters.

## Run Locally & Refresh Data

```bash
cd zypp-cx-risk-radar
python3 -m http.server 8080
# Open http://localhost:8080

# Refresh live Play Store reviews:
.venv/bin/python scripts/collect_data.py --max-reviews 800
```
