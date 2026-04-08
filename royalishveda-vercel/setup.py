"""
RoyalishVeda — One-Shot Setup Script
=====================================
Automates everything you'd otherwise do manually after `vercel --prod`:

  1. Push all environment variables to your Vercel project
  2. Create QStash schedules (Research Agent every 6h, Scheduler every 15min)
  3. Apply the Supabase database schema (tables + pgvector + seed data)

Usage:
  python setup.py

Requirements:
  pip install requests python-dotenv

Fill in .env.setup before running (copy from .env.setup.example).
"""

import os
import sys
import json
import time
import requests
from pathlib import Path

# ── Load config from .env.setup ───────────────────────────────────────────────

def load_env(path=".env.setup"):
    """Simple .env parser — no external dependency needed."""
    env = {}
    p = Path(path)
    if not p.exists():
        print(f"❌  {path} not found. Copy .env.setup.example → .env.setup and fill it in.")
        sys.exit(1)
    for line in p.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" in line:
            k, _, v = line.partition("=")
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env

CFG = load_env()

def require(key):
    val = CFG.get(key, "").strip()
    if not val:
        print(f"❌  Missing required value: {key} in .env.setup")
        sys.exit(1)
    return val

# ── Helpers ───────────────────────────────────────────────────────────────────

def ok(msg):   print(f"  ✅  {msg}")
def info(msg): print(f"  ℹ️   {msg}")
def warn(msg): print(f"  ⚠️   {msg}")
def fail(msg): print(f"  ❌  {msg}"); sys.exit(1)

def section(title):
    print(f"\n{'─' * 55}")
    print(f"  {title}")
    print(f"{'─' * 55}")

# ── Step 1: Vercel Environment Variables ─────────────────────────────────────

def setup_vercel_env():
    section("Step 1 — Vercel Environment Variables")

    token      = require("VERCEL_TOKEN")
    project_id = require("VERCEL_PROJECT_ID")
    team_id    = CFG.get("VERCEL_TEAM_ID", "")  # optional for personal accounts

    # All env vars to set on Vercel
    # Each entry: (key, value, targets)
    # targets: ["production", "preview", "development"] — we set prod + preview
    vercel_url = require("NEXT_PUBLIC_APP_URL")

    env_vars = [
        # QStash
        ("QSTASH_TOKEN",                require("QSTASH_TOKEN"),                ["production", "preview"]),
        ("QSTASH_CURRENT_SIGNING_KEY",  require("QSTASH_CURRENT_SIGNING_KEY"),  ["production", "preview"]),
        ("QSTASH_NEXT_SIGNING_KEY",     require("QSTASH_NEXT_SIGNING_KEY"),     ["production", "preview"]),
        # Cloud Run
        ("CLOUD_RUN_URL",               require("CLOUD_RUN_URL"),               ["production", "preview"]),
        # Supabase
        ("NEXT_PUBLIC_SUPABASE_URL",    require("SUPABASE_URL"),                ["production", "preview", "development"]),
        ("SUPABASE_SERVICE_ROLE_KEY",   require("SUPABASE_SERVICE_ROLE_KEY"),   ["production", "preview"]),
        # Dashboard auth
        ("DASHBOARD_SECRET",            require("DASHBOARD_SECRET"),            ["production", "preview"]),
        ("NEXT_PUBLIC_DASHBOARD_SECRET",require("DASHBOARD_SECRET"),            ["production", "preview", "development"]),
        # App URL
        ("NEXT_PUBLIC_APP_URL",         vercel_url,                             ["production", "preview"]),
        ("NEXTAUTH_URL",                vercel_url,                             ["production"]),
        # Google OAuth (Dashboard SSO) — optional, set up later via Google Cloud Console
        ("GOOGLE_CLIENT_ID",            CFG.get("GOOGLE_CLIENT_ID", ""),        ["production", "preview"]),
        ("GOOGLE_CLIENT_SECRET",        CFG.get("GOOGLE_CLIENT_SECRET", ""),    ["production", "preview"]),
        ("NEXTAUTH_SECRET",             CFG.get("NEXTAUTH_SECRET", ""),         ["production", "preview"]),
        ("ALLOWED_EMAILS",              CFG.get("ALLOWED_EMAILS", ""),          ["production", "preview"]),
        # Slack (Manager Agent approval) — optional
        ("SLACK_BOT_TOKEN",             CFG.get("SLACK_BOT_TOKEN", ""),         ["production", "preview"]),
        ("SLACK_SIGNING_SECRET",        CFG.get("SLACK_SIGNING_SECRET", ""),    ["production", "preview"]),
    ]

    base_url = "https://api.vercel.com"
    headers  = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    params   = {"projectId": project_id}
    if team_id:
        params["teamId"] = team_id

    # Fetch existing env vars so we can update instead of duplicate
    resp = requests.get(f"{base_url}/v9/projects/{project_id}/env", headers=headers, params={"teamId": team_id} if team_id else {})
    existing = {}
    if resp.ok:
        for ev in resp.json().get("envs", []):
            existing[ev["key"]] = ev["id"]

    created = updated = 0

    for key, value, targets in env_vars:
        payload = {"key": key, "value": value, "type": "encrypted", "target": targets}

        if key in existing:
            # PATCH to update
            ev_id = existing[key]
            r = requests.patch(
                f"{base_url}/v9/projects/{project_id}/env/{ev_id}",
                headers=headers,
                params={"teamId": team_id} if team_id else {},
                json=payload,
            )
            if r.ok:
                info(f"Updated  {key}")
                updated += 1
            else:
                warn(f"Failed to update {key}: {r.text[:120]}")
        else:
            # POST to create
            r = requests.post(
                f"{base_url}/v9/projects/{project_id}/env",
                headers=headers,
                params={"teamId": team_id} if team_id else {},
                json=payload,
            )
            if r.ok:
                info(f"Created  {key}")
                created += 1
            else:
                warn(f"Failed to create {key}: {r.text[:120]}")

        time.sleep(0.2)  # gentle rate limiting

    ok(f"Vercel env vars done — {created} created, {updated} updated")
    print()
    print("  ⚡  Trigger a redeployment for the new vars to take effect:")
    print(f"      vercel --prod   (from the royalishveda-vercel folder)")


# ── Step 2: QStash Schedules ──────────────────────────────────────────────────

def setup_qstash_schedules():
    section("Step 2 — QStash Schedules")

    token      = require("QSTASH_TOKEN")
    vercel_url = require("NEXT_PUBLIC_APP_URL").rstrip("/")

    schedules = [
        {
            "name":        "royalishveda-research-agent",
            "destination": f"{vercel_url}/api/trigger-research",
            "cron":        "0 */6 * * *",       # every 6 hours
            "description": "Fires Research Agent — scrapes Reddit + TikTok, creates content briefs",
        },
        {
            "name":        "royalishveda-scheduler-agent",
            "destination": f"{vercel_url}/api/trigger-scheduler",
            "cron":        "*/15 * * * *",      # every 15 minutes
            "description": "Fires Scheduler Agent — publishes due posts via Ayrshare",
        },
    ]

    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

    # Check existing schedules to avoid duplicates
    resp = requests.get("https://qstash.upstash.io/v2/schedules", headers=headers)
    existing_destinations = set()
    if resp.ok:
        for s in resp.json():
            existing_destinations.add(s.get("destination", ""))

    for sched in schedules:
        if sched["destination"] in existing_destinations:
            info(f"Schedule already exists — skipping: {sched['name']}")
            continue

        r = requests.post(
            "https://qstash.upstash.io/v2/schedules",
            headers=headers,
            json={
                "destination": sched["destination"],
                "cron":        sched["cron"],
                "method":      "GET",
                "retries":     3,
            },
        )
        if r.ok:
            info(f"Created schedule: {sched['name']}  ({sched['cron']})")
            info(f"  → {sched['destination']}")
        else:
            warn(f"Failed to create schedule {sched['name']}: {r.text[:200]}")

        time.sleep(0.5)

    ok("QStash schedules done")


# ── Step 3: Supabase Schema ───────────────────────────────────────────────────

def setup_supabase_schema():
    section("Step 3 — Supabase Schema")

    supabase_url = require("SUPABASE_URL").rstrip("/")
    service_key  = require("SUPABASE_SERVICE_ROLE_KEY")

    schema_path = Path(__file__).parent.parent / "royalishveda-workers" / "supabase" / "schema.sql"

    # Try relative path variants
    if not schema_path.exists():
        schema_path = Path("../royalishveda-workers/supabase/schema.sql")
    if not schema_path.exists():
        schema_path = Path("supabase/schema.sql")
    if not schema_path.exists():
        warn("Could not find supabase/schema.sql — skipping schema step.")
        warn("Run it manually: Supabase Dashboard → SQL Editor → paste schema.sql")
        return

    sql = schema_path.read_text()

    # Supabase REST API only runs single statements — split on semicolons and run in batches
    # For schema work, the Management API pg endpoint is cleaner
    headers = {
        "Authorization": f"Bearer {service_key}",
        "Content-Type":  "application/json",
        "apikey":        service_key,
    }

    # Use the pg endpoint (available on all Supabase projects)
    r = requests.post(
        f"{supabase_url}/rest/v1/rpc/exec_sql",
        headers=headers,
        json={"query": sql},
    )

    if r.ok:
        ok("Supabase schema applied successfully")
    else:
        # The exec_sql RPC may not exist — fallback guidance
        warn(f"Could not auto-apply schema via API ({r.status_code}).")
        info("Apply it manually — it takes 30 seconds:")
        info("  1. Go to https://supabase.com → your project → SQL Editor")
        info("  2. Click 'New query'")
        info(f"  3. Open and paste: {schema_path.resolve()}")
        info("  4. Click Run")


# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    print()
    print("╔══════════════════════════════════════════════════════╗")
    print("║   RoyalishVeda — Automated Setup Script              ║")
    print("║   Vercel Env Vars + QStash Schedules + Supabase      ║")
    print("╚══════════════════════════════════════════════════════╝")

    setup_vercel_env()
    setup_qstash_schedules()
    setup_supabase_schema()

    print()
    print("╔══════════════════════════════════════════════════════╗")
    print("║   ✅  Setup complete!                                 ║")
    print("║                                                      ║")
    print("║   Final step: redeploy Vercel to pick up env vars    ║")
    print("║   → vercel --prod                                    ║")
    print("╚══════════════════════════════════════════════════════╝")
    print()


if __name__ == "__main__":
    main()
