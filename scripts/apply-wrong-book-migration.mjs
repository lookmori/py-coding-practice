import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import dotenv from "dotenv";
import pg from "pg";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: [resolve(root, ".env.local"), resolve(root, ".env")], quiet: true });
const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not configured.");
const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
try {
  await client.connect();
  const existing = await client.query("select table_name from information_schema.tables where table_schema = 'public' and table_name in ('wrong_book_rounds', 'wrong_book_attempts')");
  if (existing.rows.length === 2) {
    console.log("Wrong-book tables already exist.");
  } else if (existing.rows.length !== 0) {
    throw new Error("Only one wrong-book table exists. Check the schema before applying this migration.");
  } else {
    const sql = readFileSync(resolve(root, "drizzle/0010_nostalgic_thaddeus_ross.sql"), "utf8").replaceAll("--> statement-breakpoint", "\n");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("COMMIT");
      console.log("Wrong-book tables created.");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
} finally {
  await client.end();
}
