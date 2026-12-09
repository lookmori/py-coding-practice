import { Pool } from "pg";
import fs from "node:fs";
import path from "node:path";

// 从 .env.local 读取 DATABASE_URL
function loadEnv(): string {
  const envPath = path.join(process.cwd(), ".env.local");
  const content = fs.readFileSync(envPath, "utf8");
  const match = content.match(/^DATABASE_URL="?([^"\n]+)/m);
  if (!match) throw new Error("DATABASE_URL not found in .env.local");
  return match[1];
}

function escapeLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (value instanceof Date) return `'${value.toISOString()}'`;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "number") return String(value);
  if (Buffer.isBuffer(value)) return `decode('${value.toString("hex")}', 'hex')`;
  // 对象或数组：JSON 字段（jsonb/json）用 JSON.stringify，绝不能 String()
  if (typeof value === "object") {
    return `'${JSON.stringify(value).replace(/'/g, "''")}'`;
  }
  // 普通字符串，转义单引号
  return `'${String(value).replace(/'/g, "''")}'`;
}

interface TableData {
  table: string;
  columns: string[];
  rows: Record<string, unknown>[];
}

async function main() {
  const connectionString = loadEnv();
  const outputFile = process.argv[2] || "neon-data-export.sql";

  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 30000,
    ssl: { rejectUnauthorized: false },
  });

  console.log("连接 Neon ...");
  const tablesResult = await pool.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  const tables = tablesResult.rows.map((r: { table_name: string }) => r.table_name);
  console.log(`找到 ${tables.length} 张表`);

  // 先把所有数据读到内存
  const allData: TableData[] = [];
  for (const table of tables) {
    const result = await pool.query(`SELECT * FROM "${table}"`);
    const columns = result.fields.map((f) => f.name);
    allData.push({ table, columns, rows: result.rows });
    console.log(`  ${table}: ${result.rows.length} 行`);
  }

  const lines: string[] = [];
  lines.push("-- Neon 数据导出，用于迁移到自建 PostgreSQL");
  lines.push(`-- 导出时间: ${new Date().toISOString()}`);
  lines.push("-- 注意: 此文件包含数据，请妥善保管");
  lines.push("BEGIN;");
  // 关闭外键检查，避免表间导入顺序引起的 FK 约束失败
  lines.push("SET session_replication_role = replica;");
  lines.push("");

  // 关键：先一次性 TRUNCATE 所有表，避免逐表 CASCADE 级联清空已导入的数据
  lines.push("-- 清空所有目标表");
  for (const { table } of allData) {
    lines.push(`TRUNCATE TABLE "${table}" RESTART IDENTITY CASCADE;`);
  }
  lines.push("");

  // 再插入所有数据
  lines.push("-- 导入数据");
  let totalRows = 0;
  for (const { table, columns, rows } of allData) {
    if (rows.length === 0) continue;
    lines.push(`-- 表: ${table} (${rows.length} 行)`);
    const colList = columns.map((c) => `"${c}"`).join(", ");
    for (const row of rows) {
      const values = columns.map((c) => escapeLiteral(row[c])).join(", ");
      lines.push(`INSERT INTO "${table}" (${colList}) VALUES (${values});`);
    }
    lines.push("");
    totalRows += rows.length;
  }

  lines.push("SET session_replication_role = origin;");
  lines.push("COMMIT;");

  fs.writeFileSync(outputFile, lines.join("\n"), "utf8");
  console.log(`\n导出完成: ${outputFile}`);
  console.log(`总行数: ${totalRows}`);
  console.log(`文件大小: ${(fs.statSync(outputFile).size / 1024).toFixed(1)} KB`);

  await pool.end();
}

main().catch((e) => {
  console.error("导出失败:", e.message);
  process.exit(1);
});
