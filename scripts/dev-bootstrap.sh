#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "→ Checking prerequisites..."
command -v docker >/dev/null || { echo "docker not found"; exit 1; }
command -v pnpm >/dev/null  || { echo "pnpm not found — run: npm i -g pnpm"; exit 1; }
command -v node >/dev/null  || { echo "node not found"; exit 1; }

echo "→ Copying .env..."
if [ ! -f .env ]; then
  cp .env.example .env
  echo "  Created .env from .env.example — fill in secrets before starting."
fi

echo "→ Installing dependencies..."
pnpm install --frozen-lockfile

echo "→ Starting infrastructure..."
docker compose up -d

echo "→ Waiting for Postgres..."
until docker exec reservio_postgres pg_isready -U reservio >/dev/null 2>&1; do
  sleep 1
done

echo "→ Waiting for Redis..."
until docker exec reservio_redis redis-cli ping >/dev/null 2>&1; do
  sleep 1
done

echo "→ Running migrations..."
pnpm db:migrate:dev

echo "→ Generating Prisma client..."
pnpm db:generate

echo ""
echo "✓ Ready. Run: pnpm dev"
echo "  API  → http://localhost:4000"
echo "  Web  → http://localhost:3000"
echo "  Docs → http://localhost:4000/docs"
echo "  Mail → http://localhost:8025"
