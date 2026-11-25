import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await pool.query(text, params)).rows as T[];
  }
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return (await (await local).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const dataDir = process.env.TOTD_DATA_DIR?.trim();
  const db = dataDir ? new PGlite(dataDir) : new PGlite();
  const root = process.env.TOTD_ROOT?.trim() || process.cwd();
  const migDir = path.join(root, "migrations");
  const files = (await readdir(migDir).catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();

  if (dataDir) {
    await db.exec(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (
        await db.query<{ name: string }>("select name from schema_migrations")
      ).rows.map((r) => r.name),
    );
    for (const file of files.filter((f) => !done.has(f))) {
      await db.exec(await readFile(path.join(migDir, file), "utf8"));
      await db.query("insert into schema_migrations (name) values ($1)", [
        file,
      ]);
    }
  } else {
    for (const file of files) {
      await db.exec(await readFile(path.join(migDir, file), "utf8"));
    }
  }
  return db;
}
