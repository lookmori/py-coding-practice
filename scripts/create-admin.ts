import dotenv from "dotenv";
import { hash } from "bcryptjs";

async function main() {
  dotenv.config({ path: ".env.local" });
  const username = process.env.ADMIN_USERNAME?.trim();
  const displayName = process.env.ADMIN_DISPLAY_NAME?.trim() || "系统管理员";
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password || password.length < 6) {
    throw new Error("Set ADMIN_USERNAME and ADMIN_PASSWORD (at least 6 characters) in .env.local before creating the first admin.");
  }
  const { requireDatabase } = await import("../src/lib/db");
  const { users } = await import("../src/lib/db/schema");
  const db = requireDatabase();
  const [admin] = await db.insert(users).values({
    username,
    displayName,
    passwordHash: await hash(password, 12),
    role: "admin",
  }).returning({ id: users.id, username: users.username });
  console.log(`Created admin account ${admin.username} (${admin.id}).`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
