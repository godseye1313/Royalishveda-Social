# RoyalishVeda - Vercel Deploy Script
#
# Run from the royalishveda-vercel folder:
#   .\deploy-vercel.ps1
#
# Does 3 things in order:
#   1. Pushes all env vars to Vercel via setup.py
#   2. Creates QStash schedules
#   3. Deploys the Next.js app with vercel --prod

Write-Host ""
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "  RoyalishVeda - Vercel Deploy" -ForegroundColor Cyan
Write-Host "  Next.js Dashboard + Cron Triggers" -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host ""

# Get Vercel token from environment variable (set it with: $env:VERCEL_TOKEN = "your-token")
$VERCEL_TOKEN = $env:VERCEL_TOKEN
if (-not $VERCEL_TOKEN) {
    Write-Host "ERROR: VERCEL_TOKEN environment variable not set." -ForegroundColor Red
    Write-Host "Set it with: $env:VERCEL_TOKEN = 'your-vercel-token'" -ForegroundColor Yellow
    exit 1
}

$APP_URL = "https://royalishveda-vercel.vercel.app"

# ---- Step 1: Install Vercel CLI if missing ----
Write-Host "[1/3] Checking Vercel CLI..." -ForegroundColor Yellow
$vercelVersion = vercel --version 2>$null
if (-not $vercelVersion) {
    Write-Host "  Installing Vercel CLI globally..." -ForegroundColor DarkGray
    npm install -g vercel
    if ($LASTEXITCODE -ne 0) {
        Write-Host "ERROR: Could not install Vercel CLI. Make sure Node.js is installed." -ForegroundColor Red
        exit 1
    }
}
Write-Host "  Vercel CLI ready" -ForegroundColor Green

# ---- Step 2: Push env vars + QStash schedules via setup.py ----
Write-Host ""
Write-Host "[2/3] Running setup.py (env vars + QStash schedules)..." -ForegroundColor Yellow

# Install python deps if needed
pip install requests python-dotenv --quiet 2>$null

python setup.py
if ($LASTEXITCODE -ne 0) {
    Write-Host "WARNING: setup.py had issues - check output above." -ForegroundColor Yellow
    Write-Host "  Continuing with deploy anyway..." -ForegroundColor DarkGray
}

# ---- Step 3: Deploy to Vercel ----
Write-Host ""
Write-Host "[3/3] Deploying to Vercel..." -ForegroundColor Yellow
Write-Host "  (~2-3 min for Next.js build)" -ForegroundColor DarkGray
Write-Host ""

vercel --prod --token $VERCEL_TOKEN --yes

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "ERROR: Vercel deploy failed. Check output above." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "===================================================" -ForegroundColor Green
Write-Host "  Vercel deploy complete!" -ForegroundColor Green
Write-Host "  Dashboard: $APP_URL/dashboard" -ForegroundColor Green
Write-Host "===================================================" -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "  1. Open $APP_URL/dashboard" -ForegroundColor DarkGray
Write-Host "  2. Trigger a research run: POST $APP_URL/api/trigger-research" -ForegroundColor DarkGray
Write-Host "  3. Watch Supabase for content_briefs being populated" -ForegroundColor DarkGray
Write-Host ""
