import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;
let postgresReady: Promise<pg.Pool> | undefined;

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    const db = await getPostgres();
    return (await db.query(text, params)).rows as T[];
  }
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return (await (await local).query<T>(text, params)).rows;
}

async function getPostgres(): Promise<pg.Pool> {
  postgresReady ??= (async () => {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    await migratePostgres(pool);
    // 로그인 아이디 dkisdokkgi만 관리자 (닉네임 yondew 아님)
    // 신규 가입으로 이 아이디 생성은 account-store에서 차단
    await pool.query(
      `update accounts
       set is_admin = false
       where lower(username) <> 'dkisdokkgi'`,
    );
    await pool.query(
      `update accounts
       set is_admin = true, approved = true
       where lower(username) = 'dkisdokkgi'`,
    );
    return pool;
  })().catch((error: unknown) => {
    postgresReady = undefined;
    throw error;
  });
  return postgresReady;
}

async function resolveMigrationsDir(): Promise<string | null> {
  const root = process.env.TOTD_ROOT?.trim() || process.cwd();
  const candidates = [
    path.join(root, "migrations"),
    path.join(process.cwd(), "migrations"),
    path.join(process.cwd(), "..", "migrations"),
  ];
  for (const dir of candidates) {
    try {
      await access(dir);
      return dir;
    } catch {
      /* try next */
    }
  }
  return null;
}

async function listMigrationFiles(migDir: string): Promise<string[]> {
  return (await readdir(migDir).catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/** Published Postgres: apply pending SQL migrations once per process */
async function migratePostgres(db: pg.Pool): Promise<void> {
  const migDir = await resolveMigrationsDir();
  if (!migDir) return;
  const files = await listMigrationFiles(migDir);
  if (files.length === 0) return;

  const client = await db.connect();
  try {
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query<{ name: string }>("select name from schema_migrations"))
        .rows.map((r) => r.name),
    );
    for (const file of files.filter((f) => !done.has(f))) {
      await client.query("begin");
      try {
        await client.query(await readFile(path.join(migDir, file), "utf8"));
        await client.query("insert into schema_migrations (name) values ($1)", [
          file,
        ]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    try {
      await client.query("select pg_advisory_unlock(7272741)");
    } catch {
      /* ignore */
    }
    client.release();
  }
}

async function startLocal(): Promise<PGlite> {
  const dataDir = process.env.TOTD_DATA_DIR?.trim();
  const db = dataDir ? new PGlite(dataDir) : new PGlite();
  const migDir = await resolveMigrationsDir();
  const files = migDir ? await listMigrationFiles(migDir) : [];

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
      await db.exec(await readFile(path.join(migDir!, file), "utf8"));
      await db.query("insert into schema_migrations (name) values ($1)", [
        file,
      ]);
    }
  } else {
    for (const file of files) {
      await db.exec(await readFile(path.join(migDir!, file), "utf8"));
    }
  }
  return db;
}
