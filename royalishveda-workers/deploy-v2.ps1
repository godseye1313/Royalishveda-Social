# RoyalishVeda - Cloud Run Deploy v2 (Research Agent 5-Source)
#
# Run from the royalishveda-workers folder:
#   .\deploy-v2.ps1
#
# Prerequisites:
#   - gcloud CLI installed + authenticated (gcloud auth login)
#   - Run this from: royalishveda-workers\

Write-Host ""
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "  RoyalishVeda Cloud Run - v2 Research Agent" -ForegroundColor Cyan
Write-Host "  5-Source Competitor Intelligence" -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host ""

$PROJECT       = "project-af0af023-f0d9-46f2-842"
$SERVICE       = "royalishveda-agents"
$REGION        = "us-central1"
$CLOUD_RUN_URL = "https://royalishveda-agents-254168096725.us-central1.run.app"

Write-Host "Project : $PROJECT"
Write-Host "Service : $SERVICE"
Write-Host "Region  : $REGION"
Write-Host ""

Write-Host "Enabling Cloud Build API (if not already)..." -ForegroundColor Yellow
gcloud services enable cloudbuild.googleapis.com --project $PROJECT --quiet

Write-Host ""
Write-Host "Building + deploying via Google Cloud Build..." -ForegroundColor Yellow
Write-Host "(Uploads source, builds container in cloud - ~4-5 min)" -ForegroundColor DarkGray
Write-Host ""

gcloud run deploy $SERVICE `
  --source . `
  --platform managed `
  --region $REGION `
  --project $PROJECT `
  --timeout 3600 `
  --min-instances 0 `
  --max-instances 10 `
  --memory 2Gi `
  --cpu 2 `
  --concurrency 10 `
  --allow-unauthenticated `
  --update-env-vars="CLOUD_RUN_URL=$CLOUD_RUN_URL,NODE_ENV=production"

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "ERROR: Deploy failed. Check output above." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "===================================================" -ForegroundColor Green
Write-Host "  v2 Research Agent deployed successfully!" -ForegroundColor Green
Write-Host "  URL: $CLOUD_RUN_URL" -ForegroundColor Green
Write-Host "===================================================" -ForegroundColor Green
Write-Host ""
Write-Host "Smoke test - trigger a research run:" -ForegroundColor Cyan
Write-Host "  Invoke-RestMethod -Method POST -Uri '$CLOUD_RUN_URL/agents/research'" -ForegroundColor DarkGray
Write-Host ""
