import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;

export const databaseConfigured = Boolean(databaseUrl);

// Standard node-postgres driver works with both Neon's pooled endpoint and
// self-hosted PostgreSQL. One driver keeps the Drizzle types consistent.
const pool = databaseUrl
  ? new Pool({ connectionString: databaseUrl, max: 10 })
  : null;

export const db = pool ? drizzle(pool, { schema }) : null;

export function requireDatabase() {
  if (!db) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env.local and add your PostgreSQL connection string."
    );
  }
  return db;
}
