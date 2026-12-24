import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const cache = globalThis as unknown as { dbPool?: pg.Pool };

export function hostedMode(): boolean {
  return databaseUrl !== "";
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl === "") {
    throw new Error("DATABASE_URL is not set");
  }
  cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
  return (await cache.dbPool.query(text, params)).rows as T[];
}
