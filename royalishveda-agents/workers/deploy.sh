#!/bin/bash
# ─────────────────────────────────────────────────────────────────────────────
# RoyalishVeda — Cloud Run Deploy Script (v4.0)
# ─────────────────────────────────────────────────────────────────────────────
# Run this from Cloud Shell:
#   cd ~/royalishveda-workers && bash deploy.sh
#
# What this does:
#   1. Copies source files from this repo to ~/royalishveda-workers
#   2. Installs all dependencies (including new: zod, axios, @fal-ai/serverless-client)
#   3. Compiles TypeScript → dist/
#   4. Deploys to Cloud Run via gcloud run deploy --source .
# ─────────────────────────────────────────────────────────────────────────────

set -e

PROJECT_ID="project-af0af023-f0d9-46f2-842"
REGION="us-central1"
SERVICE="royalishveda-agents"

echo ""
echo "═══════════════════════════════════════════════════════"
echo "  RoyalishVeda — Deploying v4.0 Agents to Cloud Run"
echo "═══════════════════════════════════════════════════════"
echo ""

# Ensure we're in the right directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
echo "[1/5] Working directory: $SCRIPT_DIR"

# Install all dependencies
echo ""
echo "[2/5] Installing dependencies (including zod, axios, @fal-ai/serverless-client)..."
npm install

# Compile TypeScript
echo ""
echo "[3/5] Compiling TypeScript..."
npx tsc --outDir dist
echo "      Compiled: $(ls dist/agents/*.js | wc -l) agent files"
ls dist/agents/*.js

# Verify all 4 agents are present
echo ""
echo "[4/5] Verifying agent files..."
REQUIRED=("dist/agents/research.js" "dist/agents/creative.js" "dist/agents/manager.js" "dist/agents/karma.js")
for f in "${REQUIRED[@]}"; do
  if [ -f "$f" ]; then
    echo "      ✅  $f ($(wc -c < "$f") bytes)"
  else
    echo "      ❌  MISSING: $f — aborting"
    exit 1
  fi
done

# Deploy to Cloud Run
echo ""
echo "[5/5] Deploying to Cloud Run..."
echo "      Project: $PROJECT_ID"
echo "      Region:  $REGION"
echo "      Service: $SERVICE"
echo ""

gcloud run deploy "$SERVICE" \
  --source . \
  --region "$REGION" \
  --platform managed \
  --project "$PROJECT_ID" \
  --timeout 3600 \
  --min-instances 0 \
  --max-instances 10 \
  --memory 2Gi \
  --cpu 2 \
  --allow-unauthenticated

echo ""
echo "═══════════════════════════════════════════════════════"
echo "  ✅  Deploy complete!"
echo "═══════════════════════════════════════════════════════"
echo ""

# Verify health check
SERVICE_URL=$(gcloud run services describe "$SERVICE" \
  --region "$REGION" \
  --project "$PROJECT_ID" \
  --format "value(status.url)")

echo "Service URL: $SERVICE_URL"
echo ""
echo "Checking health endpoint..."
curl -s "$SERVICE_URL/health" | python3 -m json.tool || echo "(health check failed — service may still be starting)"
