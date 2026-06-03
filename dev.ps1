# dev.ps1 — generate schema, push DB, kill port 3000, start dev server

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Write-Step($msg) {
    Write-Host "`n==> $msg" -ForegroundColor Cyan
}

# 1. Generate Prisma client
Write-Step "Generating Prisma client..."
pnpm run db:generate
if (-not $?) { Write-Host "db:generate failed" -ForegroundColor Red; exit 1 }

# 2. Push schema to DB
Write-Step "Pushing schema to database..."
pnpm run db:push
if (-not $?) { Write-Host "db:push failed" -ForegroundColor Red; exit 1 }

# 3. Kill any process on port 3000
Write-Step "Checking port 3000..."
$connections = netstat -ano | Select-String ":3000\s" | Select-String "LISTENING"
if ($connections) {
    $pids = $connections | ForEach-Object {
        ($_ -split '\s+')[-1]
    } | Sort-Object -Unique

    foreach ($procId in $pids) {
        if ($procId -match '^\d+$') {
            Write-Host "  Killing PID $procId on port 3000" -ForegroundColor Yellow
            Stop-Process -Id ([int]$procId) -Force -ErrorAction SilentlyContinue
        }
    }
    Start-Sleep -Milliseconds 500
} else {
    Write-Host "  Port 3000 is free." -ForegroundColor Green
}

# 4. Start dev server
Write-Step "Starting dev server..."
pnpm run dev
