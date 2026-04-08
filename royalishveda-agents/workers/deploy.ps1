# RoyalishVeda Agents - Cloud Run Deploy Script
# 
# IMPORTANT: Set environment variables before running:
#   $env:SUPABASE_URL = "your-url"
#   $env:SUPABASE_SERVICE_ROLE_KEY = "your-key"
#   $env:SUPABASE_ANON_KEY = "your-key"
#   $env:QSTASH_TOKEN = "your-token"
#   $env:QSTASH_CURRENT_SIGNING_KEY = "your-key"
#   $env:QSTASH_NEXT_SIGNING_KEY = "your-key"
#   $env:ANTHROPIC_API_KEY = "your-key"
#   $env:GEMINI_API_KEY = "your-key"
#   $env:FAL_KEY = "your-key"
#   $env:APIFY_TOKEN = "your-token"
#   $env:AYRSHARE_API_KEY = "your-key"
#   $env:CRON_SECRET = "your-secret"
#
# Or use Google Cloud Secret Manager instead of env vars for production

# Check required env vars
$required = @("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "QSTASH_TOKEN", "ANTHROPIC_API_KEY")
foreach ($var in $required) {
    if (-not (Get-Item env:$var -ErrorAction SilentlyContinue)) {
        Write-Error "Missing required environment variable: $var"
        exit 1
    }
}

# Build env vars string from environment
$envVars = @(
    "SUPABASE_URL=$env:SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY=$env:SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_ANON_KEY=$env:SUPABASE_ANON_KEY",
    "QSTASH_TOKEN=$env:QSTASH_TOKEN",
    "QSTASH_CURRENT_SIGNING_KEY=$env:QSTASH_CURRENT_SIGNING_KEY",
    "QSTASH_NEXT_SIGNING_KEY=$env:QSTASH_NEXT_SIGNING_KEY",
    "ANTHROPIC_API_KEY=$env:ANTHROPIC_API_KEY",
    "GEMINI_API_KEY=$env:GEMINI_API_KEY",
    "FAL_KEY=$env:FAL_KEY",
    "APIFY_TOKEN=$env:APIFY_TOKEN",
    "AYRSHARE_API_KEY=$env:AYRSHARE_API_KEY",
    "CRON_SECRET=$env:CRON_SECRET",
    "NODE_ENV=production"
) -join ","

gcloud run deploy royalishveda-agents `
  --source . `
  --region us-central1 `
  --platform managed `
  --timeout 3600 `
  --min-instances 0 `
  --max-instances 5 `
  --allow-unauthenticated `
  --set-env-vars "$envVars"
