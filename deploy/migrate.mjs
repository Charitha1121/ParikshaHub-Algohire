import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";

const migrationsDir = process.argv[2];
const databaseUrl = process.env.DATABASE_URL;

if (!migrationsDir) throw new Error("Usage: node deploy/migrate.mjs <migrations-directory>");
if (!databaseUrl) throw new Error("DATABASE_URL is required");

const sql = postgres(databaseUrl, { ssl: process.env.PGSSL === "require" ? "require" : undefined });

await sql`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    filename TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )
`;

const files = (await readdir(migrationsDir))
  .filter((name) => name.endsWith(".sql"))
  .sort();

for (const filename of files) {
  const applied = await sql`SELECT 1 FROM schema_migrations WHERE filename = ${filename}`;
  if (applied.length > 0) continue;

  const statement = await readFile(join(migrationsDir, filename), "utf8");
  await sql.begin(async (tx) => {
    await tx.unsafe(statement);
    await tx`INSERT INTO schema_migrations (filename) VALUES (${filename})`;
  });
  process.stdout.write(`Applied migration ${filename}\n`);
}

await sql.end();
