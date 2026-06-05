// One-command local bootstrap: `pnpm setup`.
//
// Idempotent — safe to re-run. It:
//   1. Creates .env from .env.example (only if missing).
//   2. Fills BETTER_AUTH_SECRET with a fresh random value if it's still blank.
//   3. Starts the bundled Postgres via Docker, if Docker is available.
//   4. Generates the Prisma client and pushes the schema.
//
// Anything it can't do automatically (e.g. no Docker, no reachable DB) it
// reports with the exact command to run by hand, then exits cleanly.

import { randomBytes } from "node:crypto";
import { existsSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { execSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env");
const examplePath = join(root, ".env.example");

const log = (msg) => console.log(`\n\x1b[36m==>\x1b[0m ${msg}`);
const ok = (msg) => console.log(`\x1b[32m  ✓\x1b[0m ${msg}`);
const warn = (msg) => console.log(`\x1b[33m  !\x1b[0m ${msg}`);

// 1. Ensure .env exists.
log("Checking .env");
if (!existsSync(envPath)) {
  if (!existsSync(examplePath)) {
    console.error("  .env.example is missing — cannot scaffold .env.");
    process.exit(1);
  }
  copyFileSync(examplePath, envPath);
  ok("Created .env from .env.example");
} else {
  ok(".env already exists — leaving it untouched");
}

// 2. Fill BETTER_AUTH_SECRET if blank. Match an empty value only, so a secret
//    you've already set is never overwritten.
let env = readFileSync(envPath, "utf8");
if (/^BETTER_AUTH_SECRET=""?\s*$/m.test(env)) {
  const secret = randomBytes(32).toString("base64");
  env = env.replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET="${secret}"`);
  writeFileSync(envPath, env);
  ok("Generated BETTER_AUTH_SECRET");
} else {
  ok("BETTER_AUTH_SECRET already set");
}

// 3. Start Postgres via Docker if available. This is best-effort: contributors
//    who run their own Postgres can skip it and just point DATABASE_URL at it.
const hasDocker = spawnSync("docker", ["--version"], { stdio: "ignore" }).status === 0;
log("Database");
if (hasDocker && existsSync(join(root, "docker-compose.yml"))) {
  try {
    execSync("docker compose up -d", { cwd: root, stdio: "inherit" });
    ok("Postgres is up (docker compose)");
  } catch {
    warn("`docker compose up -d` failed — start your database manually.");
  }
} else {
  warn("Docker not detected. Start Postgres yourself, then ensure DATABASE_URL");
  warn("in .env points at it (see comments in .env). Skipping `docker compose`.");
}

// 4. Prisma: generate the client, then create the tables.
log("Prisma client");
execSync("pnpm run db:generate", { cwd: root, stdio: "inherit" });

log("Pushing schema to the database");
try {
  execSync("pnpm run db:push", { cwd: root, stdio: "inherit" });
  ok("Schema pushed");
} catch {
  warn("Could not reach the database. Once it's running, finish with:");
  warn("  pnpm run db:push");
}

log("Setup complete. Start the dev server with: \x1b[1mpnpm dev\x1b[0m");
