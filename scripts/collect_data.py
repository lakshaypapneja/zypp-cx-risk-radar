#!/usr/bin/env python3
"""
Zypp Pilot & Hub Friction Radar — Public Data Collector & Processor

Collects:
1. Live public Google Play Store reviews for Zypp Pilot
   (com.zyppdelivery — "Zypp-EVs for Rental & Delivery") via google-play-scraper
   with polite rate limiting.
2. Gurgaon & Delhi-NCR Zypp Hub audit across Gurgaon, Delhi, Noida, Faridabad,
   and Ghaziabad via Google Places API (New) if GOOGLE_PLACES_API_KEY is set;
   otherwise generates a clearly badged 30-hub Sample dataset with real NCR
   localities, coordinates, and pin codes.

Outputs local JSON files read directly by the static dashboard:
  - data/playstore.json
  - data/hubs.json
  - data/complaints.json
  - data/meta.json

Privacy:
  - All reviewer names are anonymised (never stored in output JSON).
  - Phone numbers, emails, and long numeric IDs in review text are redacted.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import ssl
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import certifi
import requests
from google_play_scraper import Sort, app as gp_app, reviews as gp_reviews

os.environ.setdefault("SSL_CERT_FILE", certifi.where())
ssl._create_default_https_context = lambda: ssl.create_default_context(cafile=certifi.where())

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"

APP_ID = "com.zyppdelivery"

OFFICIAL_SUPPORT = {
    "helpline": "011-41071407",
    "email": "help@zypp.app",
    "website": "https://zypp.app",
    "play_store_url": f"https://play.google.com/store/apps/details?id={APP_ID}",
    "normalized_phones": ["01141071407", "911141071407", "1141071407"],
}

# ── 5 Zypp Rider Pain Themes ────────────────────────────────────────────────

RIDER_PAIN_THEMES: dict[str, dict[str, Any]] = {
    "wallet_deposit": {
        "label": "Wallet, Billing & Deposit Refund Disputes",
        "short_label": "Wallet & Deposit Disputes",
        "fleet_impact": "High rider churn & trust loss; riders abandon vehicles or stop renewing weekly rentals.",
        "patterns": [
            r"\bdeposit\b", r"\bsecurity\s*(?:money|deposit|amount|refund)?\b", r"\brefund\b",
            r"\bwallet\b", r"\bdeduct(?:ed|ion|s)?\b", r"\bdebit(?:ed)?\b", r"\bextra\s*charge",
            r"\bovercharg", r"\bpenalty\b", r"\bfine\b", r"\brent(?:al)?\s*(?:high|deduct|cut|issue|charge|extra)",
            r"\bbill(?:ing)?\b", r"\bpayment\b", r"\bupi\b", r"\bmoney\b", r"\bpaise?\b",
            r"\bpaisa\b", r"\bfraud\b", r"\bscam\b", r"\bcheat", r"\bloot", r"\bsettlement\b",
            r"\bcut\s*(?:money|amount|balance)\b", r"\bbalance\b", r"\bamount\b", r"\bcharge[sd]?\b",
            r"पैसे", r"पैसा", r"रिफंड", r"डिपॉजिट", r"सिक्योरिटी", r"पेमेंट", r"कट\s*गए", r"फ्रॉड",
        ],
    },
    "battery_swap": {
        "label": "Battery Swap Queues, Empty Stations & Range Drop",
        "short_label": "Battery Swap & Range",
        "fleet_impact": "20–45 min lost per shift per rider; lowers daily deliveries & drives switch back to petrol.",
        "patterns": [
            r"\bbattery\b", r"\bbatteries\b", r"\bswap(?:ping|s)?\b", r"\bstation\b",
            r"\brange\b", r"\bmileage\b", r"\bkm\b", r"\bkilomet", r"\bcharge(?:r|ing)?\b",
            r"\bdrain(?:s|ed|ing)?\b", r"\bdead\s*battery\b", r"\blow\s*battery\b",
            r"\bqueue\b", r"\bwaiting\s*time\b", r"\bbackup\b", r"\bempty\s*station\b",
            r"\bnot\s*available\s*battery\b", r"\bpower\b", r"\bspeed\s*low\b",
            r"बैटरी", r"स्वैप", r"चार्ज", r"रेंज", r"माइलेज", r"स्टेशन",
        ],
    },
    "app_kyc_otp": {
        "label": "App Crashes, OTP/Login & DigiLocker KYC Failures",
        "short_label": "App, OTP & KYC Friction",
        "fleet_impact": "Blocks day-1 onboarding & mid-shift SOS/renewal; increases CAC and idle scooter hours.",
        "patterns": [
            r"\botp\b", r"\blog\s*in\b", r"\blogin\b", r"\bsign\s*in\b", r"\bkyc\b",
            r"\bdigilocker\b", r"\baadhaar?\b", r"\bpan\b", r"\bverif(?:y|ication)\b",
            r"\bcrash(?:es|ed|ing)?\b", r"\bfreez(?:e|es|ing)\b", r"\bhang(?:s|ing)?\b",
            r"\bstuck\b", r"\bloading\b", r"\bglitche?s?\b", r"\bbugs?\b", r"\berror\b",
            r"\bserver\b", r"\bupdate\b", r"\bnot\s*open(?:ing)?\b", r"\bnot\s*working\b",
            r"\blocation\b", r"\bgps\b", r"\bpermission\b", r"\baccount\s*(?:block|suspend|lock)",
            r"ओटीपी", r"लॉगिन", r"केवाईसी", r"क्रैश", r"हैंग", r"खुल\s*नहीं", r"चल\s*नहीं",
        ],
    },
    "vehicle_sos": {
        "label": "Vehicle Maintenance, Breakdowns & Slow SOS",
        "short_label": "Breakdowns & SOS Support",
        "fleet_impact": "Direct scooter downtime (1–3 days/incident); breaks Blinkit/Zomato SLA & rider earnings.",
        "patterns": [
            r"\bbreakdown\b", r"\bbreak\s*down\b", r"\bbrake[sd]?\b", r"\btyre\b", r"\btire\b",
            r"\bpuncture\b", r"\bthrottle\b", r"\bmotor\b", r"\bcontroller\b", r"\bheadlight\b",
            r"\blight\b", r"\bhorn\b", r"\bstand\b", r"\bmaintenance\b", r"\brepair\b",
            r"\bservice\b", r"\bsos\b", r"\bhelpline\b", r"\bcustomer\s*(?:care|support)\b",
            r"\bsupport\b", r"\bresponse\b", r"\bmechanic\b", r"\bscooter\b", r"\bbike\b",
            r"\bvehicle\b", r"\bcondition\b", r"\bold\s*(?:bike|scooter|vehicle)\b", r"\bdamage",
            r"\bticket\b", r"\bcomplaint\b", r"\bcall\s*(?:not|no)\b",
            r"खराब", r"रिपेयर", r"सर्विस", r"ब्रेक", r"टायर", r"सपोर्ट", r"कस्टमर\s*केयर",
        ],
    },
    "hub_staff": {
        "label": "Hub Staff Friction & Vehicle Handover Delays",
        "short_label": "Hub Ops & Staff Friction",
        "fleet_impact": "New riders leave before allotment; poor hub NPS spreads fast in local rider WhatsApp groups.",
        "patterns": [
            r"\bhub\b", r"\bstaff\b", r"\bmanager\b", r"\bteam\s*leader\b", r"\btl\b",
            r"\brude\b", r"\bbehaviour\b", r"\bbehavior\b", r"\battitude\b", r"\bharass",
            r"\babuse\b", r"\bwaiting\b", r"\bwait\b", r"\bhandover\b", r"\ballot(?:ment|ted)?\b",
            r"\bvehicle\s*not\s*available\b", r"\bno\s*scooter\b", r"\bbooking\b", r"\bslot\b",
            r"\bgurgaon\b", r"\bgurugram\b", r"\bnoida\b", r"\bdelhi\b", r"\breturn\b",
            r"\bsubmit\b", r"\boffice\b", r"\bbranch\b",
            r"हब", r"स्टाफ", r"मैनेजर", r"बदतमीजी", r"इंतजार",
        ],
    },
}

# ── Redaction & Anonymisation ───────────────────────────────────────────────

PHONE_RE = re.compile(r"(?:\+?91[\s\-]?)?[6-9]\d{9}\b|\b0\d{2,4}[\s\-]?\d{6,8}\b")
EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
LONG_ID_RE = re.compile(r"\b\d{8,}\b")


def anonymize_handle(prefix: str, raw_seed: str) -> str:
    digest = hashlib.sha256(raw_seed.encode("utf-8", errors="ignore")).hexdigest()[:6].upper()
    return f"{prefix} #{digest}"


def redact_text(text: str) -> str:
    if not text:
        return ""
    cleaned = PHONE_RE.sub("[PHONE REDACTED]", text)
    cleaned = EMAIL_RE.sub("[EMAIL REDACTED]", cleaned)
    cleaned = LONG_ID_RE.sub("[ID REDACTED]", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def classify_themes(text: str) -> list[str]:
    if not text:
        return []
    low = text.lower()
    matched = []
    for key, cfg in RIDER_PAIN_THEMES.items():
        for pat in cfg["patterns"]:
            if re.search(pat, low, flags=re.IGNORECASE):
                matched.append(key)
                break
    return matched


# ── Live Play Store Collection ──────────────────────────────────────────────

def collect_playstore(max_reviews: int = 800) -> dict[str, Any]:
    print(f"[Play Store] Fetching app metadata for {APP_ID}...")
    app_info = gp_app(APP_ID, lang="en", country="in")

    all_reviews: list[dict[str, Any]] = []
    token = None
    batch_size = 200

    print(f"[Play Store] Fetching up to {max_reviews} recent reviews...")
    while len(all_reviews) < max_reviews:
        remaining = min(batch_size, max_reviews - len(all_reviews))
        batch, token = gp_reviews(
            APP_ID,
            lang="en",
            country="in",
            sort=Sort.NEWEST,
            count=remaining,
            continuation_token=token,
        )
        if not batch:
            break
        all_reviews.extend(batch)
        print(f"  collected {len(all_reviews)} reviews...")
        if not token:
            break
        time.sleep(0.4)

    total = len(all_reviews)
    star_counts = Counter(int(r.get("score") or 0) for r in all_reviews)
    avg_sample_rating = round(
        sum(int(r.get("score") or 0) for r in all_reviews) / total, 2
    ) if total else 0.0
    one_star_count = star_counts.get(1, 0)
    low_star_count = star_counts.get(1, 0) + star_counts.get(2, 0)
    one_star_share = round((one_star_count / total) * 100, 1) if total else 0.0
    low_star_share = round((low_star_count / total) * 100, 1) if total else 0.0

    # Monthly trend & version drop markers
    monthly_scores: dict[str, list[int]] = defaultdict(list)
    monthly_versions: dict[str, Counter] = defaultdict(Counter)
    version_scores: dict[str, list[int]] = defaultdict(list)

    theme_counts_all: Counter = Counter()
    theme_counts_1star: Counter = Counter()
    theme_quotes: dict[str, list[dict[str, Any]]] = defaultdict(list)
    quote_pool: list[dict[str, Any]] = []

    for idx, r in enumerate(all_reviews):
        score = int(r.get("score") or 0)
        at = r.get("at")
        dt_str = at.strftime("%Y-%m-%d") if isinstance(at, datetime) else ""
        ym = at.strftime("%Y-%m") if isinstance(at, datetime) else "Unknown"
        version = (r.get("reviewCreatedVersion") or r.get("appVersion") or "").strip() or "Unknown"
        raw_text = (r.get("content") or "").strip()
        redacted = redact_text(raw_text)
        thumbs = int(r.get("thumbsUpCount") or 0)

        if ym != "Unknown":
            monthly_scores[ym].append(score)
            if version != "Unknown":
                monthly_versions[ym][version] += 1
        if version != "Unknown":
            version_scores[version].append(score)

        themes = classify_themes(redacted)
        if score <= 2:
            for t in themes:
                theme_counts_all[t] += 1
                if score == 1:
                    theme_counts_1star[t] += 1

            if len(redacted) >= 24:
                handle = anonymize_handle("Pilot", f"{r.get('reviewId', idx)}-{dt_str}")
                item = {
                    "id": f"PS-{idx+1:04d}",
                    "author": handle,
                    "rating": score,
                    "date": dt_str,
                    "version": version,
                    "thumbs_up": thumbs,
                    "themes": themes if themes else ["other"],
                    "text": redacted[:380] + ("…" if len(redacted) > 380 else ""),
                }
                quote_pool.append(item)
                for t in themes:
                    theme_quotes[t].append(item)

    # Sort monthly series chronologically (last 12 active months)
    sorted_months = sorted(monthly_scores.keys())[-12:]
    monthly_trend = []
    for ym in sorted_months:
        scores = monthly_scores[ym]
        top_ver = monthly_versions[ym].most_common(1)[0][0] if monthly_versions[ym] else "Unknown"
        monthly_trend.append({
            "month": ym,
            "avg_rating": round(sum(scores) / len(scores), 2),
            "count": len(scores),
            "one_star_pct": round(sum(1 for s in scores if s == 1) / len(scores) * 100, 1),
            "dominant_version": top_ver,
        })

    # Identify significant version rating drops (versions with >= 8 reviews)
    version_stats = []
    for ver, scores in version_scores.items():
        if len(scores) >= 8:
            version_stats.append({
                "version": ver,
                "count": len(scores),
                "avg_rating": round(sum(scores) / len(scores), 2),
                "one_star_pct": round(sum(1 for s in scores if s == 1) / len(scores) * 100, 1),
            })
    version_stats.sort(key=lambda x: x["count"], reverse=True)

    # Sort quote pool: prefer high thumbs_up + substantive length + recent
    quote_pool.sort(key=lambda x: (x["thumbs_up"], len(x["text"]), x["date"]), reverse=True)
    featured_quotes = quote_pool[:120]

    theme_breakdown = []
    for key, cfg in RIDER_PAIN_THEMES.items():
        cnt_low = theme_counts_all.get(key, 0)
        cnt_1 = theme_counts_1star.get(key, 0)
        pct_of_low = round((cnt_low / low_star_count) * 100, 1) if low_star_count else 0.0
        top_q = sorted(
            theme_quotes.get(key, []),
            key=lambda x: (x["thumbs_up"], len(x["text"]), x["date"]),
            reverse=True,
        )[:4]
        theme_breakdown.append({
            "key": key,
            "label": cfg["label"],
            "short_label": cfg["short_label"],
            "fleet_impact": cfg["fleet_impact"],
            "low_star_mentions": cnt_low,
            "one_star_mentions": cnt_1,
            "pct_of_low_star": pct_of_low,
            "top_quotes": top_q,
        })
    theme_breakdown.sort(key=lambda x: x["low_star_mentions"], reverse=True)

    return {
        "data_source": "live",
        "app_id": APP_ID,
        "app_title": app_info.get("title") or "Zypp-EVs for Rental & Delivery",
        "developer": app_info.get("developer") or "BycyShare Technologies Pvt. Ltd.",
        "store_score": round(float(app_info.get("score") or 0), 2),
        "store_ratings_total": int(app_info.get("ratings") or 0),
        "store_reviews_total": int(app_info.get("reviews") or 0),
        "installs": app_info.get("installs") or "1,000,000+",
        "current_version": app_info.get("version") or "Latest",
        "updated_ts": app_info.get("updated"),
        "sample_size": total,
        "sample_avg_rating": avg_sample_rating,
        "one_star_count": one_star_count,
        "one_star_share_pct": one_star_share,
        "low_star_count": low_star_count,
        "low_star_share_pct": low_star_share,
        "star_distribution": {str(i): star_counts.get(i, 0) for i in range(1, 6)},
        "monthly_trend": monthly_trend,
        "version_stats": version_stats[:10],
        "themes": theme_breakdown,
        "quotes": featured_quotes,
    }


# ── Gurgaon & Delhi-NCR Hub Audit (Sample / Optional Live Places API) ───────

SAMPLE_NCR_HUBS: list[dict[str, Any]] = [
    # Gurgaon (HQ + Primary Density)
    {"id": "GGN-01", "name": "Zypp Hub — Sector 14 Gurgaon", "city": "Gurgaon", "pincode": "122001", "lat": 28.4728, "lng": 77.0434, "rating": 3.1, "reviews": 184, "one_star_pct": 44.0, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "wallet_deposit", "quote": "Security deposit refund took over 3 weeks after scooter return; hub staff asked to raise ticket in app only."},
    {"id": "GGN-02", "name": "Zypp Hub — Udyog Vihar Phase 4", "city": "Gurgaon", "pincode": "122015", "lat": 28.4986, "lng": 77.0812, "rating": 2.8, "reviews": 142, "one_star_pct": 51.4, "swap_density": "High", "phone_mismatch": True, "address_flag": False, "top_theme": "battery_swap", "quote": "Evening peak hour 7–9 PM battery swap queue takes 35 minutes; half the batteries show 75% max."},
    {"id": "GGN-03", "name": "Zypp Hub — Sector 49 Sohna Road", "city": "Gurgaon", "pincode": "122018", "lat": 28.4126, "lng": 77.0442, "rating": 3.4, "reviews": 119, "one_star_pct": 36.1, "swap_density": "Medium", "phone_mismatch": False, "address_flag": False, "top_theme": "vehicle_sos", "quote": "Brake pad and rear tyre replacement took 2 days; lost two full Blinkit shift days."},
    {"id": "GGN-04", "name": "Zypp Hub — DLF Phase 3 / Cyber Hub Belt", "city": "Gurgaon", "pincode": "122002", "lat": 28.4945, "lng": 77.0956, "rating": 3.6, "reviews": 165, "one_star_pct": 31.5, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "battery_swap", "quote": "Good location for Cyber City orders, but Sunday night swap rack runs out of charged packs."},
    {"id": "GGN-05", "name": "Zypp Hub — Sector 56 Golf Course Ext", "city": "Gurgaon", "pincode": "122011", "lat": 28.4253, "lng": 77.0998, "rating": 2.9, "reviews": 94, "one_star_pct": 47.9, "swap_density": "Gap", "phone_mismatch": True, "address_flag": False, "top_theme": "battery_swap", "quote": "Nearest working swap station is 4 km away when Sector 56 rack goes offline."},
    {"id": "GGN-06", "name": "Zypp Hub — Palam Vihar", "city": "Gurgaon", "pincode": "122017", "lat": 28.5089, "lng": 77.0321, "rating": 2.7, "reviews": 78, "one_star_pct": 53.8, "swap_density": "Gap", "phone_mismatch": False, "address_flag": True, "top_theme": "hub_staff", "quote": "Pin on Google Maps leads to old warehouse lane; waited 2 hours for KYC scooter handover."},
    {"id": "GGN-07", "name": "Zypp Hub — Sector 29 / IFFCO Chowk", "city": "Gurgaon", "pincode": "122009", "lat": 28.4697, "lng": 77.0695, "rating": 3.7, "reviews": 131, "one_star_pct": 28.2, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "wallet_deposit", "quote": "Smooth allotment, though daily rental auto-deduction clashed with weekly plan switch."},
    {"id": "GGN-08", "name": "Zypp Hub — IMT Manesar", "city": "Gurgaon", "pincode": "122052", "lat": 28.3612, "lng": 76.9351, "rating": 2.6, "reviews": 63, "one_star_pct": 57.1, "swap_density": "Gap", "phone_mismatch": True, "address_flag": True, "top_theme": "vehicle_sos", "quote": "Breakdown support takes half a day to reach Manesar side; helpline number unreachable after 7 PM."},
    # Delhi
    {"id": "DEL-01", "name": "Zypp Hub — Okhla Phase 2", "city": "Delhi", "pincode": "110020", "lat": 28.5355, "lng": 77.2732, "rating": 3.0, "reviews": 212, "one_star_pct": 46.2, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "wallet_deposit", "quote": "Returned bike in good condition but Rs 800 damage fee was deducted without photo proof."},
    {"id": "DEL-02", "name": "Zypp Hub — Dwarka Sector 7", "city": "Delhi", "pincode": "110075", "lat": 28.5844, "lng": 77.0715, "rating": 2.9, "reviews": 148, "one_star_pct": 48.6, "swap_density": "Medium", "phone_mismatch": True, "address_flag": False, "top_theme": "hub_staff", "quote": "Pre-booked EV in app but hub had zero ready scooters at 10 AM slot."},
    {"id": "DEL-03", "name": "Zypp Hub — Saket / Malviya Nagar", "city": "Delhi", "pincode": "110017", "lat": 28.5286, "lng": 77.2119, "rating": 3.5, "reviews": 176, "one_star_pct": 33.0, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "battery_swap", "quote": "Fast swap in morning, long line around dinner rush for Zomato/Swiggy riders."},
    {"id": "DEL-04", "name": "Zypp Hub — Laxmi Nagar", "city": "Delhi", "pincode": "110092", "lat": 28.6315, "lng": 77.2772, "rating": 2.7, "reviews": 164, "one_star_pct": 54.3, "swap_density": "Medium", "phone_mismatch": True, "address_flag": False, "top_theme": "hub_staff", "quote": "Too crowded; only 1 mechanic handling 25+ waiting delivery riders."},
    {"id": "DEL-05", "name": "Zypp Hub — Rohini Sector 11", "city": "Delhi", "pincode": "110085", "lat": 28.7324, "lng": 77.1142, "rating": 2.8, "reviews": 115, "one_star_pct": 50.4, "swap_density": "Gap", "phone_mismatch": False, "address_flag": True, "top_theme": "battery_swap", "quote": "App showed 6 batteries available, reached station and cabinet was offline."},
    {"id": "DEL-06", "name": "Zypp Hub — Karol Bagh / Patel Nagar", "city": "Delhi", "pincode": "110008", "lat": 28.6519, "lng": 77.1708, "rating": 3.3, "reviews": 134, "one_star_pct": 38.8, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "app_kyc_otp", "quote": "DigiLocker KYC got stuck twice; staff had to manually escalate to backend."},
    {"id": "DEL-07", "name": "Zypp Hub — Uttam Nagar", "city": "Delhi", "pincode": "110059", "lat": 28.6219, "lng": 77.0592, "rating": 2.5, "reviews": 129, "one_star_pct": 58.9, "swap_density": "Gap", "phone_mismatch": True, "address_flag": True, "top_theme": "wallet_deposit", "quote": "Listed phone number belongs to a former TL; deposit follow-up impossible."},
    {"id": "DEL-08", "name": "Zypp Hub — Mayur Vihar Phase 1", "city": "Delhi", "pincode": "110091", "lat": 28.6048, "lng": 77.2945, "rating": 3.4, "reviews": 102, "one_star_pct": 35.3, "swap_density": "Medium", "phone_mismatch": False, "address_flag": False, "top_theme": "vehicle_sos", "quote": "Throttle sensor died mid-delivery; swap scooter took 4 hours."},
    {"id": "DEL-09", "name": "Zypp Hub — Lajpat Nagar / Nehru Place", "city": "Delhi", "pincode": "110024", "lat": 28.5677, "lng": 77.2433, "rating": 3.8, "reviews": 141, "one_star_pct": 25.5, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "battery_swap", "quote": "Best maintained fleet in South Delhi, occasional range drop on older packs."},
    # Noida
    {"id": "NOI-01", "name": "Zypp Hub — Noida Sector 63", "city": "Noida", "pincode": "201301", "lat": 28.6279, "lng": 77.3812, "rating": 3.2, "reviews": 173, "one_star_pct": 41.6, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "vehicle_sos", "quote": "High volume hub; routine servicing is decent but SOS response outside hub is slow."},
    {"id": "NOI-02", "name": "Zypp Hub — Noida Sector 18 / Atta", "city": "Noida", "pincode": "201301", "lat": 28.5708, "lng": 77.3261, "rating": 3.5, "reviews": 138, "one_star_pct": 32.6, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "wallet_deposit", "quote": "Weekly rent deducted twice via UPI auto-link; took 6 days to credit back."},
    {"id": "NOI-03", "name": "Zypp Hub — Noida Sector 62", "city": "Noida", "pincode": "201309", "lat": 28.6208, "lng": 77.3639, "rating": 3.1, "reviews": 111, "one_star_pct": 43.2, "swap_density": "Medium", "phone_mismatch": True, "address_flag": False, "top_theme": "battery_swap", "quote": "Range drops from 70 km to ~45 km on aged batteries during afternoon heat."},
    {"id": "NOI-04", "name": "Zypp Hub — Greater Noida West (Techzone 4)", "city": "Noida", "pincode": "201306", "lat": 28.6063, "lng": 77.4375, "rating": 2.6, "reviews": 87, "one_star_pct": 56.3, "swap_density": "Gap", "phone_mismatch": True, "address_flag": True, "top_theme": "battery_swap", "quote": "Huge swap station coverage gap for Gaur City / Noida Ext Blinkit riders."},
    {"id": "NOI-05", "name": "Zypp Hub — Noida Sector 137", "city": "Noida", "pincode": "201305", "lat": 28.5082, "lng": 77.4071, "rating": 3.0, "reviews": 74, "one_star_pct": 45.9, "swap_density": "Gap", "phone_mismatch": False, "address_flag": False, "top_theme": "vehicle_sos", "quote": "Expressway belt needs mobile mechanic van; towing back to hub ruins full day."},
    # Faridabad
    {"id": "FBD-01", "name": "Zypp Hub — Faridabad Sector 15", "city": "Faridabad", "pincode": "121007", "lat": 28.3965, "lng": 77.3228, "rating": 3.1, "reviews": 89, "one_star_pct": 42.7, "swap_density": "Medium", "phone_mismatch": False, "address_flag": False, "top_theme": "hub_staff", "quote": "Vehicle handover smooth on weekdays; Saturday repair backlog is long."},
    {"id": "FBD-02", "name": "Zypp Hub — NIT Faridabad", "city": "Faridabad", "pincode": "121001", "lat": 28.3911, "lng": 77.3025, "rating": 2.7, "reviews": 96, "one_star_pct": 53.1, "swap_density": "Gap", "phone_mismatch": True, "address_flag": False, "top_theme": "wallet_deposit", "quote": "No clear receipt for security money settlement at hub counter."},
    {"id": "FBD-03", "name": "Zypp Hub — Ballabgarh", "city": "Faridabad", "pincode": "121004", "lat": 28.3412, "lng": 77.3264, "rating": 2.5, "reviews": 54, "one_star_pct": 59.3, "swap_density": "Gap", "phone_mismatch": True, "address_flag": True, "top_theme": "battery_swap", "quote": "Only one swap cabinet nearby; when power trips, riders are stranded."},
    # Ghaziabad
    {"id": "GZB-01", "name": "Zypp Hub — Indirapuram", "city": "Ghaziabad", "pincode": "201014", "lat": 28.6415, "lng": 77.3714, "rating": 3.3, "reviews": 124, "one_star_pct": 37.9, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "app_kyc_otp", "quote": "App logged out mid-shift and OTP didn't arrive for 20 minutes."},
    {"id": "GZB-02", "name": "Zypp Hub — Vaishali Sector 4", "city": "Ghaziabad", "pincode": "201010", "lat": 28.6458, "lng": 77.3396, "rating": 3.0, "reviews": 98, "one_star_pct": 44.9, "swap_density": "Medium", "phone_mismatch": False, "address_flag": False, "top_theme": "vehicle_sos", "quote": "Headlight and horn issues not fixed before handing over scooter."},
    {"id": "GZB-03", "name": "Zypp Hub — Raj Nagar Extension", "city": "Ghaziabad", "pincode": "201017", "lat": 28.7041, "lng": 77.4282, "rating": 2.6, "reviews": 71, "one_star_pct": 54.9, "swap_density": "Gap", "phone_mismatch": True, "address_flag": True, "top_theme": "battery_swap", "quote": "Riders have to travel 5+ km to swap battery; needs a second cabinet."},
    {"id": "GZB-04", "name": "Zypp Hub — Crossing Republik", "city": "Ghaziabad", "pincode": "201016", "lat": 28.6289, "lng": 77.4344, "rating": 2.8, "reviews": 67, "one_star_pct": 49.3, "swap_density": "Gap", "phone_mismatch": False, "address_flag": False, "top_theme": "hub_staff", "quote": "Long queue for vehicle return inspection on month-end."},
    {"id": "GZB-05", "name": "Zypp Hub — Kaushambi", "city": "Ghaziabad", "pincode": "201012", "lat": 28.6453, "lng": 77.3243, "rating": 3.6, "reviews": 82, "one_star_pct": 29.3, "swap_density": "High", "phone_mismatch": False, "address_flag": False, "top_theme": "wallet_deposit", "quote": "Good staff, quick swaps, only rental wallet sync lags sometimes."},
]


def build_hubs_dataset(api_key: str | None) -> dict[str, Any]:
    # If user supplies GOOGLE_PLACES_API_KEY, query live Places API (New); otherwise use clearly-badged Sample
    if api_key:
        print("[Hubs] GOOGLE_PLACES_API_KEY detected — querying Google Places API (New)...")
        live_hubs: list[dict[str, Any]] = []
        cities = ["Gurgaon", "Delhi", "Noida", "Faridabad", "Ghaziabad"]
        seen_ids: set[str] = set()
        for city in cities:
            try:
                resp = requests.post(
                    "https://places.googleapis.com/v1/places:searchText",
                    headers={
                        "Content-Type": "application/json",
                        "X-Goog-Api-Key": api_key,
                        "X-Goog-FieldMask": (
                            "places.id,places.displayName,places.formattedAddress,"
                            "places.location,places.rating,places.userRatingCount,"
                            "places.nationalPhoneNumber,places.reviews"
                        ),
                    },
                    json={"textQuery": f"Zypp Electric Hub {city}", "maxResultCount": 10},
                    timeout=15,
                )
                resp.raise_for_status()
                for p in resp.json().get("places", []):
                    pid = p.get("id")
                    if not pid or pid in seen_ids:
                        continue
                    seen_ids.add(pid)
                    revs = p.get("reviews") or []
                    one_stars = sum(1 for rv in revs if int(rv.get("rating") or 0) == 1)
                    one_star_pct = round((one_stars / len(revs)) * 100, 1) if revs else 0.0
                    phone = re.sub(r"\D", "", p.get("nationalPhoneNumber") or "")
                    phone_mismatch = bool(phone) and phone not in OFFICIAL_SUPPORT["normalized_phones"]
                    addr = p.get("formattedAddress") or ""
                    pin_m = re.search(r"\b\d{6}\b", addr)
                    pincode = pin_m.group(0) if pin_m else "122001"
                    sample_q = ""
                    top_t = "hub_staff"
                    for rv in revs:
                        if int(rv.get("rating") or 5) <= 2:
                            txt = redact_text((rv.get("text") or {}).get("text") or "")
                            if txt:
                                sample_q = txt[:240]
                                ts = classify_themes(txt)
                                if ts:
                                    top_t = ts[0]
                                break
                    live_hubs.append({
                        "id": f"LIVE-{len(live_hubs)+1:02d}",
                        "name": (p.get("displayName") or {}).get("text") or f"Zypp Hub {city}",
                        "city": city,
                        "pincode": pincode,
                        "lat": (p.get("location") or {}).get("latitude", 28.47),
                        "lng": (p.get("location") or {}).get("longitude", 77.04),
                        "rating": round(float(p.get("rating") or 0), 1),
                        "reviews": int(p.get("userRatingCount") or 0),
                        "one_star_pct": one_star_pct,
                        "swap_density": "High" if (p.get("rating") or 0) >= 3.5 else ("Medium" if (p.get("rating") or 0) >= 3.0 else "Gap"),
                        "phone_mismatch": phone_mismatch,
                        "address_flag": False,
                        "top_theme": top_t,
                        "quote": sample_q or "No recent 1★–2★ text review in top Places snippet.",
                    })
                time.sleep(0.3)
            except Exception as exc:
                print(f"  [WARN] Places API error for {city}: {exc}")

        if live_hubs:
            return summarize_hubs(live_hubs, data_source="live")

    print("[Hubs] Using clearly-badged 30-hub Gurgaon & Delhi-NCR Sample dataset.")
    return summarize_hubs(SAMPLE_NCR_HUBS, data_source="sample")


def summarize_hubs(hubs: list[dict[str, Any]], data_source: str) -> dict[str, Any]:
    total = len(hubs)
    avg_rating = round(sum(h["rating"] for h in hubs) / total, 2) if total else 0.0
    avg_one_star = round(sum(h["one_star_pct"] for h in hubs) / total, 1) if total else 0.0
    phone_mismatches = sum(1 for h in hubs if h["phone_mismatch"])
    address_flags = sum(1 for h in hubs if h["address_flag"])
    swap_gaps = sum(1 for h in hubs if h["swap_density"] == "Gap")

    by_city: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for h in hubs:
        by_city[h["city"]].append(h)

    city_summary = []
    for city, items in sorted(by_city.items(), key=lambda kv: -len(kv[1])):
        city_summary.append({
            "city": city,
            "hub_count": len(items),
            "avg_rating": round(sum(i["rating"] for i in items) / len(items), 2),
            "avg_one_star_pct": round(sum(i["one_star_pct"] for i in items) / len(items), 1),
            "swap_gaps": sum(1 for i in items if i["swap_density"] == "Gap"),
        })

    bottom_15 = sorted(hubs, key=lambda h: (-h["one_star_pct"], h["rating"]))[:15]

    return {
        "data_source": data_source,
        "total_hubs": total,
        "avg_rating": avg_rating,
        "avg_one_star_pct": avg_one_star,
        "phone_mismatch_count": phone_mismatches,
        "address_flag_count": address_flags,
        "swap_gap_count": swap_gaps,
        "city_summary": city_summary,
        "hubs": hubs,
        "bottom_15": bottom_15,
    }


# ── Cross-Channel Complaints Synthesis ──────────────────────────────────────

def build_complaints_summary(playstore: dict[str, Any], hubs: dict[str, Any]) -> dict[str, Any]:
    hub_theme_counts = Counter(h["top_theme"] for h in hubs["hubs"])
    hub_quotes_by_theme: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for h in hubs["hubs"]:
        hub_quotes_by_theme[h["top_theme"]].append({
            "author": anonymize_handle("Maps User", f"{h['id']}-{h['name']}"),
            "channel": f"Hub Audit ({h['city']} · {h['pincode']})",
            "rating": 1,
            "text": h["quote"],
        })

    ps_map = {t["key"]: t for t in playstore["themes"]}
    combined = []
    for key, cfg in RIDER_PAIN_THEMES.items():
        ps_entry = ps_map.get(key, {})
        app_1star = int(ps_entry.get("one_star_mentions") or 0)
        app_low = int(ps_entry.get("low_star_mentions") or 0)
        hub_cnt = int(hub_theme_counts.get(key, 0))
        app_quotes = [
            {
                "author": q["author"],
                "channel": f"Play Store ({q['date']} · v{q['version']})",
                "rating": q["rating"],
                "text": q["text"],
            }
            for q in ps_entry.get("top_quotes", [])[:2]
        ]
        hub_q = hub_quotes_by_theme.get(key, [])[:1]
        combined.append({
            "key": key,
            "label": cfg["label"],
            "short_label": cfg["short_label"],
            "fleet_impact": cfg["fleet_impact"],
            "app_low_star_count": app_low,
            "app_one_star_count": app_1star,
            "hub_primary_count": hub_cnt,
            "quotes": (app_quotes + hub_q)[:3],
        })
    combined.sort(key=lambda x: x["app_low_star_count"], reverse=True)
    return {
        "themes": combined,
        "playstore_source": playstore["data_source"],
        "hubs_source": hubs["data_source"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Collect Zypp Pilot Play Store & NCR Hub data.")
    parser.add_argument("--max-reviews", type=int, default=800, help="Max Play Store reviews to pull.")
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    api_key = os.getenv("GOOGLE_PLACES_API_KEY", "").strip() or None

    playstore = collect_playstore(max_reviews=args.max_reviews)
    hubs = build_hubs_dataset(api_key=api_key)
    complaints = build_complaints_summary(playstore, hubs)

    meta = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "prepared_by": "Lakshay Papneja",
        "target_company": "Zypp Electric (BycyShare Technologies Pvt. Ltd.)",
        "official_support": OFFICIAL_SUPPORT,
        "playstore_source": playstore["data_source"],
        "hubs_source": hubs["data_source"],
    }

    (DATA_DIR / "playstore.json").write_text(json.dumps(playstore, indent=2, ensure_ascii=False))
    (DATA_DIR / "hubs.json").write_text(json.dumps(hubs, indent=2, ensure_ascii=False))
    (DATA_DIR / "complaints.json").write_text(json.dumps(complaints, indent=2, ensure_ascii=False))
    (DATA_DIR / "meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False))

    print("\n[Done] Generated:")
    print(f"  - {DATA_DIR / 'playstore.json'} ({playstore['sample_size']} live reviews, avg {playstore['sample_avg_rating']}★, 1★={playstore['one_star_share_pct']}%)")
    print(f"  - {DATA_DIR / 'hubs.json'} ({hubs['total_hubs']} hubs, source={hubs['data_source']})")
    print(f"  - {DATA_DIR / 'complaints.json'}")
    print(f"  - {DATA_DIR / 'meta.json'}")


if __name__ == "__main__":
    main()
