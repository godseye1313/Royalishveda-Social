@echo off
REM ============================================================
REM RoyalishVeda — Cloud Run Redeploy (Windows, no Docker needed)
REM
REM Uses gcloud --source to build in Google Cloud Build.
REM No local Docker installation required.
REM
REM Run from the royalishveda-workers folder:
REM   .\redeploy.bat
REM
REM Prerequisites:
REM   - gcloud CLI installed + authenticated (gcloud auth login)
REM   - Cloud Build API enabled in your GCP project
REM ============================================================

echo.
echo ===================================================
echo  RoyalishVeda Cloud Run Redeploy
echo  (Building in Google Cloud Build - no Docker needed)
echo ===================================================
echo.

REM Get GCP project ID from gcloud config
FOR /F "tokens=*" %%i IN ('gcloud config get-value project') DO SET GCP_PROJECT=%%i
SET SERVICE_NAME=royalishveda-agents
SET REGION=us-central1

echo Project : %GCP_PROJECT%
echo Service : %SERVICE_NAME%
echo Region  : %REGION%
echo.

REM Enable Cloud Build API if not already (safe to run multiple times)
echo Ensuring Cloud Build API is enabled...
gcloud services enable cloudbuild.googleapis.com --project %GCP_PROJECT% --quiet

echo.
echo [1/1] Building + deploying via Google Cloud Build...
echo       (This uploads your source code and builds the image in the cloud)
echo       (Takes ~3-5 minutes on first run, faster after that)
echo.

gcloud run deploy %SERVICE_NAME% ^
  --source . ^
  --platform managed ^
  --region %REGION% ^
  --timeout 3600 ^
  --min-instances 0 ^
  --max-instances 10 ^
  --memory 2Gi ^
  --cpu 2 ^
  --concurrency 10 ^
  --no-allow-unauthenticated ^
  --update-env-vars="NODE_ENV=production" ^
  --project %GCP_PROJECT%

IF %ERRORLEVEL% NEQ 0 (
  echo.
  echo ERROR: Deployment failed. Check the output above for details.
  pause
  exit /b 1
)

echo.
echo ===================================================
echo  Deployed successfully!
echo ===================================================
echo.
echo The service URL is shown above (ending in .run.app)
echo Make sure CLOUD_RUN_URL is set to that URL in:
echo   - Vercel environment variables
echo   - Cloud Run environment variables
echo.
pause
