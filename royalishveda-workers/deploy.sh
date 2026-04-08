#!/bin/bash
# ============================================================
# RoyalishVeda — Cloud Run Deploy Script
#
# Usage:
#   ./deploy.sh                  # deploy to production
#   ./deploy.sh --project=myid   # specify GCP project
#
# Prerequisites:
#   - gcloud CLI installed + authenticated: gcloud auth login
#   - Docker running locally
#   - GCP project with Cloud Run + Artifact Registry enabled
# ============================================================

set -euo pipefail

# ── Config ────────────────────────────────────────────────────────────────────

GCP_PROJECT="${GCP_PROJECT:-$(gcloud config get-value project)}"
SERVICE_NAME="royalishveda-agents"
REGION="us-central1"
IMAGE="gcr.io/${GCP_PROJECT}/${SERVICE_NAME}"

echo "🚀 Deploying RoyalishVeda Workers to Cloud Run"
echo "   Project : ${GCP_PROJECT}"
echo "   Service : ${SERVICE_NAME}"
echo "   Region  : ${REGION}"
echo "   Image   : ${IMAGE}"
echo ""

# ── Build & Push ──────────────────────────────────────────────────────────────

echo "🔨 Building Docker image…"
docker build --platform linux/amd64 -t "${IMAGE}:latest" .

echo "📤 Pushing to Google Container Registry…"
docker push "${IMAGE}:latest"

# ── Deploy to Cloud Run ───────────────────────────────────────────────────────

echo "☁️  Deploying to Cloud Run…"
gcloud run deploy "${SERVICE_NAME}" \
  --image "${IMAGE}:latest" \
  --platform managed \
  --region "${REGION}" \
  --timeout 3600 \
  --min-instances 0 \
  --max-instances 10 \
  --memory 2Gi \
  --cpu 2 \
  --concurrency 10 \
  --no-allow-unauthenticated \
  --set-env-vars="NODE_ENV=production" \
  --project "${GCP_PROJECT}"

# ── Get Service URL ───────────────────────────────────────────────────────────

SERVICE_URL=$(gcloud run services describe "${SERVICE_NAME}" \
  --platform managed \
  --region "${REGION}" \
  --format "value(status.url)" \
  --project "${GCP_PROJECT}")

echo ""
echo "✅ Deployed successfully!"
echo "   Service URL: ${SERVICE_URL}"
echo ""
echo "📋 Next steps:"
echo "   1. Set env vars in Cloud Run console:"
echo "      https://console.cloud.google.com/run/detail/${REGION}/${SERVICE_NAME}/edit"
echo "   2. Copy the service URL above into:"
echo "      - Vercel env: CLOUD_RUN_URL=${SERVICE_URL}"
echo "      - Workers env: CLOUD_RUN_URL=${SERVICE_URL}"
echo "   3. Test health check:"
echo "      curl ${SERVICE_URL}/health"
echo "   4. Apply Supabase schema:"
echo "      Dashboard → SQL Editor → paste supabase/schema.sql"
